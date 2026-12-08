import { and, eq, inArray, or } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema as S } from "@/lib/db";
import { betPayouts } from "@/lib/game/engine";
import { chronological, GameError } from "./game";

const sign = (h: number, a: number) => (h > a ? "1" : h < a ? "2" : "X");

/**
 * One manager's matchday, after the fact: points by source, the lineup with
 * what each player gave, quiniela, questions, cards, the games' results and
 * where it left them in the league that week.
 */
export async function historyView(db: DB, viewer: { id: string; leagueId: string | null }, targetId: string | null, n: number | null) {
  if (!viewer.leagueId) throw new GameError("needs_league", 409);
  const members = await db.select({ id: S.users.id, username: S.users.username }).from(S.users).where(eq(S.users.leagueId, viewer.leagueId));
  const ids = members.map((m) => m.id);
  const uid = targetId ?? viewer.id;
  if (!ids.includes(uid)) throw new GameError("not_found", 404);

  const allScores = ids.length ? await db.select().from(S.matchdayScores).where(inArray(S.matchdayScores.userId, ids)) : [];
  const has = new Set(allScores.map((s) => s.matchday));
  const mdRows = chronological((await db.select().from(S.matchdays)).filter((m) => has.has(m.number)));
  const scored = mdRows.map((m) => m.number);
  const dates = Object.fromEntries(mdRows.map((m) => [m.number, m.windowStart]));
  const md = n && scored.includes(n) ? n : (scored.at(-1) ?? null);

  // Season line: this manager's points and the league average, matchday by matchday.
  const series = scored.map((m) => {
    const row = allScores.filter((s) => s.matchday === m);
    const mine = row.find((s) => s.userId === uid);
    return { matchday: m, total: mine?.total ?? 0, avg: row.length ? row.reduce((a, s) => a + s.total, 0) / row.length : 0 };
  });
  const base = { members, user: uid, matchdays: scored, dates, series };
  if (md == null) return { ...base, matchday: null };

  const week = allScores.filter((s) => s.matchday === md).sort((a, b) => b.total - a.total);
  const score = week.find((s) => s.userId === uid) ?? null;
  // Standing after this matchday, counting every matchday up to it.
  const upTo = new Map<string, number>();
  const until = new Set(scored.slice(0, scored.indexOf(md) + 1));
  for (const s of allScores) if (until.has(s.matchday)) upTo.set(s.userId, (upTo.get(s.userId) ?? 0) + s.total);
  const table = [...upTo].sort((a, b) => b[1] - a[1]);

  const fixtures = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, md));
  const fxIds = fixtures.map((f) => f.id);
  const [snap] = await db.select().from(S.lineupSnapshots).where(and(eq(S.lineupSnapshots.userId, uid), eq(S.lineupSnapshots.matchday, md)));
  const lineupIds = snap ? [...snap.starters, ...snap.bench] : [];
  const stats = lineupIds.length && fxIds.length
    ? await db.select().from(S.playerStats).where(and(inArray(S.playerStats.fixtureId, fxIds), inArray(S.playerStats.playerId, lineupIds)))
    : [];
  const contrib = (score?.detail as { players?: Record<string, number> } | undefined)?.players ?? {};
  const line = (pid: string) => {
    const r = stats.filter((s) => s.playerId === pid);
    if (!r.length) return { playerId: pid, played: false, minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, points: null, contribution: contrib[pid] ?? null };
    const sum = (k: "minutes" | "goals" | "assists" | "yellow" | "red") => r.reduce((a, s) => a + s[k], 0);
    return {
      playerId: pid,
      played: sum("minutes") > 0,
      minutes: sum("minutes"),
      goals: sum("goals"),
      assists: sum("assists"),
      yellow: sum("yellow"),
      red: sum("red"),
      points: r.reduce((a, s) => a + (s.pointsOverride ?? s.points ?? 0), 0),
      contribution: contrib[pid] ?? null,
    };
  };

  const qp = fxIds.length ? await db.select().from(S.quinielaPicks).where(and(eq(S.quinielaPicks.userId, uid), inArray(S.quinielaPicks.fixtureId, fxIds))) : [];
  const picks = new Map(qp.map((p) => [p.fixtureId, p.sign]));

  const betRows = fxIds.length
    ? await db.select().from(S.bets).where(and(inArray(S.bets.fixtureId, fxIds), eq(S.bets.void, false), or(eq(S.bets.official, true), eq(S.bets.leagueId, viewer.leagueId))))
    : [];
  const bp = betRows.length ? await db.select().from(S.betPicks).where(inArray(S.betPicks.betId, betRows.map((b) => b.id))) : [];
  const bets = betRows
    .map((b) => {
      const league = bp.filter((p) => p.betId === b.id && ids.includes(p.userId));
      const mine = league.find((p) => p.userId === uid);
      if (!mine) return null;
      const pay = b.answer ? (betPayouts(league, b.answer)[uid] ?? 0) : null;
      return { id: b.id, fixtureId: b.fixtureId, question: b.question, official: b.official, pick: mine.option, answer: b.answer, payout: pay };
    })
    .filter((x) => x !== null);

  const cards = await db
    .select()
    .from(S.cards)
    .where(and(eq(S.cards.matchday, md), eq(S.cards.status, "played"), or(eq(S.cards.userId, uid), eq(S.cards.targetUserId, uid))));

  return {
    ...base,
    matchday: {
      number: md,
      score: score && { squad: score.squad, quiniela: score.quiniela, bets: score.bets, cards: score.cards, ffp: score.ffp, total: score.total, notes: (score.detail as { notes?: string[] }).notes ?? [] },
      rank: score ? week.findIndex((s) => s.userId === uid) + 1 : null,
      week: week.map((s) => ({ userId: s.userId, total: s.total })),
      standing: table.findIndex(([u]) => u === uid) + 1,
      lineup: snap && { formation: snap.formation, captain: snap.captain, starters: snap.starters.map(line), bench: snap.bench.map(line) },
      fixtures: fixtures
        .sort((a, b) => (a.kickoff?.getTime() ?? 0) - (b.kickoff?.getTime() ?? 0))
        .map((f) => ({
          id: f.id,
          homeId: f.homeId,
          awayId: f.awayId,
          kickoff: f.kickoff,
          status: f.status,
          homeScore: f.homeScore,
          awayScore: f.awayScore,
          pick: picks.get(f.id) ?? null,
          hit: f.status === "finished" && f.homeScore != null && f.awayScore != null && picks.has(f.id) ? picks.get(f.id) === sign(f.homeScore, f.awayScore) : null,
        })),
      bets,
      cards: cards.map((c) => ({ id: c.id, type: c.type, by: c.userId, target: c.targetUserId, targetPlayer: c.targetPlayerId, outcome: c.outcome })),
    },
  };
}
