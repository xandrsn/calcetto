import { describe, expect, it } from "vitest";
import { scorePlayers, validateCards, resolveDay, quinielaPoints, betPayouts, type PlayedCard } from "../engine";
import { ownershipPct, deriveRating, leagueTable } from "../rules";
import { computeWindow, assignMatchdays, phaseOf, canPick, HOUR, DAY } from "../schedule";
import { drawPack, CARDS } from "../cards";

const t0 = new Date("2026-12-05T12:00:00Z");
const card = (id: number, userId: string, type: string, tu: string | null = null, tp: string | null = null, mins = 0): PlayedCard =>
  ({ id, userId, type, playedAt: new Date(t0.getTime() + mins * 60000), targetUserId: tu, targetPlayerId: tp });

const lineups = {
  ana: { players: ["g1", "d1", "m1", "f1"], captain: "f1" },
  ben: { players: ["g2", "d1", "m2", "f2"], captain: "m2" },
};
const positions = { g1: "GK", g2: "GK", d1: "DEF", m1: "MID", m2: "MID", f1: "FWD", f2: "FWD", x9: "MID" };
const stats = {
  g1: { rating: 7, goals: 0 }, g2: { rating: 6, goals: 0 }, d1: { rating: 6.5, goals: 0 },
  m1: { rating: 8, goals: 1 }, m2: { rating: 6, goals: 0 }, f1: { rating: 9, goals: 2 }, f2: { rating: 5, goals: 0 },
  x9: { rating: 7, goals: 0 },
};
const ctx = (cards: PlayedCard[] = []) => ({ users: ["ana", "ben"], lineups, positions, priorGoals: {}, retired: new Set<string>(), cards });

describe("ownership curve", () => {
  it("matches the Dart/Python curve", () => {
    expect(ownershipPct(1, 10)).toBe(1);
    expect(ownershipPct(2, 2)).toBeCloseTo(0.33 + 0.67 * (1 - Math.sqrt(0.5)), 6);
  });
});

describe("scorePlayers", () => {
  it("rating × 18 × ownership × captain", () => {
    const r = scorePlayers(ctx(), stats);
    const shared = ownershipPct(2, 2);
    // ana: g1 126 + d1 117*shared + m1 144 + f1 162*3
    expect(r.squad.ana).toBeCloseTo(126 + 117 * shared + 144 + 486, 1);
    expect(r.contributions.ben.m2).toBeCloseTo(108 * 3, 1);
  });

  it("red card zeroes a rival player, unless shielded", () => {
    const v = validateCards([card(1, "ben", "red_card", "ana", "m1")], lineups);
    expect(scorePlayers(ctx(v.valid), stats).contributions.ana.m1).toBe(0);
    const v2 = validateCards([card(1, "ana", "escudo", null, "m1"), card(2, "ben", "red_card", "ana", "m1", 1)], lineups);
    expect(v2.outcomes.get(2)).toBe("blocked:shield");
    expect(scorePlayers(ctx(v2.valid), stats).contributions.ana.m1).toBe(144);
  });

  it("captain is immune and attacks cap at 3 per victim", () => {
    const v = validateCards(
      [card(1, "ben", "red_card", "ana", "f1"), card(2, "ben", "multa", "ana"), card(3, "ben", "iva", "ana", null, 1), card(4, "ben", "recorte", "ana", null, 2), card(5, "ben", "embargo", "ana", null, 3)],
      lineups,
    );
    expect(v.outcomes.get(1)).toBe("blocked:captain");
    expect(v.outcomes.get(5)).toBe("blocked:limit");
  });

  it("hat-trick hero only pays if he scores; robo moves real points", () => {
    const v = validateCards([card(1, "ana", "hat_trick_hero", null, "m1"), card(2, "ben", "robo", "ana", "g1")], lineups);
    const r = scorePlayers(ctx(v.valid), stats);
    expect(r.contributions.ana.m1).toBe(144 * 3);
    expect(r.contributions.ana.g1).toBe(0);
    expect(r.cards.ben).toBe(126);
  });

  it("only scores players present in the given stats (late fixtures)", () => {
    const r = scorePlayers(ctx(), { f1: stats.f1 });
    expect(r.squad.ana).toBe(486);
    expect(r.squad.ben).toBe(0);
  });
});

describe("resolveDay", () => {
  it("applies hacienda on squad+cards, flat fines, chiringuito before quiniela", () => {
    const cards = [card(1, "ben", "hacienda", "ana"), card(2, "ben", "multa", "ana"), card(3, "ana", "el_chiringuito")];
    const r = resolveDay({ users: ["ana", "ben"], squad: { ana: 1000, ben: 200 }, cardPts: {}, bets: { ben: 100 }, quiniela: { ana: 300 }, cards });
    // ana cards: -200 (20%) -10 = -210 → pre = 790; ben pre = 300 → transfer 197.5
    expect(r.totals.ana.cards).toBe(-210);
    expect(r.totals.ana.ffp).toBe(-197.5);
    expect(r.totals.ben.ffp).toBe(197.5);
    expect(r.totals.ana.total).toBe(1000 - 210 - 197.5 + 300);
  });
});

