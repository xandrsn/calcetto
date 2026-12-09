/**
 * Card stress tests: thousands of simulated packs and matchdays with real-looking
 * box scores, checking that stacking is sane, nothing breaks, and the order in
 * which cards are played (or stored) never changes a result.
 */
import { describe, expect, it } from "vitest";
import { ATTACK_TYPES, CARDS, CARD_LIST, drawPack } from "../cards";
import { DAMAGE_CAP, damageOf } from "../damage";
import { canonical, freePlayers, resolveDay, scorePlayers, validateCards, type Lineup, type PlayedCard, type StatLine } from "../engine";
import { fantasyPoints, round2 } from "../rules";

// ── seeded randomness ───────────────────────────────────────────────────────
function rngFrom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T,>(r: () => number, xs: T[]) => xs[Math.floor(r() * xs.length)];
function shuffle<T>(r: () => number, xs: T[]) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── a league, a matchday ────────────────────────────────────────────────────
const SHAPE = { GK: 2, DEF: 5, MID: 5, FWD: 4 } as const;
type World = {
  users: string[];
  lineups: Record<string, Lineup>;
  positions: Record<string, string>;
  stats: Record<string, StatLine>;
  priorGoals: Record<string, number>;
  retired: Set<string>;
};

function world(r: () => number, nUsers: number): World {
  // A small pool so squads overlap (ownership % matters) like in a real league.
  const pool: Record<string, string[]> = { GK: [], DEF: [], MID: [], FWD: [] };
  const positions: Record<string, string> = {};
  for (const pos of Object.keys(pool)) for (let i = 0; i < 14; i++) { const id = `${pos}${i}`; pool[pos].push(id); positions[id] = pos; }
  const users = Array.from({ length: nUsers }, (_, i) => `u${i}`);
  const lineups: Record<string, Lineup> = {};
  for (const u of users) {
    const players = (Object.keys(SHAPE) as (keyof typeof SHAPE)[]).flatMap((pos) => shuffle(r, pool[pos]).slice(0, SHAPE[pos]));
    lineups[u] = { players, captain: r() < 0.9 ? pick(r, players.filter((p) => !p.startsWith("GK"))) : null };
  }
  const stats: Record<string, StatLine> = {};
  for (const id of Object.keys(positions)) {
    if (r() < 0.12) continue; // didn't play / team not in these fixtures
    const pos = positions[id];
    const minutes = r() < 0.75 ? 90 : 1 + Math.floor(r() * 59);
    const gRate = pos === "FWD" ? 0.5 : pos === "MID" ? 0.25 : pos === "DEF" ? 0.08 : 0;
    const goals = r() < gRate ? (r() < 0.2 ? 2 : 1) + (r() < 0.05 ? 1 : 0) : 0;
    const assists = r() < 0.18 ? 1 : 0;
    const conceded = Math.floor(r() * r() * 4);
    const yellow = r() < 0.15 ? (r() < 0.08 ? 2 : 1) : 0;
    const red = r() < 0.02 ? 1 : 0;
    const points = fantasyPoints({ position: pos, minutes, goals, assists, yellow, red, conceded, saves: pos === "GK" ? Math.floor(r() * 7) : 0, shots: Math.floor(r() * 4), ownGoals: r() < 0.02 ? 1 : 0 });
    stats[id] = { points, goals, assists, conceded, minutes };
  }
  const priorGoals: Record<string, number> = {};
  for (const id of Object.keys(positions)) if (r() < 0.5) priorGoals[id] = Math.floor(r() * 6);
  return { users, lineups, positions, stats, priorGoals, retired: new Set() };
}

