import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema as S } from "@/lib/db";
import {
  CUSTOM_LEAD_MS,
  CUSTOM_PER_LEAGUE,
  CUSTOM_PER_USER,
  isDuplicate,
  templatesFor,
  tidyQuestion,
  topFixtures,
} from "@/lib/game/bets";
import { leagueTable } from "@/lib/game/rules";
import { canPick, phaseOf } from "@/lib/game/schedule";
import { GameError, matchdayContext } from "./game";
import { leagueMembers } from "./league";
import type { SessionUser } from "./auth";

/** LaLiga table from the results we have. */
export async function ligaTable(db: DB) {
  const [teams, fx] = await Promise.all([
    db.select().from(S.teams),
    db.select().from(S.fixtures).where(eq(S.fixtures.status, "finished")),
  ]);
  return leagueTable(
    teams.map((t) => t.id),
    fx.filter((f) => f.homeScore != null && f.awayScore != null).map((f) => ({ home: f.homeId, away: f.awayId, hs: f.homeScore!, as: f.awayScore!, at: f.kickoff?.getTime() ?? 0 })),
  );
}

/**
 * Publish a matchday's five official questions, once, with the table as it
 * stands now. Older auto-bets on its games that nobody can have settled yet
 * are replaced.
 */
export async function publishOfficialBets(db: DB, matchday: number, opts: { includePlayed?: boolean } = {}) {
  const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, matchday));
  if (!fx.length) return [];
  const ids = fx.map((f) => f.id);
  const existing = await db.select().from(S.bets).where(and(inArray(S.bets.fixtureId, ids), eq(S.bets.official, true)));
  if (existing.length) return existing;

  const legacy = await db
    .select({ id: S.bets.id })
    .from(S.bets)
    .where(and(inArray(S.bets.fixtureId, ids), isNull(S.bets.leagueId), isNull(S.bets.resolvedAt), eq(S.bets.official, false)));
  if (legacy.length) {
    const lids = legacy.map((b) => b.id);
    await db.delete(S.betPicks).where(inArray(S.betPicks.betId, lids));
    await db.delete(S.bets).where(inArray(S.bets.id, lids));
  }

  const open = opts.includePlayed ? fx.filter((f) => f.status !== "postponed" && f.status !== "canceled") : fx.filter((f) => f.status === "scheduled");
  const top = topFixtures(open, await ligaTable(db));
  const tpl = templatesFor(top.map((f) => f.id), matchday);
  if (!top.length) return [];
  return db
    .insert(S.bets)
    .values(top.map((f, i) => ({ fixtureId: f.id, kind: tpl[i].kind, question: tpl[i].question, options: tpl[i].options, official: true })))
    .returning();
}

/** Matchdays a community question can still be written for. */
async function creatableMatchdays(db: DB, now: Date) {
  const { mds } = await matchdayContext(db, now);
  return mds.filter((m) => !m.lockedAt && m.lockAt && m.lockAt.getTime() > now.getTime()).slice(0, 2);
}

/** Why a community question can't be created for this matchday right now (null = it can). */
export function createBlock(md: { lockAt: Date | null; lockedAt: Date | null } | undefined, now: Date) {
  if (!md || md.lockedAt || !md.lockAt) return "custom_closed";
  if (md.lockAt.getTime() - now.getTime() < CUSTOM_LEAD_MS) return "custom_too_late";
  return null;
}

