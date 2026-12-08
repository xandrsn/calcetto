import { beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

vi.mock("server-only", () => ({}));
process.env.PGLITE_DIR = "memory://";
delete process.env.DATABASE_URL;
delete process.env.RESEND_API_KEY;
// Keep the test outbox out of the real one.
vi.mock("../email", async (orig) => {
  const m = await orig<typeof import("../email")>();
  return { ...m, sendMail: vi.fn(async () => ({ ok: true, id: "test" })) };
});

const { getDb, schema: S } = await import("@/lib/db");
const { tick, tickDue } = await import("../tick");
const { recomputeWindows } = await import("../sync");

const H = 3_600_000;
const t0 = new Date("2027-02-06T15:00:00Z"); // first kickoff of the main block

describe("matchday lifecycle (lock → resolve → late fixture)", () => {
  beforeAll(async () => {
    const db = await getDb();
    await db.insert(S.teams).values([
      { id: "A", name: "Alfa", short: "ALF" }, { id: "B", name: "Beta", short: "BET" },
      { id: "C", name: "Gamma", short: "GAM" }, { id: "D", name: "Delta", short: "DEL" },
    ]);
    // 16 players per team to build two legal squads.
    const shape = ["GK", "GK", "DEF", "DEF", "DEF", "DEF", "DEF", "MID", "MID", "MID", "MID", "MID", "FWD", "FWD", "FWD", "FWD"];
    const players = ["A", "C"].flatMap((team) => shape.map((pos, i) => ({ id: `${team}${i}`, name: `${team}${i}`, shortName: `${team}${i}`, teamId: team, position: pos })));
    await db.insert(S.players).values(players);
    await db.insert(S.leagues).values({ id: "lg1", name: "Test", code: "TEST23" });
    await db.insert(S.users).values([
      { id: "u1", email: "a@x.io", username: "Ana", leagueId: "lg1" },
      { id: "u2", email: "b@x.io", username: "Ben", leagueId: "lg1" },
      // Same squad, other league: must not dilute Ana's ownership % or see her cards.
      { id: "u3", email: "c@x.io", username: "Cris", leagueId: "lg2" },
    ]);
    const starterIdx = new Set([0, 2, 3, 4, 5, 7, 8, 9, 12, 13, 14]);
    for (const [u, team] of [["u1", "A"], ["u2", "C"], ["u3", "A"]] as const) {
      await db.insert(S.squadPlayers).values(shape.map((_, i) => ({ userId: u, playerId: `${team}${i}`, starter: starterIdx.has(i) })));
    }
    // A–B is in the main block; C–D is postponed to three weeks later (split matchday).
    await db.insert(S.fixtures).values([
      { id: "f1", matchday: 20, homeId: "A", awayId: "B", kickoff: t0, status: "scheduled" },
      { id: "f2", matchday: 20, homeId: "C", awayId: "D", kickoff: new Date(t0.getTime() + 21 * 24 * H), status: "scheduled" },
    ]);
    await db.insert(S.bets).values({ fixtureId: "f1", kind: "btts", question: "¿Marcan los dos?", options: ["Sí", "No"], official: true });
    await recomputeWindows(db);
    await db.insert(S.captains).values([{ userId: "u1", matchday: 20, playerId: "A12" }, { userId: "u2", matchday: 20, playerId: "C12" }]);
    await db.insert(S.quinielaPicks).values([
      { userId: "u1", fixtureId: "f1", sign: "1" }, { userId: "u1", fixtureId: "f2", sign: "X" },
      { userId: "u2", fixtureId: "f1", sign: "2" },
    ]);
  });

  it("derives the window from the main block only", async () => {
    const db = await getDb();
    const [m] = await db.select().from(S.matchdays).where(eq(S.matchdays.number, 20));
    expect(m.lockAt?.getTime()).toBe(t0.getTime() - 2 * H);
    expect(m.cardsOpenAt?.getTime()).toBe(t0.getTime() - 6 * H);
  });

  it("stays idle until the matchday gets close", async () => {
    const db = await getDb();
    expect(await tickDue(db, new Date(t0.getTime() - 20 * H))).toBeNull();
    expect(await tickDue(db, new Date(t0.getTime() - 10 * H))).toMatch(/recordatorio/);
    expect(await tickDue(db, new Date(t0.getTime() - 5 * H))).toMatch(/cartas/);
  });

  it("deals packs, then locks and snapshots lineups", async () => {
    const db = await getDb();
    await tick(db, { now: new Date(t0.getTime() - 5 * H), skipSync: true });
    const cards = await db.select().from(S.cards);
    expect(cards.length).toBe(15);
    // Ben plays a red card on Ana's captain (blocked) — then the lock.
    const benCard = cards.find((c) => c.userId === "u2")!;
    await db.update(S.cards).set({ type: "red_card", status: "played", playedAt: new Date(t0.getTime() - 4 * H), targetUserId: "u1", targetPlayerId: "A12" }).where(eq(S.cards.id, benCard.id));
    await tick(db, { now: new Date(t0.getTime() - H), skipSync: true });
    const snaps = await db.select().from(S.lineupSnapshots);
    expect(snaps.length).toBe(3);
    expect(snaps.find((s) => s.userId === "u1")!.captain).toBe("A12");
    const [c] = await db.select().from(S.cards).where(eq(S.cards.id, benCard.id));
    expect(c.outcome).toBe("blocked:captain");
  });

  it("resolves the main block and leaves the postponed game pending", async () => {
    const db = await getDb();
    await db.update(S.fixtures).set({ status: "finished", homeScore: 2, awayScore: 1, statsIngestedAt: new Date() }).where(eq(S.fixtures.id, "f1"));
    await db.insert(S.playerStats).values([
      { fixtureId: "f1", playerId: "A12", matchday: 20, minutes: 90, goals: 2, points: 10, conceded: 1 },
      { fixtureId: "f1", playerId: "A0", matchday: 20, minutes: 90, points: 2, conceded: 1 },
    ]);
    await tick(db, { now: new Date(t0.getTime() + 3 * H), skipSync: true });
    const [m] = await db.select().from(S.matchdays).where(eq(S.matchdays.number, 20));
    expect(m.resolvedAt).not.toBeNull();
    expect(m.closedAt).toBeNull();
    const scores = await db.select().from(S.matchdayScores);
    const ana = scores.find((s) => s.userId === "u1")!;
    // A12: 10 × 1.0 × 3 (captain) = 30; A0: 2; quiniela f1 right = 5 (no pleno yet)
    expect(ana.squad).toBeCloseTo(32, 1);
    expect(ana.quiniela).toBe(5);
    // Cris (other league) owns the very same players: neither dilutes the other.
    const cris = scores.find((s) => s.userId === "u3")!;
    expect(cris.squad).toBeCloseTo(12, 1); // no captain, but still 100% ownership
    // BTTS: 2-1 → "Sí"; nobody picked → 0 but the bet is resolved
    const [bet] = await db.select().from(S.bets);
    expect(bet.answer).toBe("Sí");
  });

  it("goes quiet after the main block and wakes up for the late fixture", async () => {
    const db = await getDb();
    expect(await tickDue(db, new Date(t0.getTime() + 5 * 24 * H))).toBeNull();
    expect(await tickDue(db, new Date(t0.getTime() + 21 * 24 * H + 2 * H))).toMatch(/por puntuar/);
  });

  it("scores the late fixture against the frozen lineup and awards the pleno", async () => {
    const db = await getDb();
    // Ana changes her squad after the lock — must not affect matchday 20.
    await db.delete(S.squadPlayers).where(eq(S.squadPlayers.userId, "u2"));
    await db.update(S.fixtures).set({ status: "finished", homeScore: 0, awayScore: 0, statsIngestedAt: new Date() }).where(eq(S.fixtures.id, "f2"));
    await db.insert(S.playerStats).values({ fixtureId: "f2", playerId: "C12", matchday: 20, minutes: 90, points: 6, conceded: 0 });
    await tick(db, { now: new Date(t0.getTime() + 22 * 24 * H), skipSync: true });
    const scores = await db.select().from(S.matchdayScores);
    const ben = scores.find((s) => s.userId === "u2")!;
    expect(ben.squad).toBeCloseTo(18, 1);
    const ana = scores.find((s) => s.userId === "u1")!;
    expect(ana.quiniela).toBe(5 + 5 + 25); // both right → pleno
    const [m] = await db.select().from(S.matchdays).where(eq(S.matchdays.number, 20));
    expect(m.closedAt).not.toBeNull();
  });
});
