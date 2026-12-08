/**
 * LOCAL ONLY. Plays the season so far for the test league ("Liga de pruebas",
 * the one the dev "aaa" login uses): fresh squads, a lineup and captain per
 * matchday, quiniela and bet picks, and cards played by everyone. Every played
 * matchday is then locked and scored by the real engine (tick.ts), and a
 * matchday past its lock but not finished is locked as "en juego". Re-runnable.
 */
import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema as S } from "@/lib/db";
import { CARDS, drawPack } from "@/lib/game/cards";
import { FORMATIONS, POSITIONS, SQUAD_SHAPE, parseFormation, type Position } from "@/lib/game/rules";
import { lockMatchday, resolveMain } from "./tick";
import { ingestStats, recomputeWindows } from "./sync";
import { publishOfficialBets } from "./bets";
import { questionText, type QSpec } from "@/lib/game/bets";

const LEAGUE = "lg_dev";
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const shuffle = <T,>(xs: T[]) => [...xs].sort(() => Math.random() - 0.5);

export async function simulateSeason(db: DB) {
  if (process.env.DATABASE_URL || process.env.VERCEL) throw new Error("local only");
  // Test accounts from before the rename.
  await db.update(S.users).set({ email: sql`replace(${S.users.email}, '@calcetto.local', '@pachanga.local')` }).where(sql`${S.users.email} like '%@calcetto.local'`);
  // The league the dev "aaa" login enters, with five rivals.
  if (!(await db.select().from(S.leagues).where(eq(S.leagues.id, LEAGUE))).length) {
    await db.insert(S.leagues).values({ id: LEAGUE, name: "Liga de pruebas", code: "PRUEBA" });
  }
  for (const [i, username] of ["aaa", "Nacho", "Sara", "Bea", "Rubén", "Álex"].entries()) {
    const email = i === 0 ? "aaa@pachanga.local" : `dev${i}@pachanga.local`;
    const [u] = await db.select().from(S.users).where(eq(S.users.email, email));
    if (!u) await db.insert(S.users).values({ id: randomUUID(), email, username, leagueId: LEAGUE, isAdmin: i === 0, leagueAdmin: i === 0 });
    else await db.update(S.users).set({ leagueId: LEAGUE }).where(eq(S.users.id, u.id));
  }
  const members = await db.select().from(S.users).where(eq(S.users.leagueId, LEAGUE));
  const ids = members.map((u) => u.id);
  const name = new Map(members.map((u) => [u.id, u.username ?? "?"]));
  console.log(`League: ${members.map((u) => u.username).join(", ")}`);

  // ── Wipe this league's game history (idempotent re-runs) ────────────────────
  for (const t of [S.lineupSnapshots, S.captains, S.matchdayScores, S.cards, S.quinielaPicks, S.betPicks, S.squadPlayers] as const) {
    await db.delete(t).where(inArray(t.userId, ids));
  }
  await db.delete(S.activity).where(eq(S.activity.leagueId, LEAGUE));
  const oldQs = await db.select({ id: S.bets.id }).from(S.bets).where(eq(S.bets.leagueId, LEAGUE));
  if (oldQs.length) {
    await db.delete(S.betPicks).where(inArray(S.betPicks.betId, oldQs.map((b) => b.id)));
    await db.delete(S.bets).where(inArray(S.bets.id, oldQs.map((b) => b.id)));
  }
  // Box scores with the fantasy-points fields (200 games a pass).
  for (let i = 0; i < 8; i++) if (!(await ingestStats(db)).fixtures) break;
  await db.delete(S.leagueRetired).where(eq(S.leagueRetired.leagueId, LEAGUE));
  await db.update(S.users).set({ signingCards: 0 }).where(inArray(S.users.id, ids));

  // ── Squads: varied, biased to players who actually play ─────────────────────
  const pool = await db.select().from(S.players).where(eq(S.players.active, true));
  const byPos = Object.fromEntries(POSITIONS.map((p) => [p, pool.filter((x) => x.position === p)])) as Record<Position, typeof pool>;
  const squads = new Map<string, { id: string; pos: Position }[]>();
  for (const u of members) {
    const formation = pick([...FORMATIONS]);
    const shape = parseFormation(formation);
    const squad: { id: string; pos: Position; starter: boolean }[] = [];
    for (const pos of POSITIONS) {
      const ranked = [...byPos[pos]].map((p) => ({ p, s: p.appearances / 8 + (p.photoUrl ? 1 : 0) + Math.random() * 3.5 })).sort((a, b) => b.s - a.s);
      ranked.slice(0, SQUAD_SHAPE[pos]).forEach(({ p }, k) => squad.push({ id: p.id, pos, starter: k < shape[pos] }));
    }
    await db.update(S.users).set({ formation }).where(eq(S.users.id, u.id));
    await db.insert(S.squadPlayers).values(squad.map((x) => ({ userId: u.id, playerId: x.id, starter: x.starter })));
    squads.set(u.id, squad);
  }

  // ── Matchdays ───────────────────────────────────────────────────────────────
  const mds = (await db.select().from(S.matchdays)).sort((a, b) => a.number - b.number);
  const now = new Date();
  // Played matchdays: every fixture finished with stats in.
  const allFx = await db.select().from(S.fixtures);
  const finished = mds.filter((m) => {
    if (m.closedAt) return true;
    const fx = allFx.filter((f) => f.matchday === m.number && f.status !== "postponed" && f.status !== "canceled");
    return m.lockAt && m.lockAt < now && fx.length > 0 && fx.every((f) => f.status === "finished" && f.statsIngestedAt);
  });
  const current = mds.find((m) => !finished.includes(m) && m.lockAt && m.lockAt <= now && !(m.closedAt));
  const teamName = new Map((await db.select().from(S.teams)).map((t) => [t.id, t.name]));

  /** Two or three community questions, built like the app builds them; settled from the box score. */
  async function communityQuestions(m: (typeof mds)[number], fx: (typeof allFx)[number][]) {
    if (!fx.length) return;
    const askers = shuffle(ids).slice(0, 2 + Math.floor(Math.random() * 2));
    const at = new Date(Math.min(now.getTime() - 3_600_000, m.lockAt!.getTime() - 3 * 86_400_000));
    for (const u of askers) {
      const f = pick(fx);
      const side = pick([f.homeId, f.awayId]);
      const star = pick(pool.filter((p) => p.teamId === side && p.position !== "GK").sort((a, b) => b.appearances - a.appearances).slice(0, 5));
      const options: QSpec[] = [{ t: "t_win", team: side }, { t: "t_clean", team: side }, { t: "m_goals_over", n: 2 }, { t: "m_cards_over", n: 5 }, { t: "m_btts" }];
      if (star) options.push({ t: "p_goal", player: star.id }, { t: "p_yellow", player: star.id }, { t: "p_ga", player: star.id });
      const spec = pick(options);
      const question = questionText(spec, { player: star?.shortName, team: "team" in spec ? teamName.get(spec.team) : undefined });
      await db.insert(S.bets).values({ fixtureId: f.id, kind: "custom", question, options: ["Sí", "No"], spec, leagueId: LEAGUE, createdBy: u, createdAt: at });
      await db.insert(S.activity).values({ kind: "bet", leagueId: LEAGUE, userId: u, message: `${name.get(u)} pregunta en la J${m.number}: ${question}`, createdAt: at });
    }
  }

  async function prepare(m: (typeof mds)[number]) {
    const fx = await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, m.number));
    await publishOfficialBets(db, m.number, { includePlayed: true });
    await communityQuestions(m, fx);
    const allBets = await db.select().from(S.bets).where(and(inArray(S.bets.fixtureId, fx.map((f) => f.id)), or(isNull(S.bets.leagueId), eq(S.bets.leagueId, LEAGUE))));
    const lineups = new Map<string, string[]>();
    for (const u of members) {
      const squad = squads.get(u.id)!;
      const starters = (await db.select().from(S.squadPlayers).where(and(eq(S.squadPlayers.userId, u.id), eq(S.squadPlayers.starter, true)))).map((s) => s.playerId);
      lineups.set(u.id, starters);
      const attackers = starters.filter((id) => squad.find((x) => x.id === id)?.pos !== "GK");
      await db.insert(S.captains).values({ userId: u.id, matchday: m.number, playerId: pick(attackers) });
      // Quiniela: home teams a bit more likely.
      if (fx.length) await db.insert(S.quinielaPicks).values(fx.map((f) => ({ userId: u.id, fixtureId: f.id, sign: pick(["1", "1", "X", "2"]) })));
      const bets = allBets.filter((b) => fx.some((f) => f.id === b.fixtureId));
      const mine = bets.filter(() => Math.random() < 0.7);
      if (mine.length) await db.insert(S.betPicks).values(mine.map((b) => ({ userId: u.id, betId: b.id, option: pick(b.options) })));
    }

    // Cards: everyone gets a pack and plays 1–3 of them during the card phase.
    const open = m.cardsOpenAt?.getTime() ?? (m.lockAt!.getTime() - 3 * 3_600_000);
    const lock = m.lockAt!.getTime();
    for (const u of members) {
      const pack = drawPack();
      const plays = new Set(shuffle(pack.map((_, i) => i)).slice(0, 1 + Math.floor(Math.random() * 3)));
      const rivals = ids.filter((x) => x !== u.id);
      const mine = lineups.get(u.id)!;
      for (const [i, type] of pack.entries()) {
        const def = CARDS[type];
        if (!plays.has(i)) {
          await db.insert(S.cards).values({ userId: u.id, matchday: m.number, type });
          continue;
        }
        let targetUserId: string | null = null;
        let targetPlayerId: string | null = null;
        if (def.target === "own") targetPlayerId = pick(mine);
        if (def.target === "rival" || def.target === "rivalPlayer") targetUserId = pick(rivals);
        if (def.target === "rivalPlayer") targetPlayerId = pick(lineups.get(targetUserId!)!);
        const playedAt = new Date(open + Math.random() * (lock - open - 600_000));
        await db.insert(S.cards).values({ userId: u.id, matchday: m.number, type, status: "played", playedAt, targetUserId, targetPlayerId });
      }
    }
  }

  async function datedActivity(since: number, at: Date) {
    await db.update(S.activity).set({ createdAt: at }).where(and(gt(S.activity.id, since), eq(S.activity.leagueId, LEAGUE)));
    // Global phase news from re-locking would duplicate the real history.
    await db.delete(S.activity).where(and(gt(S.activity.id, since), or(isNull(S.activity.leagueId), ne(S.activity.leagueId, LEAGUE))));
  }
  const lastActivity = async () => (await db.select({ id: S.activity.id }).from(S.activity).orderBy(S.activity.id)).at(-1)?.id ?? 0;

  for (const m of finished) {
    // Re-open the matchday for this league only: other leagues keep their snapshots.
    await db.update(S.matchdays).set({ lockedAt: null, resolvedAt: null, closedAt: null }).where(eq(S.matchdays.number, m.number));
    const fxIds = (await db.select({ id: S.fixtures.id }).from(S.fixtures).where(eq(S.fixtures.matchday, m.number))).map((f) => f.id);
    if (fxIds.length) await db.update(S.bets).set({ resolvedAt: null }).where(and(inArray(S.bets.fixtureId, fxIds), ne(S.bets.kind, "custom")));
    await prepare(m);
    const before = await lastActivity();
    await lockMatchday(db, (await db.select().from(S.matchdays).where(eq(S.matchdays.number, m.number)))[0]);
    await resolveMain(db, (await db.select().from(S.matchdays).where(eq(S.matchdays.number, m.number)))[0]);
    const end = new Date((m.windowEnd ?? m.lockAt!).getTime() + 3 * 3_600_000);
    await db.update(S.matchdays).set({ lockedAt: m.lockAt, resolvedAt: end, closedAt: end, packsDealtAt: m.cardsOpenAt ?? m.lockAt }).where(eq(S.matchdays.number, m.number));
    await datedActivity(before, end);
    console.log(`J${m.number} played`);
  }

  // The open matchday: its official questions and a couple from the players.
  const next = mds.find((m) => !m.lockedAt && m.lockAt && m.lockAt > now);
  if (next) {
    await publishOfficialBets(db, next.number);
    await communityQuestions(next, allFx.filter((f) => f.matchday === next.number && f.status === "scheduled"));
  }

  if (current) {
    await prepare(current);
    const before = await lastActivity();
    await lockMatchday(db, current);
    await db.update(S.matchdays).set({ lockedAt: current.lockAt, packsDealtAt: current.cardsOpenAt ?? current.lockAt }).where(eq(S.matchdays.number, current.number));
    await datedActivity(before, current.lockAt!);
    console.log(`J${current.number} locked: en juego`);
  }

  // Some banter in the chat.
  await db.delete(S.chatMessages).where(eq(S.chatMessages.leagueId, LEAGUE));
  const lines = [
    "¿Quién me ha metido el Embargo? Que dé la cara",
    "Esta jornada el capitán no me falla, palabra",
    "@aaa vaya suerte con el Espontáneo la semana pasada",
    "Os aviso: llevo una Tarjeta roja guardada",
    "El VAR me odia, literal",
    "Pleno en la quiniela y aun así quinto, no lo entiendo",
    "Mañana fichaje bomba, atentos",
    "Quien vaya último paga las cañas el domingo",
  ];
  const t0 = now.getTime() - 3 * 86_400_000;
  for (const [i, text] of lines.entries()) {
    await db.insert(S.chatMessages).values({ userId: ids[(i + 1) % ids.length], leagueId: LEAGUE, text, createdAt: new Date(t0 + i * 7 * 3_600_000) });
  }

  // Back to the real calendar for the next matchday (undoes the old test buttons).
  await db.update(S.matchdays).set({ manualWindow: false }).where(eq(S.matchdays.manualWindow, true));
  await recomputeWindows(db);

  const table = await db.select().from(S.matchdayScores).where(inArray(S.matchdayScores.userId, ids));
  const totals = new Map<string, number>();
  for (const r of table) totals.set(r.userId, (totals.get(r.userId) ?? 0) + r.total);
  console.log("\nClasificación:");
  for (const [u, t] of [...totals].sort((a, b) => b[1] - a[1])) console.log(`  ${name.get(u)!.padEnd(8)} ${Math.round(t)}`);
  return { totals: [...totals].sort((a, b) => b[1] - a[1]).map(([u, t]) => ({ username: name.get(u), total: Math.round(t) })) };

}
