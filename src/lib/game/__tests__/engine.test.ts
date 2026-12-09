import { describe, expect, it } from "vitest";
import { scorePlayers, validateCards, resolveDay, quinielaPoints, betPayouts, type PlayedCard } from "../engine";
import { ownershipPct, fantasyPoints, leagueTable } from "../rules";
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
  g1: { points: 7, goals: 0 }, g2: { points: 6, goals: 0 }, d1: { points: 6, goals: 0 },
  m1: { points: 8, goals: 1 }, m2: { points: 6, goals: 0 }, f1: { points: 9, goals: 2 }, f2: { points: -2, goals: 0 },
  x9: { points: 7, goals: 0 },
};
const ctx = (cards: PlayedCard[] = []) => ({ users: ["ana", "ben"], lineups, positions, priorGoals: {}, retired: new Set<string>(), cards });

describe("ownership curve", () => {
  it("matches the Dart/Python curve", () => {
    expect(ownershipPct(1, 10)).toBe(1);
    expect(ownershipPct(2, 2)).toBeCloseTo(0.33 + 0.67 * (1 - Math.sqrt(0.5)), 6);
  });
});

describe("scorePlayers", () => {
  it("points × ownership × captain", () => {
    const r = scorePlayers(ctx(), stats);
    const shared = ownershipPct(2, 2);
    expect(r.squad.ana).toBeCloseTo(7 + 6 * shared + 8 + 9 * 3, 1);
    expect(r.contributions.ben.m2).toBe(18);
  });

  it("attacks never cancel a minus", () => {
    const v = validateCards([card(1, "ana", "red_card", "ben", "f2")], lineups);
    expect(scorePlayers(ctx(v.valid), stats).contributions.ben.f2).toBe(-2);
  });

  it("red card zeroes a rival player, unless shielded", () => {
    const v = validateCards([card(1, "ben", "red_card", "ana", "m1")], lineups);
    expect(scorePlayers(ctx(v.valid), stats).contributions.ana.m1).toBe(0);
    const v2 = validateCards([card(1, "ana", "escudo", null, "m1"), card(2, "ben", "red_card", "ana", "m1", 1)], lineups);
    expect(v2.outcomes.get(2)).toBe("blocked:shield");
    expect(scorePlayers(ctx(v2.valid), stats).contributions.ana.m1).toBe(8);
  });

  it("captain is immune, and his blocked attack still uses up damage (45+10+15+20, then 30 won't fit)", () => {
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
    expect(r.contributions.ana.m1).toBe(24);
    expect(r.contributions.ana.g1).toBe(0);
    expect(r.cards.ben).toBe(7);
  });

  it("only scores players present in the given stats (late fixtures)", () => {
    const r = scorePlayers(ctx(), { f1: stats.f1 });
    expect(r.squad.ana).toBe(27);
    expect(r.squad.ben).toBe(0);
  });
});

describe("resolveDay", () => {
  it("applies hacienda on squad+cards, flat fines, chiringuito before quiniela", () => {
    const cards = [card(1, "ben", "hacienda", "ana"), card(2, "ben", "multa", "ana"), card(3, "ana", "el_chiringuito")];
    const r = resolveDay({ users: ["ana", "ben"], squad: { ana: 100, ben: 20 }, cardPts: {}, bets: { ben: 10 }, quiniela: { ana: 30 }, cards });
    // ana cards: -20 (20%) -2 = -22 → pre = 78; ben pre = 30 → transfer 19.5
    expect(r.totals.ana.cards).toBe(-22);
    expect(r.totals.ana.ffp).toBe(-19.5);
    expect(r.totals.ben.ffp).toBe(19.5);
    expect(r.totals.ana.total).toBe(100 - 22 - 19.5 + 30);
  });
});