export async function createQuestion(db: DB, user: SessionUser, fixtureId: string, raw: string, now = new Date()) {
  if (!user.leagueId) throw new GameError("needs_league", 409);
  const question = tidyQuestion(raw ?? "");
  if (question.length < 12 || question.length > 120) throw new GameError("custom_length");
  const [f] = await db.select().from(S.fixtures).where(eq(S.fixtures.id, fixtureId));
  if (!f) throw new GameError("no_fixture", 404);
  if (f.status !== "scheduled" || (f.kickoff && f.kickoff <= now)) throw new GameError("pick_locked", 423);
  const allowed = await creatableMatchdays(db, now);
  const md = allowed.find((m) => m.number === f.matchday);
  const block = createBlock(md, now);
  if (block) throw new GameError(block, 423);

  const mdFx = await db.select({ id: S.fixtures.id }).from(S.fixtures).where(eq(S.fixtures.matchday, f.matchday));
  const theirs = await db
    .select()
    .from(S.bets)
    .where(and(eq(S.bets.leagueId, user.leagueId), inArray(S.bets.fixtureId, mdFx.map((x) => x.id))));
  if (theirs.filter((b) => b.createdBy === user.id).length >= CUSTOM_PER_USER) throw new GameError("custom_one_each", 409);
  if (theirs.filter((b) => !b.void).length >= CUSTOM_PER_LEAGUE) throw new GameError("custom_full", 409);
  if (theirs.some((b) => !b.void && b.fixtureId === fixtureId && isDuplicate(b.question, question))) throw new GameError("custom_duplicate", 409);

  const [bet] = await db
    .insert(S.bets)
    .values({ fixtureId, kind: "custom", question, options: ["Sí", "No"], leagueId: user.leagueId, createdBy: user.id, createdAt: now })
    .returning();
  const teams = new Map((await db.select().from(S.teams).where(inArray(S.teams.id, [f.homeId, f.awayId]))).map((t) => [t.id, t.short]));
  await db.insert(S.activity).values({
    kind: "bet",
    leagueId: user.leagueId,
    userId: user.id,
    message: `${user.username} pregunta en la J${f.matchday}: ${question} (${teams.get(f.homeId)}–${teams.get(f.awayId)})`,
  });
  return bet;
}

/** Answer a bet. Open until its game kicks off; official or your league's. */
export async function pickBet(db: DB, user: SessionUser, betId: number, option: string, now = new Date()) {
  const [b] = await db.select().from(S.bets).where(eq(S.bets.id, betId));
  if (!b || b.void || (b.leagueId && b.leagueId !== user.leagueId)) throw new GameError("no_bet", 404);
  if (!b.options.includes(option)) throw new GameError("bad_option");
  const [f] = await db.select().from(S.fixtures).where(eq(S.fixtures.id, b.fixtureId));
  if (b.resolvedAt || !f || f.status !== "scheduled" || (f.kickoff && f.kickoff <= now)) throw new GameError("pick_locked", 423);
  await db.insert(S.betPicks).values({ userId: user.id, betId, option }).onConflictDoUpdate({ target: [S.betPicks.userId, S.betPicks.betId], set: { option } });
}

/** Settle or void a community question: league admins for their league, app admins for any. */
export async function answerQuestion(db: DB, user: SessionUser, betId: number, answer: string | null, now = new Date()) {
  const [b] = await db.select().from(S.bets).where(eq(S.bets.id, betId));
  if (!b || b.kind !== "custom" || !b.leagueId) throw new GameError("no_bet", 404);
  if (!user.isAdmin && !(user.leagueAdmin && user.leagueId === b.leagueId)) throw new GameError("forbidden", 403);
  if (b.resolvedAt) throw new GameError("bet_settled", 409);
  if (answer == null) {
    await db.update(S.bets).set({ void: true, answer: null }).where(eq(S.bets.id, betId));
    return;
  }
  if (!b.options.includes(answer)) throw new GameError("bad_option");
  const [f] = await db.select().from(S.fixtures).where(eq(S.fixtures.id, b.fixtureId));
  if (!f || (f.status === "scheduled" && (!f.kickoff || f.kickoff > now))) throw new GameError("not_started", 423);
  await db.update(S.bets).set({ answer, void: false }).where(eq(S.bets.id, betId));
}

