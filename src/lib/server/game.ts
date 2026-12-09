import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema as S } from "@/lib/db";
import { CARDS } from "@/lib/game/cards";
import { FORMATIONS, POSITIONS, SQUAD_SHAPE, SQUAD_SIZE, parseFormation, ownershipPct } from "@/lib/game/rules";
import { canEditTeam, canPick, canPlayCards, editableMatchday, liveMatchday, phaseOf } from "@/lib/game/schedule";
import { leagueMembers, retiredIn } from "./league";
import { dealPacks, standings } from "./tick";
import { publishOfficialBets } from "./bets";

export class GameError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export async function matchdayContext(db: DB, now = new Date()) {
  const mds = (await db.select().from(S.matchdays)).sort((a, b) => a.number - b.number);
  const editable = editableMatchday(mds, now);
  const live = liveMatchday(mds, now);
  const lastResolved = [...mds].reverse().find((m) => m.resolvedAt && m.lockedAt && m.lockedAt.getTime() !== m.resolvedAt.getTime()) ?? null;
  return { mds, editable, live, lastResolved };
}

/** Matchdays in the order they're played: by the main block's first kickoff, else by number. */
export function chronological<M extends { number: number; windowStart: Date | null }>(mds: M[]) {
  return [...mds].sort((a, b) => (a.windowStart?.getTime() ?? Infinity) - (b.windowStart?.getTime() ?? Infinity) || a.number - b.number);
}

/** Players whose club has already kicked off in the matchday being prepared (brought-forward games). */
export async function lockedPlayers(db: DB, md: number | null, now = new Date()) {
  if (md == null) return new Set<string>();
  const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, md));
  const started = new Set<string>();
  for (const f of fx) {
    if ((f.kickoff && f.kickoff <= now) || f.status === "live" || f.status === "finished") {
      started.add(f.homeId);
      started.add(f.awayId);
    }
  }
  if (!started.size) return new Set<string>();
  const ps = await db.select({ id: S.players.id }).from(S.players).where(inArray(S.players.teamId, [...started]));
  return new Set(ps.map((p) => p.id));
}

async function ensureTeamEditable(db: DB, now: Date) {
  const { editable } = await matchdayContext(db, now);
  if (!canEditTeam(editable, now)) throw new GameError("team_locked", 423);
  return editable;
}

async function userSquad(db: DB, userId: string) {
  return db.select().from(S.squadPlayers).where(eq(S.squadPlayers.userId, userId));
}

async function hasPlayedAMatchday(db: DB, userId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(S.lineupSnapshots).where(eq(S.lineupSnapshots.userId, userId));
  return r.n > 0;
}

function checkShape(ids: string[], pos: Map<string, string>) {
  if (new Set(ids).size !== ids.length) throw new GameError("duplicate_player");
  if (ids.length !== SQUAD_SIZE) throw new GameError("squad_size");
  for (const p of POSITIONS) {
    if (ids.filter((id) => pos.get(id) === p).length !== SQUAD_SHAPE[p]) throw new GameError(`shape_${p}`);
  }
}

/** Starters for a formation: keep current starters where possible, fill by form. */
function autoStarters(ids: string[], formation: string, pos: Map<string, string>, prefer: Set<string>, form: Map<string, number>) {
  const shape = parseFormation(formation);
  const out: string[] = [];
  for (const p of POSITIONS) {
    const list = ids.filter((id) => pos.get(id) === p).sort((a, b) => Number(prefer.has(b)) - Number(prefer.has(a)) || (form.get(b) ?? 0) - (form.get(a) ?? 0));
    out.push(...list.slice(0, shape[p]));
  }
  return out;
}

/**
 * Pick the whole 16-man squad. Free while the manager hasn't had a matchday
 * locked yet (joining mid-season); afterwards changes go through transfers.
 */