describe("quiniela & bets", () => {
  it("pleno bonus only when every decided fixture is right", () => {
    expect(quinielaPoints({ a: "1", b: "X" }, { a: "1", b: "X" }, { pleno: true }).pts).toBe(35);
    expect(quinielaPoints({ a: "1", b: "2" }, { a: "1", b: "X" }, { pleno: true }).pts).toBe(5);
    expect(quinielaPoints({ a: "1", b: "X" }, { a: "1", b: "X" }, { pleno: false }).pts).toBe(10);
  });
  it("winners split the losers' stakes; unanimous or all-wrong pays nothing", () => {
    const picks = [...Array(10)].map((_, i) => ({ userId: `x${i}`, option: "X" })).concat([...Array(5)].map((_, i) => ({ userId: `y${i}`, option: "Y" })));
    const out = betPayouts(picks, "Y");
    expect(out.y0).toBe(6);
    expect(out.x0).toBe(-3);
    expect(Object.values(out).reduce((a, b) => a + b, 0)).toBe(0);
    expect(betPayouts(picks, "Z")).toEqual({});
    expect(betPayouts([{ userId: "solo", option: "Sí" }], "Sí")).toEqual({});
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
  it("fantasy points follow the LaLiga Fantasy table", () => {
    const z = { goals: 0, assists: 0, yellow: 0, red: 0, conceded: 0 };
    expect(fantasyPoints({ ...z, position: "FWD", minutes: 0 })).toBeNull();
    // 60+ min 2, hat-trick 3×4, clean sheet (FWD) 1
    expect(fantasyPoints({ ...z, position: "FWD", minutes: 90, goals: 3 })).toBe(15);
    // keeper: 2 + clean sheet 4 + 5 saves → 2 + penalty saved 5
    expect(fantasyPoints({ ...z, position: "GK", minutes: 90, saves: 5, pensSaved: 1 })).toBe(13);
    // defender: 2, 3 conceded → −2, yellow −1
    expect(fantasyPoints({ ...z, position: "DEF", minutes: 90, conceded: 3, yellow: 1 })).toBe(-1);
    // sub: 1, assist 3, no clean sheet under 60', double yellow −3
    expect(fantasyPoints({ ...z, position: "MID", minutes: 30, assists: 1, yellow: 2, red: 1 })).toBe(1);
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

describe("second batch of cards", () => {
  const box = {
    ...stats,
    g1: { points: 7, goals: 0, minutes: 90, conceded: 0 },
    d1: { points: 6, goals: 0, minutes: 90, conceded: 2 },
    m1: { points: 8, goals: 1, assists: 1, minutes: 90 },
    f1: { points: 9, goals: 2, minutes: 90 },
  };
  const solo = (cards: PlayedCard[]) => scorePlayers({ ...ctx(cards), users: ["ana"], lineups: { ana: lineups.ana } }, box);
  it("portería a cero pays only without goals against", () => {
    expect(solo([card(1, "ana", "porteria_cero", null, "g1")]).contributions.ana.g1).toBe(14);
    expect(solo([card(1, "ana", "porteria_cero", null, "d1")]).contributions.ana.d1).toBe(6);
  });
  it("pase de la muerte ×3 on an assist, doblete ×5 on two goals", () => {
    expect(solo([card(1, "ana", "pase_de_la_muerte", null, "m1")]).contributions.ana.m1).toBe(24);
    expect(solo([card(1, "ana", "doblete", null, "f1")]).contributions.ana.f1).toBe(9 * 5 * 3);
    expect(solo([card(1, "ana", "doblete", null, "m1")]).contributions.ana.m1).toBe(8);
  });
  it("gol de oro adds a flat bonus, afición lifts everyone 20%", () => {
    expect(solo([card(1, "ana", "gol_de_oro", null, "m1")]).cards.ana).toBe(6);
    expect(solo([card(1, "ana", "aficion")]).contributions.ana.g1).toBeCloseTo(8.4, 2);
  });
  it("fuera de juego leaves a rival player at 60% and counts as an attack", () => {
    const v = validateCards([card(1, "ben", "fuera_de_juego", "ana", "m1")], lineups);
    expect(scorePlayers(ctx(v.valid), box).contributions.ana.m1).toBeCloseTo(4.8, 2);
    expect(CARDS.pelotazo.flatPoints).toBe(5);
  });
});

describe("utility cards", () => {
  it("recurso al TAD cancels the first attack received, not the captain-blocked one", () => {
    const v = validateCards([card(1, "ana", "recurso"), card(2, "ben", "red_card", "ana", "f1", 1), card(3, "ben", "multa", "ana", null, 2), card(4, "ben", "iva", "ana", null, 3)], lineups);
    expect(v.outcomes.get(2)).toBe("blocked:captain");
    expect(v.outcomes.get(3)).toBe("blocked:appeal");
    expect(v.outcomes.get(4)).toBe("applied");
  });
  it("el chiringuito ignores bets", () => {
    const r = resolveDay({ users: ["ana", "ben"], squad: { ana: 50, ben: 40 }, cardPts: {}, bets: { ana: -30, ben: 0 }, quiniela: {}, cards: [card(1, "ana", "el_chiringuito")] });
    expect(r.totals.ana.ffp).toBe(-12.5);
    expect(r.totals.ben.ffp).toBe(12.5);
  });
});