/** Everyone opens a pack and plays some of it, aiming like a person would (sometimes badly). */
function plays(r: () => number, w: World): PlayedCard[] {
  const out: PlayedCard[] = [];
  const taken: Record<string, number> = {};
  let id = 1;
  for (const u of w.users) {
    for (const type of drawPack(r)) {
      if (r() < 0.25) continue; // kept in hand
      const def = CARDS[type];
      const rivals = w.users.filter((x) => x !== u);
      let targetUserId: string | null = null, targetPlayerId: string | null = null;
      if (def.target === "own") targetPlayerId = pick(r, w.lineups[u].players);
      if ((def.target === "rival" || def.target === "rivalPlayer") && rivals.length) targetUserId = pick(r, rivals);
      if (def.target === "rivalPlayer" && targetUserId) targetPlayerId = r() < 0.15 ? w.lineups[targetUserId].captain ?? pick(r, w.lineups[targetUserId].players) : pick(r, w.lineups[targetUserId].players);
      if ((def.target === "rival" || def.target === "rivalPlayer") && !targetUserId) continue;
      // Like the server: an attack that doesn't fit the victim's damage budget can't be thrown (stays in hand).
      if (damageOf(type) && targetUserId) {
        if ((taken[targetUserId] ?? 0) + damageOf(type) > DAMAGE_CAP) continue;
        taken[targetUserId] = (taken[targetUserId] ?? 0) + damageOf(type);
      }
      out.push({ id: id++, userId: u, type, playedAt: new Date(1_700_000_000_000 + Math.floor(r() * 86_400_000)), targetUserId, targetPlayerId });
    }
  }
  return out;
}

function run(w: World, cards: PlayedCard[]) {
  const v = validateCards(cards, w.lineups);
  const ps = scorePlayers({ users: w.users, lineups: w.lineups, positions: w.positions, priorGoals: w.priorGoals, retired: w.retired, cards: v.valid }, w.stats, { pitchInvaderPool: freePlayers(w.stats, w.lineups) });
  const day = resolveDay({ users: w.users, squad: ps.squad, cardPts: ps.cards, bets: {}, quiniela: {}, cards: v.valid });
  // Outcomes keyed by what the card is, not its id, so a reshuffled copy compares equal.
  const sig = (c: PlayedCard) => `${c.type}|${c.userId}|${c.targetUserId}|${c.targetPlayerId}`;
  const outcomes = cards.map((c) => `${sig(c)}=${v.outcomes.get(c.id)}`).sort();
  return { v, ps, day, outcomes };
}

/** Same cards, new ids, new play times, new array order. */
function reshuffle(r: () => number, cards: PlayedCard[]) {
  const ids = shuffle(r, cards.map((c) => c.id + 1000));
  return shuffle(r, cards).map((c, i) => ({ ...c, id: ids[i], playedAt: new Date(1_600_000_000_000 + Math.floor(r() * 9e9)) }));
}

const preFfp = (day: ReturnType<typeof resolveDay>, u: string) => round2(day.totals[u].squad + day.totals[u].cards);