export async function draftSquad(db: DB, userId: string, ids: string[], formation: string, now = new Date()) {
  if (!FORMATIONS.includes(formation as never)) throw new GameError("bad_formation");
  // A manager without a full squad (new joiner) may draft until the matchday
  // locks, even in the cards phase; everyone else follows the normal window.
  const { editable } = await matchdayContext(db, now);
  const incomplete = (await userSquad(db, userId)).length < SQUAD_SIZE;
  const md = incomplete ? editable : await ensureTeamEditable(db, now);
  if (await hasPlayedAMatchday(db, userId)) throw new GameError("use_transfers");
  const ps = await db.select().from(S.players).where(inArray(S.players.id, ids.length ? ids : ["-"]));
  const lg = await leagueOf(db, userId);
  const gone = lg ? await retiredIn(db, lg) : new Set<string>();
  if (ps.some((p) => gone.has(p.id) || !p.active)) throw new GameError("player_unavailable");
  const pos = new Map(ps.map((p) => [p.id, p.position]));
  checkShape(ids, pos);
  const locked = await lockedPlayers(db, md?.number ?? null, now);
  const current = new Set((await userSquad(db, userId)).map((s) => s.playerId));
  if (ids.some((id) => locked.has(id) && !current.has(id)) || [...current].some((id) => locked.has(id) && !ids.includes(id))) {
    throw new GameError("player_locked", 423);
  }
  const form = new Map(ps.map((p) => [p.id, p.appearances ? p.pointsSum / p.appearances : 0]));
  const starters = new Set(autoStarters(ids, formation, pos, new Set(), form));
  await db.delete(S.squadPlayers).where(eq(S.squadPlayers.userId, userId));
  await db.insert(S.squadPlayers).values(ids.map((id) => ({ userId, playerId: id, starter: starters.has(id) })));
  await db.update(S.users).set({ formation }).where(eq(S.users.id, userId));
  if (md) await db.delete(S.captains).where(and(eq(S.captains.userId, userId), eq(S.captains.matchday, md.number)));
  return { starters: [...starters] };
}

/** Set formation + starting XI. Locked players can't move between XI and bench. */
export async function setLineup(db: DB, userId: string, formation: string, starters: string[], now = new Date()) {
  if (!FORMATIONS.includes(formation as never)) throw new GameError("bad_formation");
  const md = await ensureTeamEditable(db, now);
  const squad = await userSquad(db, userId);
  if (squad.length !== SQUAD_SIZE) throw new GameError("squad_incomplete");
  const ids = new Set(squad.map((s) => s.playerId));
  if (starters.some((s) => !ids.has(s)) || new Set(starters).size !== starters.length) throw new GameError("bad_starters");
  const ps = await db.select({ id: S.players.id, position: S.players.position }).from(S.players).where(inArray(S.players.id, [...ids]));
  const pos = new Map(ps.map((p) => [p.id, p.position]));
  const shape = parseFormation(formation);
  for (const p of POSITIONS) if (starters.filter((s) => pos.get(s) === p).length !== shape[p]) throw new GameError(`formation_${p}`);
  const locked = await lockedPlayers(db, md?.number ?? null, now);
  const start = new Set(starters);
  for (const s of squad) if (locked.has(s.playerId) && s.starter !== start.has(s.playerId)) throw new GameError("player_locked", 423);
  for (const s of squad) {
    if (s.starter !== start.has(s.playerId)) {
      await db.update(S.squadPlayers).set({ starter: start.has(s.playerId) }).where(and(eq(S.squadPlayers.userId, userId), eq(S.squadPlayers.playerId, s.playerId)));
    }
  }
  await db.update(S.users).set({ formation }).where(eq(S.users.id, userId));
  // The captain must start.
  if (md) {
    const [cap] = await db.select().from(S.captains).where(and(eq(S.captains.userId, userId), eq(S.captains.matchday, md.number)));
    if (cap && !start.has(cap.playerId)) await db.delete(S.captains).where(and(eq(S.captains.userId, userId), eq(S.captains.matchday, md.number)));
  }
}

export async function setCaptain(db: DB, userId: string, playerId: string, now = new Date()) {
  const md = await ensureTeamEditable(db, now);
  if (!md) throw new GameError("no_matchday");
  const [row] = await db.select().from(S.squadPlayers).where(and(eq(S.squadPlayers.userId, userId), eq(S.squadPlayers.playerId, playerId)));
  if (!row?.starter) throw new GameError("captain_must_start");
  const locked = await lockedPlayers(db, md.number, now);
  const [cur] = await db.select().from(S.captains).where(and(eq(S.captains.userId, userId), eq(S.captains.matchday, md.number)));
  if (locked.has(playerId) || (cur && locked.has(cur.playerId))) throw new GameError("player_locked", 423);
  await db.insert(S.captains).values({ userId, matchday: md.number, playerId }).onConflictDoUpdate({ target: [S.captains.userId, S.captains.matchday], set: { playerId } });
}