/** One matchday as the Jornada screen shows it: games, quiniela, every question. */
export async function matchdayFeed(db: DB, user: SessionUser, number: number | null, now = new Date()) {
  const ctx = await matchdayContext(db, now);
  const n = number ?? ctx.editable?.number ?? ctx.live?.number ?? ctx.mds.at(-1)?.number ?? 1;
  const md = ctx.mds.find((m) => m.number === n);
  if (!md) throw new GameError("no_matchday", 404);
  // The open matchday's official questions go up as soon as anyone looks.
  if (ctx.editable?.number === n) await publishOfficialBets(db, n);

  const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, n));
  const ids = fx.length ? fx.map((f) => f.id) : ["-"];
  const bets = await db
    .select()
    .from(S.bets)
    .where(and(inArray(S.bets.fixtureId, ids), or(isNull(S.bets.leagueId), eq(S.bets.leagueId, user.leagueId ?? "-"))));
  const betIds = bets.length ? bets.map((b) => b.id) : [-1];
  const members = user.leagueId ? await leagueMembers(db, user.leagueId) : [];
  const memberIds = members.length ? members.map((m) => m.id) : ["-"];
  const names = new Map(members.map((m) => [m.id, m.username]));
  const [mine, counts, quiniela] = await Promise.all([
    db.select().from(S.betPicks).where(and(eq(S.betPicks.userId, user.id), inArray(S.betPicks.betId, betIds))),
    db
      .select({ betId: S.betPicks.betId, option: S.betPicks.option, n: sql<number>`count(*)::int` })
      .from(S.betPicks)
      .where(and(inArray(S.betPicks.betId, betIds), inArray(S.betPicks.userId, memberIds)))
      .groupBy(S.betPicks.betId, S.betPicks.option),
    db.select().from(S.quinielaPicks).where(and(eq(S.quinielaPicks.userId, user.id), inArray(S.quinielaPicks.fixtureId, ids))),
  ]);
  const fxById = new Map(fx.map((f) => [f.id, f]));
  const started = (fid: string) => {
    const f = fxById.get(fid);
    return !f || f.status !== "scheduled" || (!!f.kickoff && f.kickoff <= now);
  };
  const isAdmin = user.isAdmin || user.leagueAdmin;
  // Old one-per-game auto bets: kept as history once their game has started,
  // hidden before that (the five official questions replace them).
  const visible = bets.filter((b) => b.official || b.leagueId || b.resolvedAt || started(b.fixtureId));

  const allowed = await creatableMatchdays(db, now);
  const block = createBlock(allowed.find((m) => m.number === n), now);
  const custom = bets.filter((b) => b.leagueId);
  const usedByMe = custom.filter((b) => b.createdBy === user.id).length;

  return {
    number: n,
    matchdays: ctx.mds.map((m) => m.number),
    current: ctx.editable?.number ?? ctx.live?.number ?? null,
    phase: phaseOf(md, now),
    lockAt: md.lockAt,
    cardsOpenAt: md.cardsOpenAt,
    fixtures: fx
      .map((f) => ({ ...f, pickOpen: ctx.editable?.number === n && canPick(ctx.editable, f.kickoff, now) && f.status === "scheduled" }))
      .sort((a, b) => (a.kickoff?.getTime() ?? 9e15) - (b.kickoff?.getTime() ?? 9e15)),
    quiniela: Object.fromEntries(quiniela.map((q) => [q.fixtureId, q.sign])),
    bets: visible
      .map((b) => ({
        id: b.id,
        fixtureId: b.fixtureId,
        question: b.question,
        options: b.options,
        official: b.official || !b.leagueId,
        author: b.createdBy ? (names.get(b.createdBy) ?? "Alguien") : null,
        mineAuthor: b.createdBy === user.id,
        createdAt: b.createdAt,
        answer: b.answer,
        void: b.void,
        resolvedAt: b.resolvedAt,
        mine: mine.find((p) => p.betId === b.id)?.option ?? null,
        counts: Object.fromEntries(counts.filter((c) => c.betId === b.id).map((c) => [c.option, c.n])),
        pickOpen: !b.void && !b.resolvedAt && !started(b.fixtureId),
        canSettle: !!b.leagueId && isAdmin && !b.resolvedAt && !b.void,
        canAnswer: !!b.leagueId && isAdmin && !b.resolvedAt && !b.void && started(b.fixtureId),
      }))
      .sort((a, b) => Number(b.official) - Number(a.official) || (fxById.get(a.fixtureId)?.kickoff?.getTime() ?? 0) - (fxById.get(b.fixtureId)?.kickoff?.getTime() ?? 0) || a.id - b.id),
    create: {
      block: block ?? (usedByMe >= CUSTOM_PER_USER ? "custom_one_each" : custom.filter((b) => !b.void).length >= CUSTOM_PER_LEAGUE ? "custom_full" : null),
      deadline: md.lockAt ? new Date(md.lockAt.getTime() - CUSTOM_LEAD_MS) : null,
      used: usedByMe,
      count: custom.filter((b) => !b.void).length,
      cap: CUSTOM_PER_LEAGUE,
    },
  };
}