describe("cards under simulation", () => {
  it("play order, ids and timestamps never change anything (2,000 matchdays)", () => {
    const r = rngFrom(1);
    for (let n = 0; n < 2000; n++) {
      const w = world(r, 2 + Math.floor(r() * 7));
      const cards = plays(r, w);
      const a = run(w, cards);
      for (let k = 0; k < 3; k++) {
        const b = run(w, reshuffle(r, cards));
        expect(b.day.totals).toEqual(a.day.totals);
        expect(b.outcomes).toEqual(a.outcomes);
        expect(b.ps.contributions).toEqual(a.ps.contributions);
      }
    }
  });

  it("numbers add up and stay finite; El Chiringuito only moves points around", () => {
    const r = rngFrom(2);
    for (let n = 0; n < 2000; n++) {
      const w = world(r, 2 + Math.floor(r() * 7));
      const { day } = run(w, plays(r, w));
      let ffp = 0;
      for (const u of w.users) {
        const t = day.totals[u];
        for (const v of Object.values(t)) expect(Number.isFinite(v)).toBe(true);
        expect(t.total).toBeCloseTo(t.squad + t.cards + t.bets + t.quiniela + t.ffp, 1);
        ffp += t.ffp;
      }
      expect(ffp).toBeCloseTo(0, 1);
    }
  });

  it("captains are untouchable, the damage budget holds (blocked attacks included), shields hold", () => {
    const r = rngFrom(3);
    for (let n = 0; n < 2000; n++) {
      const w = world(r, 3 + Math.floor(r() * 6));
      const cards = plays(r, w);
      const { v } = run(w, cards);
      const per = new Map<string, number>();
      for (const c of v.valid) {
        if (!ATTACK_TYPES.has(c.type) || !c.targetUserId) continue;
        per.set(c.targetUserId, (per.get(c.targetUserId) ?? 0) + 1);
        if (c.targetPlayerId) expect(c.targetPlayerId).not.toBe(w.lineups[c.targetUserId].captain);
        if (c.targetPlayerId) expect(v.shields.get(c.targetUserId)?.has(c.targetPlayerId) ?? false).toBe(false);
      }
      const dmg: Record<string, number> = {};
      for (const c of cards) {
        const o = v.outcomes.get(c.id);
        expect(o).not.toBe("blocked:limit"); // the server never lets one in that doesn't fit
        if (c.targetUserId && damageOf(c.type)) dmg[c.targetUserId] = (dmg[c.targetUserId] ?? 0) + damageOf(c.type);
      }
      for (const d of Object.values(dmg)) expect(d).toBeLessThanOrEqual(DAMAGE_CAP);
    }
  });

  it("an attack never helps its victim and a boost never hurts its owner", () => {
    const r = rngFrom(4);
    for (let n = 0; n < 600; n++) {
      const w = world(r, 3 + Math.floor(r() * 4));
      const cards = plays(r, w);
      const base = run(w, cards);
      for (const c of cards) {
        if (base.v.outcomes.get(c.id) !== "applied") continue;
        const without = run(w, cards.filter((x) => x.id !== c.id));
        const def = CARDS[c.type];
        // A Recurso moves to another attack when one is taken out; judge the clean cases.
        if (ATTACK_TYPES.has(c.type) && c.targetUserId && !cards.some((x) => x.type === "recurso" && x.userId === c.targetUserId)) {
          expect(preFfp(base.day, c.targetUserId)).toBeLessThanOrEqual(preFfp(without.day, c.targetUserId) + 0.011);
        }
        if (def.category === "boost" || def.category === "defense") {
          expect(preFfp(base.day, c.userId)).toBeGreaterThanOrEqual(preFfp(without.day, c.userId) - 0.011);
        }
        if (def.category === "utility" && c.type !== "recurso") {
          expect(base.day.totals).toEqual(without.day.totals);
        }
      }
    }
  });

  it("is deterministic, Espontáneo included", () => {
    const r = rngFrom(5);
    for (let n = 0; n < 300; n++) {
      const w = world(r, 4);
      const cards = plays(r, w);
      expect(run(w, cards).day.totals).toEqual(run(w, cards).day.totals);
    }
  });

  it("a matchday split in two blocks scores the same as in one", () => {
    const r = rngFrom(6);
    for (let n = 0; n < 500; n++) {
      const w = world(r, 2 + Math.floor(r() * 6));
      const cards = validateCards(plays(r, w), w.lineups).valid.filter((c) => c.type !== "pitch_invader");
      const ids = Object.keys(w.stats);
      const cut = new Set(ids.filter(() => r() < 0.5));
      const part = (keep: (id: string) => boolean) => Object.fromEntries(ids.filter(keep).map((id) => [id, w.stats[id]]));
      const ctx = { users: w.users, lineups: w.lineups, positions: w.positions, priorGoals: w.priorGoals, retired: w.retired, cards };
      const all = scorePlayers(ctx, w.stats);
      const a = scorePlayers(ctx, part((id) => cut.has(id)));
      const b = scorePlayers(ctx, part((id) => !cut.has(id)));
      for (const u of w.users) {
        expect(round2(a.squad[u] + b.squad[u])).toBeCloseTo(all.squad[u], 1);
        expect(round2((a.cards[u] ?? 0) + (b.cards[u] ?? 0))).toBeCloseTo(all.cards[u] ?? 0, 1);
      }
    }
  });

  it("a whole season: retirements stick, Estreno only on a first goal, no blow-ups", () => {
    const r = rngFrom(7);
    for (let season = 0; season < 20; season++) {
      const w = world(r, 6);
      const goals: Record<string, number> = {};
      for (let md = 1; md <= 38; md++) {
        const fresh = world(r, 6);
        w.stats = fresh.stats;
        w.priorGoals = { ...goals };
        const cards = plays(r, w);
        const { v, ps, day } = run(w, cards);
        for (const pid of w.retired) for (const u of w.users) if (pid in w.stats && w.lineups[u].players.includes(pid)) expect(ps.contributions[u][pid]).toBe(0);
        for (const u of w.users) expect(Math.abs(day.totals[u].total)).toBeLessThan(2000);
        for (const c of v.valid) if (c.type === "retirada" && c.targetPlayerId) w.retired.add(c.targetPlayerId);
        for (const [id, s] of Object.entries(w.stats)) goals[id] = (goals[id] ?? 0) + s.goals;
      }
    }
  });
});