/** Replace one player with another of the same position. Costs a signing card once you've played a matchday. */
export async function transfer(db: DB, userId: string, outId: string, inId: string, now = new Date()) {
  const md = await ensureTeamEditable(db, now);
  const squad = await userSquad(db, userId);
  const out = squad.find((s) => s.playerId === outId);
  if (!out) throw new GameError("not_in_squad");
  if (squad.some((s) => s.playerId === inId)) throw new GameError("already_in_squad");
  const [a, b] = await Promise.all([
    db.select().from(S.players).where(eq(S.players.id, outId)),
    db.select().from(S.players).where(eq(S.players.id, inId)),
  ]);
  const lg = await leagueOf(db, userId);
  if (!b[0] || !b[0].active || (lg && (await retiredIn(db, lg)).has(inId))) throw new GameError("player_unavailable");
  if (a[0]?.position !== b[0].position) throw new GameError("same_position_only");
  const locked = await lockedPlayers(db, md?.number ?? null, now);
  if (locked.has(outId) || locked.has(inId)) throw new GameError("player_locked", 423);
  const paid = await hasPlayedAMatchday(db, userId);
  if (paid) {
    const res = await db.update(S.users).set({ signingCards: sql`${S.users.signingCards} - 1` }).where(and(eq(S.users.id, userId), sql`${S.users.signingCards} > 0`)).returning();
    if (!res.length) throw new GameError("no_signing_cards", 402);
  }
  await db.delete(S.squadPlayers).where(and(eq(S.squadPlayers.userId, userId), eq(S.squadPlayers.playerId, outId)));
  await db.insert(S.squadPlayers).values({ userId, playerId: inId, starter: out.starter });
  await db.insert(S.transfers).values({ userId, matchday: md?.number ?? null, outPlayer: outId, inPlayer: inId, usedSigningCard: paid });
  if (md) {
    const [cap] = await db.select().from(S.captains).where(and(eq(S.captains.userId, userId), eq(S.captains.matchday, md.number)));
    if (cap?.playerId === outId) await db.delete(S.captains).where(and(eq(S.captains.userId, userId), eq(S.captains.matchday, md.number)));
  }
  const [u] = await db.select({ name: S.users.username }).from(S.users).where(eq(S.users.id, userId));
  await db.insert(S.activity).values({ kind: "transfer", userId, message: `${u?.name} ficha a ${b[0].shortName} y sale ${a[0]?.shortName}` });
}

export async function pickQuiniela(db: DB, userId: string, fixtureId: string, sign: string, now = new Date()) {
  if (!["1", "X", "2"].includes(sign)) throw new GameError("bad_sign");
  const [f] = await db.select().from(S.fixtures).where(eq(S.fixtures.id, fixtureId));
  if (!f) throw new GameError("no_fixture", 404);
  const { editable } = await matchdayContext(db, now);
  if (!editable || f.matchday !== editable.number) throw new GameError("not_open", 423);
  if (!canPick(editable, f.kickoff, now) || f.status !== "scheduled") throw new GameError("pick_locked", 423);
  await db.insert(S.quinielaPicks).values({ userId, fixtureId, sign, updatedAt: now }).onConflictDoUpdate({ target: [S.quinielaPicks.userId, S.quinielaPicks.fixtureId], set: { sign, updatedAt: now } });
}