describe("quiniela & bets", () => {
  it("pleno bonus only when every decided fixture is right", () => {
    expect(quinielaPoints({ a: "1", b: "X" }, { a: "1", b: "X" }, { pleno: true }).pts).toBe(700);
    expect(quinielaPoints({ a: "1", b: "2" }, { a: "1", b: "X" }, { pleno: true }).pts).toBe(100);
    expect(quinielaPoints({ a: "1", b: "X" }, { a: "1", b: "X" }, { pleno: false }).pts).toBe(200);
  });
  it("pot split among winners", () => {
    const picks = [...Array(10)].map((_, i) => ({ userId: `x${i}`, option: "X" })).concat([...Array(5)].map((_, i) => ({ userId: `y${i}`, option: "Y" })));
    expect(betPayouts(picks, "Y").y0).toBe(150);
    expect(betPayouts(picks, "Z")).toEqual({});
  });
});

describe("schedule", () => {
  const base = new Date("2026-12-12T13:00:00Z").getTime();
  const f = (id: string, offsetH: number | null, status = "scheduled") => ({
    id, matchday: 16, homeId: `h${id}`, awayId: `a${id}`, kickoff: offsetH == null ? null : new Date(base + offsetH * HOUR), status,
  });

  it("finds the main block and flags split / postponed fixtures as late", () => {
    const fx = [f("1", 0), f("2", 3), f("3", 24), f("4", 50), f("5", 24 * 25), f("6", null, "postponed"), f("7", -24 * 9)];
    const w = computeWindow(fx)!;
    expect(w.windowStart.getTime()).toBe(base);
    expect(w.lockAt.getTime()).toBe(base - 2 * HOUR);
    expect(w.cardsOpenAt.getTime()).toBe(base - 6 * HOUR);
    expect(w.main.sort()).toEqual(["1", "2", "3", "4"]);
    expect(w.early).toEqual(["7"]);
    expect(w.late.sort()).toEqual(["5", "6"]);
  });

  it("assigns a postponed game back to its original matchday slot", () => {
    const existing = [
      { homeId: "A", awayId: "B", matchday: 1 }, { homeId: "C", awayId: "D", matchday: 1 },
      { homeId: "A", awayId: "D", matchday: 3 }, { homeId: "B", awayId: "C", matchday: 3 },
    ];
    // A–C was postponed from md2 and replayed later; B–D played md2 on time.
    const m = assignMatchdays(existing, [
      { id: "bd", homeId: "B", awayId: "D", kickoff: new Date(base) },
      { id: "ac", homeId: "A", awayId: "C", kickoff: new Date(base + 30 * DAY) },
    ]);
    expect(m.get("bd")).toBe(2);
    expect(m.get("ac")).toBe(2);
  });

  it("phases and per-fixture pick locks", () => {
    const md = { number: 16, cardsOpenAt: new Date(base - 6 * HOUR), lockAt: new Date(base - 2 * HOUR), lockedAt: null, resolvedAt: null };
    expect(phaseOf(md, new Date(base - 7 * HOUR))).toBe("manage");
    expect(phaseOf(md, new Date(base - 3 * HOUR))).toBe("cards");
    expect(phaseOf(md, new Date(base))).toBe("live");
    // an early (brought-forward) fixture already kicked off → its pick is closed
    expect(canPick(md, new Date(base - 9 * DAY), new Date(base - 8 * DAY))).toBe(false);
    expect(canPick(md, new Date(base + HOUR), new Date(base - 8 * DAY))).toBe(true);
  });
});

describe("misc", () => {
  it("derived ratings are sane", () => {
    expect(deriveRating({ position: "FWD", minutes: 0, goals: 0, assists: 0, yellow: 0, red: 0, conceded: 0, teamGoals: 0 })).toBeNull();
    expect(deriveRating({ position: "FWD", minutes: 90, goals: 3, assists: 0, yellow: 0, red: 0, conceded: 0, teamGoals: 3 })).toBe(9.3);
    expect(deriveRating({ position: "GK", minutes: 90, goals: 0, assists: 0, yellow: 0, red: 0, conceded: 0, teamGoals: 1 })).toBe(7.3);
  });
  it("packs respect limits", () => {
    for (let i = 0; i < 200; i++) {
      const p = drawPack();
      expect(p.length).toBe(5);
      expect(p.filter((c) => CARDS[c].group === "extra_player").length).toBeLessThanOrEqual(1);
    }
  });
  it("league table uses head-to-head", () => {
    const t = leagueTable(["A", "B", "C"], [
      { home: "A", away: "B", hs: 1, as: 0, at: 1 },
      { home: "B", away: "C", hs: 5, as: 0, at: 2 },
      { home: "C", away: "A", hs: 1, as: 0, at: 3 },
      { home: "B", away: "A", hs: 0, as: 1, at: 4 },
      { home: "A", away: "C", hs: 0, as: 1, at: 5 },
    ]);
    expect(t.map((r) => r.team)).toEqual(["C", "A", "B"]);
  });
});