// ── every card, on its own, in a hand-made matchday ─────────────────────────
describe("each card does what it says", () => {
  const w: World = {
    users: ["ana", "ben", "cris"],
    lineups: {
      ana: { players: ["gk", "df", "md", "fw", "fw2"], captain: "md" },
      ben: { players: ["gk2", "df2", "md2", "fw3"], captain: "md2" },
      cris: { players: ["gk3", "df3"], captain: null },
    },
    positions: { gk: "GK", df: "DEF", md: "MID", fw: "FWD", fw2: "FWD", gk2: "GK", df2: "DEF", md2: "MID", fw3: "FWD", gk3: "GK", df3: "DEF", free: "MID" },
    stats: {
      gk: { points: 6, goals: 0, minutes: 90, conceded: 0 }, df: { points: 5, goals: 0, minutes: 90, conceded: 0 },
      md: { points: 8, goals: 1, assists: 1, minutes: 90 }, fw: { points: 12, goals: 2, assists: 1, minutes: 90 }, fw2: { points: -2, goals: 0, minutes: 30 },
      gk2: { points: 4, goals: 0, minutes: 90, conceded: 1 }, df2: { points: 3, goals: 0, minutes: 90, conceded: 1 }, md2: { points: 7, goals: 1, minutes: 90 }, fw3: { points: 9, goals: 1, minutes: 90 },
      gk3: { points: 2, goals: 0, minutes: 90, conceded: 3 }, df3: { points: 1, goals: 0, minutes: 90, conceded: 3 }, free: { points: 10, goals: 1, minutes: 90 },
    },
    priorGoals: { fw: 0, md: 4 },
    retired: new Set(),
  };
  const play = (type: string): PlayedCard => {
    const t = CARDS[type].target;
    return { id: 1, userId: "ana", type, playedAt: new Date(0), targetUserId: t === "rival" || t === "rivalPlayer" ? "ben" : null, targetPlayerId: t === "own" ? "fw" : t === "rivalPlayer" ? "fw3" : null };
  };
  const base = run(w, []).day.totals;
  const NO_POINTS = new Set(["sub_extra", "jeque", "mercado_invierno", "recurso", "escudo"]);
  for (const def of CARD_LIST) {
    it(`${def.name}`, () => {
      const t = run(w, [play(def.id)]).day.totals;
      const moved = w.users.some((u) => t[u].total !== base[u].total);
      if (NO_POINTS.has(def.id)) {
        // Utility, protection and permanent effects don't score on the day they're played.
        expect(!moved).toBe(true);
      } else {
        expect(moved).toBe(true);
        if (def.category === "attack" && def.id !== "el_chiringuito" && def.id !== "pitch_invader") expect(t.ben.total).toBeLessThan(base.ben.total);
        if (def.category !== "attack" && def.category !== "utility") expect(t.ana.total).toBeGreaterThan(base.ana.total);
      }
    });
  }

  it("stacking: copies multiply, attacks multiply, boosts skip a minus, captain still triples", () => {
    const own = (id: number, type: string, pid: string): PlayedCard => ({ id, userId: "ana", type, playedAt: new Date(0), targetUserId: null, targetPlayerId: pid });
    const hit = (id: number, type: string, pid: string): PlayedCard => ({ id, userId: "ben", type, playedAt: new Date(0), targetUserId: "ana", targetPlayerId: pid });
    const c = (cards: PlayedCard[]) => run(w, cards).ps.contributions.ana;
    expect(c([own(1, "francotirador", "fw"), own(2, "francotirador", "fw")]).fw).toBe(48); // 12 ×2 ×2
    expect(c([own(1, "francotirador", "fw"), own(2, "mano_de_dios", "fw"), own(3, "doblete", "fw")]).fw).toBe(360); // ×2 ×3 ×5
    expect(c([own(1, "mano_de_dios", "fw2")]).fw2).toBe(-2); // a minus stays a minus
    expect(c([own(1, "mano_de_dios", "md")]).md).toBe(72); // 8 ×3 card ×3 captain
    expect(c([hit(1, "yellow_card", "fw"), hit(2, "piscinazo", "fw")]).fw).toBe(3); // 12 × .5 × .5
    expect(c([hit(1, "red_card", "fw2")]).fw2).toBe(-2); // attacks never cancel a minus
    expect(c([hit(1, "yellow_card", "fw"), own(2, "francotirador", "fw")]).fw).toBe(12); // 6 left × 2
  });

  it("robo only takes points worth taking; Hacienda leaves a negative day alone", () => {
    const robo = (pid: string): PlayedCard => ({ id: 1, userId: "ben", type: "robo", playedAt: new Date(0), targetUserId: "ana", targetPlayerId: pid });
    const r1 = run(w, [robo("fw2")]);
    expect(r1.ps.contributions.ana.fw2).toBe(-2);
    expect(r1.ps.cards.ben ?? 0).toBe(0);
    const r2 = run(w, [robo("fw")]);
    expect(r2.ps.contributions.ana.fw).toBe(0);
    expect(r2.ps.cards.ben).toBe(12);
    const neg = resolveDay({ users: ["a", "b"], squad: { a: -10, b: 5 }, cardPts: {}, bets: {}, quiniela: {}, cards: [{ id: 1, userId: "b", type: "hacienda", playedAt: new Date(0), targetUserId: "a", targetPlayerId: null }] });
    expect(neg.totals.a.total).toBe(-10);
  });

  it("over-budget attacks (a race between two players) are cut in canonical order, never by time", () => {
    const hit = (id: number, u: string, type: string, mins: number): PlayedCard => ({ id, userId: u, type, playedAt: new Date(mins * 60_000), targetUserId: "ana", targetPlayerId: null });
    // 50 + 40 + 30 = 120 > 100: whatever the timing, the same one is left out.
    for (const order of [[1, 2, 3], [3, 2, 1], [2, 3, 1]]) {
      const v = validateCards([hit(order[0], "ben", "hacienda", 1), hit(order[1], "cris", "la_grada_pita", 2), hit(order[2], "ben", "embargo", 3)], w.lineups);
      expect([...v.outcomes.values()].filter((o) => o === "blocked:limit")).toHaveLength(1);
      expect(v.valid.map((c) => c.type).sort()).toEqual(["hacienda", "la_grada_pita"]);
    }
  });

  it("the canonical order is a total order on what a card is", () => {
    const a: PlayedCard = { id: 9, userId: "x", type: "multa", playedAt: new Date(5), targetUserId: "y", targetPlayerId: null };
    const b: PlayedCard = { ...a, id: 1, playedAt: new Date(1) };
    expect(canonical(a, b)).toBe(0);
    expect(canonical(a, { ...a, type: "iva" })).toBeLessThan(0);
  });
});

describe("damage stays on the server", () => {
  it("no page or component imports the damage table or the engine", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    const client = [...walk("src/app"), ...walk("src/components"), ...walk("src/lib/client")].filter((f) => /\.tsx?$/.test(f) && !f.includes(`${"api"}`));
    for (const f of client) expect(readFileSync(f, "utf8")).not.toMatch(/lib\/game\/(damage|engine)/);
  });
  it("every attack has a damage value between 1 and 100, and nothing else does", () => {
    for (const d of CARD_LIST) {
      if (ATTACK_TYPES.has(d.id)) expect(damageOf(d.id)).toBeGreaterThanOrEqual(1);
      else expect(damageOf(d.id)).toBe(0);
      expect(damageOf(d.id)).toBeLessThanOrEqual(DAMAGE_CAP);
    }
  });
});