export async function playCard(db: DB, userId: string, cardId: number, target: { userId?: string | null; playerId?: string | null }, now = new Date()) {
  const [c] = await db.select().from(S.cards).where(and(eq(S.cards.id, cardId), eq(S.cards.userId, userId)));
  if (!c || c.status !== "hand") throw new GameError("no_card", 404);
  const md = (await matchdayContext(db, now)).mds.find((m) => m.number === c.matchday) ?? null;
  if (!canPlayCards(md, now)) throw new GameError("cards_closed", 423);
  const def = CARDS[c.type];
  let targetUserId: string | null = null;
  let targetPlayerId: string | null = null;
  if (def.target === "own") {
    const [own] = await db.select().from(S.squadPlayers).where(and(eq(S.squadPlayers.userId, userId), eq(S.squadPlayers.playerId, target.playerId ?? "")));
    if (!own) throw new GameError("target_not_yours");
    targetPlayerId = own.playerId;
  } else if (def.target === "rival" || def.target === "rivalPlayer") {
    if (!target.userId || target.userId === userId) throw new GameError("pick_rival");
    const [rival] = await db.select().from(S.users).where(eq(S.users.id, target.userId));
    if (!rival?.username || !rival.leagueId || rival.leagueId !== (await leagueOf(db, userId))) throw new GameError("pick_rival");
    targetUserId = rival.id;
    if (def.target === "rivalPlayer") {
      const [rp] = await db.select().from(S.squadPlayers).where(and(eq(S.squadPlayers.userId, rival.id), eq(S.squadPlayers.playerId, target.playerId ?? "")));
      if (!rp) throw new GameError("target_not_in_rival_squad");
      targetPlayerId = rp.playerId;
    }
  }
  const res = await db
    .update(S.cards)
    .set({ status: "played", playedAt: now, targetUserId, targetPlayerId })
    .where(and(eq(S.cards.id, cardId), eq(S.cards.status, "hand")))
    .returning();
  if (!res.length) throw new GameError("no_card", 404);
  return res[0];
}

/** Take a played card back into the hand while the card phase is still open. */
export async function unplayCard(db: DB, userId: string, cardId: number, now = new Date()) {
  const [c] = await db.select().from(S.cards).where(and(eq(S.cards.id, cardId), eq(S.cards.userId, userId)));
  if (!c || c.status !== "played" || c.outcome) throw new GameError("no_card", 404);
  const md = (await matchdayContext(db, now)).mds.find((m) => m.number === c.matchday) ?? null;
  if (!canPlayCards(md, now)) throw new GameError("cards_closed", 423);
  const res = await db
    .update(S.cards)
    .set({ status: "hand", playedAt: null, targetUserId: null, targetPlayerId: null })
    .where(and(eq(S.cards.id, cardId), eq(S.cards.status, "played")))
    .returning();
  if (!res.length) throw new GameError("no_card", 404);
  return res[0];
}

/** The league a manager plays in (null until they create or join one). */
async function leagueOf(db: DB, userId: string) {
  const [u] = await db.select({ leagueId: S.users.leagueId }).from(S.users).where(eq(S.users.id, userId));
  return u?.leagueId ?? null;
}

// ── Read models ─────────────────────────────────────────────────────────────

/** How many managers in this league own each player (drives the % you keep). */
export async function ownership(db: DB, leagueId: string | null) {
  if (!leagueId) return { counts: {} as Record<string, number>, users: 0 };
  const rows = await db
    .select({ id: S.squadPlayers.playerId, n: sql<number>`count(*)::int` })
    .from(S.squadPlayers)
    .innerJoin(S.users, eq(S.users.id, S.squadPlayers.userId))
    .where(eq(S.users.leagueId, leagueId))
    .groupBy(S.squadPlayers.playerId);
  const [{ users }] = await db
    .select({ users: sql<number>`count(distinct ${S.squadPlayers.userId})::int` })
    .from(S.squadPlayers)
    .innerJoin(S.users, eq(S.users.id, S.squadPlayers.userId))
    .where(eq(S.users.leagueId, leagueId));
  return { counts: Object.fromEntries(rows.map((r) => [r.id, r.n])), users };
}

