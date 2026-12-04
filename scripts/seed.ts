/**
 * Load the real season: teams, rosters (+ Wikimedia photos), every fixture
 * with its matchday, and box scores for games already played.
 *
 *   npm run seed            real data
 *   npm run seed -- --demo  also create 5 rival managers with squads and picks (local testing)
 *   npm run seed -- --no-photos
 *
 * Matchdays whose lock is already in the past are archived (they happened
 * before the league started), so the game begins with the next open matchday.
 */
import { eq, isNull, and, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb, schema as S } from "../src/lib/db";
import { syncRosters, syncSchedule, ingestStats, syncPhotos, refreshOfficialRounds } from "../src/lib/server/sync";
import { SQUAD_SHAPE, POSITIONS, parseFormation } from "../src/lib/game/rules";
import { editableMatchday } from "../src/lib/game/schedule";

const args = new Set(process.argv.slice(2));
const log = (s: string) => console.log(s);

(async () => {
  const db = await getDb();
  const now = new Date();
  log("· teams & rosters");
  await syncRosters(db, { log });
  if (!args.has("--no-photos")) {
    log("· photos (Wikimedia Commons)");
    await syncPhotos(db, { log });
  }
  log("· official jornada numbers (TheSportsDB, ~90 s)");
  await refreshOfficialRounds(db, { all: true, log });
  log("· full season schedule");
  await syncSchedule(db, { full: true, now, log });

  // Archive matchdays that locked before the league existed.
  const mds = await db.select().from(S.matchdays);
  const past = mds.filter((m) => m.lockAt && m.lockAt <= now && !m.lockedAt).map((m) => m.number);
  if (past.length) {
    await db.update(S.matchdays).set({ lockedAt: now, packsDealtAt: now, resolvedAt: now, closedAt: now }).where(inArray(S.matchdays.number, past));
    log(`· archived ${past.length} past matchdays (1–${Math.max(...past)})`);
  }
  // Every finished fixture's box score — feeds player stats and season totals.
  log("· box scores for played fixtures");
  await ingestStats(db, { log });
  // Archived matchdays' fixtures are history, not points.
  await db.update(S.fixtures).set({ appliedAt: now }).where(and(inArray(S.fixtures.matchday, past.length ? past : [-1]), isNull(S.fixtures.appliedAt)));

  if (args.has("--demo")) await demo(db, now);
  const next = editableMatchday(await db.select().from(S.matchdays), now);
  log(`✓ seeded. Next matchday: ${next?.number ?? "none"} (lock ${next?.lockAt?.toISOString() ?? "-"})`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

async function demo(db: Awaited<ReturnType<typeof getDb>>, now: Date) {
  const names = ["Lucía", "Mario", "Pablo", "Irene", "Dani"];
  const pool = await db.select().from(S.players).where(eq(S.players.active, true));
  const byPos = Object.fromEntries(POSITIONS.map((p) => [p, pool.filter((x) => x.position === p)]));
  const next = editableMatchday(await db.select().from(S.matchdays), now);
  const fx = next ? await db.select().from(S.fixtures).where(eq(S.fixtures.matchday, next.number)) : [];
  const betRows = fx.length ? await db.select().from(S.bets).where(inArray(S.bets.fixtureId, fx.map((f) => f.id))) : [];
  // Bias towards players with photos and appearances so the demo looks alive.
  const score = (p: (typeof pool)[number]) => (p.photoUrl ? 2 : 0) + p.appearances / 10 + Math.random() * 1.5;
  for (const [i, name] of names.entries()) {
    const email = `demo${i + 1}@calcetto.local`;
    const [exists] = await db.select().from(S.users).where(eq(S.users.email, email));
    if (exists) continue;
    const id = randomUUID();
    const formation = ["4-3-3", "4-4-2", "3-5-2", "4-2-4", "5-3-2"][i];
    await db.insert(S.users).values({ id, email, username: name, formation });
    const shape = parseFormation(formation);
    const picks: { playerId: string; starter: boolean; pos: string }[] = [];
    for (const pos of POSITIONS) {
      const chosen = [...byPos[pos]].sort((a, b) => score(b) - score(a)).slice(0, SQUAD_SHAPE[pos]);
      chosen.forEach((p, k) => picks.push({ playerId: p.id, starter: k < shape[pos], pos }));
    }
    await db.insert(S.squadPlayers).values(picks.map((p) => ({ userId: id, playerId: p.playerId, starter: p.starter })));
    if (next) {
      const fwd = picks.find((p) => p.pos === "FWD" && p.starter)!;
      await db.insert(S.captains).values({ userId: id, matchday: next.number, playerId: fwd.playerId });
      const signs = ["1", "X", "2"];
      for (const f of fx) await db.insert(S.quinielaPicks).values({ userId: id, fixtureId: f.id, sign: signs[Math.floor(Math.random() * 3)] });
      for (const b of betRows) await db.insert(S.betPicks).values({ userId: id, betId: b.id, option: b.options[Math.floor(Math.random() * b.options.length)] });
    }
    await db.insert(S.chatMessages).values({ userId: id, text: ["¿Quién se viene a ver el partido?", "Este finde os paso a todos", "Ojo con las cartas que llevo 👀", "Vaya jornada me espera", "El capitán no me falla"][i] });
    log(`· demo manager ${name}`);
  }
}