/** Everything the app shell needs in one round trip. */
export async function appState(db: DB, userId: string, now = new Date()) {
  const ctx = await matchdayContext(db, now);
  const focus = ctx.live ?? ctx.editable;
  const mdNums = [ctx.editable?.number, ctx.live?.number].filter((x): x is number => x != null);
  // Cards phase: deal a pack to a late joiner who has none yet.
  if (ctx.editable && phaseOf(ctx.editable, now) === "cards" && canPlayCards(ctx.editable, now)) await dealPacks(db, ctx.editable.number, [userId]);

  const [me] = await db.select().from(S.users).where(eq(S.users.id, userId));
  const lg = me?.leagueId ?? null;
  const members = lg ? await leagueMembers(db, lg) : [];
  const memberIds = members.map((m) => m.id);
  const fx = mdNums.length ? await db.select().from(S.fixtures).where(inArray(S.fixtures.matchday, mdNums)) : [];
  if (ctx.editable) await publishOfficialBets(db, ctx.editable.number);
  const betRows = fx.length
    ? await db.select().from(S.bets).where(and(inArray(S.bets.fixtureId, fx.map((f) => f.id)), eq(S.bets.void, false), or(isNull(S.bets.leagueId), eq(S.bets.leagueId, lg ?? "-"))))
    : [];
  const myBets = betRows.length ? await db.select().from(S.betPicks).where(and(eq(S.betPicks.userId, userId), inArray(S.betPicks.betId, betRows.map((b) => b.id)))) : [];
  const betCounts = betRows.length
    ? await db.select({ betId: S.betPicks.betId, option: S.betPicks.option, n: sql<number>`count(*)::int` }).from(S.betPicks).where(and(inArray(S.betPicks.betId, betRows.map((b) => b.id)), inArray(S.betPicks.userId, memberIds.length ? memberIds : ["-"]))).groupBy(S.betPicks.betId, S.betPicks.option)
    : [];
  const myQ = fx.length ? await db.select().from(S.quinielaPicks).where(and(eq(S.quinielaPicks.userId, userId), inArray(S.quinielaPicks.fixtureId, fx.map((f) => f.id)))) : [];
  const squad = await userSquad(db, userId);
  const caps = await db.select().from(S.captains).where(eq(S.captains.userId, userId));
  const myCards = mdNums.length ? await db.select().from(S.cards).where(and(eq(S.cards.userId, userId), inArray(S.cards.matchday, mdNums))) : [];
  // Ojeador / Filtración: what you learned about a rival with an info card.
  const spies = myCards.filter((c) => c.status === "played" && c.targetUserId && (c.type === "ojeador" || c.type === "filtracion"));
  const intel = await Promise.all(
    spies.map(async (c) => {
      if (c.type === "filtracion") {
        const [cap] = await db.select().from(S.captains).where(and(eq(S.captains.userId, c.targetUserId!), eq(S.captains.matchday, c.matchday)));
        return { cardId: c.id, type: c.type, matchday: c.matchday, userId: c.targetUserId!, captain: cap?.playerId ?? null, cards: [] as { type: string; targetUserId: string | null; targetPlayerId: string | null }[] };
      }
      const theirs = await db.select().from(S.cards).where(and(eq(S.cards.userId, c.targetUserId!), eq(S.cards.matchday, c.matchday), eq(S.cards.status, "played")));
      return { cardId: c.id, type: c.type, matchday: c.matchday, userId: c.targetUserId!, captain: null as string | null, cards: theirs.map((x) => ({ type: x.type, targetUserId: x.targetUserId, targetPlayerId: x.targetPlayerId })) };
    }),
  );
  // Attacks on me are revealed once the matchday locks.
  const incoming = ctx.live ? await db.select().from(S.cards).where(and(eq(S.cards.targetUserId, userId), eq(S.cards.matchday, ctx.live.number), eq(S.cards.status, "played"))) : [];
  const liveSnap = ctx.live ? (await db.select().from(S.lineupSnapshots).where(and(eq(S.lineupSnapshots.userId, userId), eq(S.lineupSnapshots.matchday, ctx.live.number))))[0] ?? null : null;
  const locked = await lockedPlayers(db, ctx.editable?.number ?? null, now);
  const table = lg ? await standings(db, lg) : [];
  const recent = await db.select().from(S.matchdayScores).where(eq(S.matchdayScores.userId, userId)).orderBy(desc(S.matchdayScores.matchday)).limit(10);
  const users = members.map((m) => ({ id: m.id, username: m.username, lastSeenAt: m.lastSeenAt }));
  const league = lg ? (await db.select().from(S.leagues).where(eq(S.leagues.id, lg)))[0] : null;
  const retired = lg ? [...(await retiredIn(db, lg))] : [];
  const playedBefore = await hasPlayedAMatchday(db, userId);
  const fixtureLiveStats = ctx.live
    ? await db.select().from(S.playerStats).where(eq(S.playerStats.matchday, ctx.live.number))
    : [];

  const mdView = (m: typeof ctx.editable) =>
    m && {
      number: m.number,
      phase: phaseOf(m, now),
      cardsOpenAt: m.cardsOpenAt,
      lockAt: m.lockAt,
      windowStart: m.windowStart,
      windowEnd: m.windowEnd,
      canEditTeam: m === ctx.editable && canEditTeam(m, now),
      canPlayCards: canPlayCards(m, now),
    };

  return {
    now,
    me: me && { id: me.id, email: me.email, username: me.username, isAdmin: me.isAdmin, formation: me.formation, signingCards: me.signingCards, pichichiPick: me.pichichiPick, assistPick: me.assistPick, notify: me.notify, freeTransfers: !playedBefore, leagueAdmin: me.leagueAdmin, tutorial: !me.tutorialDoneAt },
    league: league && { id: league.id, name: league.name, code: league.code },
    retired,
    editable: mdView(ctx.editable),
    live: mdView(ctx.live),
    focus: focus?.number ?? null,
    fixtures: fx.map((f) => ({
      ...f,
      pickOpen: ctx.editable?.number === f.matchday && canPick(ctx.editable, f.kickoff, now) && f.status === "scheduled",
    })),
    bets: betRows.map((b) => ({
      ...b,
      mine: myBets.find((p) => p.betId === b.id)?.option ?? null,
      counts: Object.fromEntries(betCounts.filter((c) => c.betId === b.id).map((c) => [c.option, c.n])),
    })),
    quiniela: Object.fromEntries(myQ.map((q) => [q.fixtureId, q.sign])),
    squad: squad.map((s) => ({ playerId: s.playerId, starter: s.starter })),
    captains: Object.fromEntries(caps.map((c) => [c.matchday, c.playerId])),
    cards: myCards,
    incoming,
    intel,
    liveLineup: liveSnap,
    liveStats: fixtureLiveStats,
    lockedPlayers: [...locked],
    standings: table,
    history: recent,
    users,
    ownership: await ownership(db, lg),
  };
}

export async function rivalView(db: DB, viewerId: string, rivalId: string, now = new Date()) {
  const [u] = await db.select({ id: S.users.id, username: S.users.username, formation: S.users.formation, pichichiPick: S.users.pichichiPick, assistPick: S.users.assistPick }).from(S.users).where(eq(S.users.id, rivalId));
  if (!u?.username) throw new GameError("not_found", 404);
  const [lgViewer, lgRival] = await Promise.all([leagueOf(db, viewerId), leagueOf(db, rivalId)]);
  if (!lgViewer || lgViewer !== lgRival) throw new GameError("not_found", 404);
  const ctx = await matchdayContext(db, now);
  const squad = await userSquad(db, rivalId);
  const snap = ctx.live ? (await db.select().from(S.lineupSnapshots).where(and(eq(S.lineupSnapshots.userId, rivalId), eq(S.lineupSnapshots.matchday, ctx.live.number))))[0] ?? null : null;
  // Captain for the matchday being prepared stays secret until lock.
  let capLive = snap?.captain ?? null;
  // During the cards phase lineups are frozen, so captains are public (they're immune to attacks).
  if (!capLive && ctx.editable && phaseOf(ctx.editable, now) === "cards") {
    const [c] = await db.select().from(S.captains).where(and(eq(S.captains.userId, rivalId), eq(S.captains.matchday, ctx.editable.number)));
    capLive = c?.playerId ?? null;
  }
  const scores = await db.select().from(S.matchdayScores).where(eq(S.matchdayScores.userId, rivalId)).orderBy(desc(S.matchdayScores.matchday));
  const cardsOnLive = ctx.live ? await db.select().from(S.cards).where(and(eq(S.cards.userId, rivalId), eq(S.cards.matchday, ctx.live.number), eq(S.cards.status, "played"))) : [];
  return { user: u, squad, liveLineup: snap, liveCaptain: capLive, scores, cards: cardsOnLive, isMe: viewerId === rivalId, live: ctx.live?.number ?? null };
}

export function livePct(owners: number, totalUsers: number) {
  return ownershipPct(owners, totalUsers);
}
