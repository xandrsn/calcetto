/**
 * The scoring engine — a pure TypeScript port of `scripts/daily_resolution.py`
 * (the original authoritative resolver), split so a matchday can be scored in
 * pieces when its fixtures are spread out:
 *
 *   scorePlayers()   per-player team points + player-level card effects for a
 *                    set of fixtures (used for the main block and for every
 *                    late fixture).
 *   dayEffects()     whole-day card effects (Hacienda %, flat fines, El
 *                    Chiringuito) — applied once, at the main resolution.
 *   quiniela / bets  separate helpers.
 */
import { ATTACK_TYPES, CARDS } from "./cards";
import { DAMAGE_CAP, damageOf } from "./damage";

const GOLDEN_GOAL_BONUS = 6;
import {
  CAPTAIN_MULT,
  ESTRENO_BONUS,
  QUINIELA_CORRECT,
  QUINIELA_PLENO,
  BET_STAKE,
  ownershipPct,
  round2,
  type Sign,
} from "./rules";

export type Lineup = { players: string[]; captain: string | null };
export type PlayedCard = {
  id: number;
  userId: string;
  type: string;
  playedAt: Date;
  targetUserId: string | null;
  targetPlayerId: string | null;
};
/** One player's line for the day. assists/conceded/minutes feed the conditional cards; missing = 0. */
export type StatLine = { points: number | null; goals: number; assists?: number; conceded?: number; minutes?: number };

export type CardOutcome = "applied" | "blocked:captain" | "blocked:limit" | "blocked:shield" | "blocked:retired" | "blocked:appeal";

/** Attacks aimed at a single player, and what each leaves of his points (they multiply). */
const PLAYER_HIT: Record<string, number> = { red_card: 0, mordisco: 0, retirada: 0, yellow_card: 0.5, piscinazo: 0.5, fuera_de_juego: 0.6, el_var: 0.75 };
const CATALOG_ORDER = new Map(Object.keys(CARDS).map((id, i) => [id, i]));

/**
 * Play order must never change a result, so cards are ranked by what they are,
 * not by when they were played: catalog number, then who played it, then the
 * target. Two cards that tie on all of that are identical and interchangeable.
 * This ranking decides which attacks fall over the damage budget, which one
 * a Recurso al TAD cancels and which of two Robos on the same player counts.
 */
export function canonical(a: PlayedCard, b: PlayedCard) {
  return (
    (CATALOG_ORDER.get(a.type) ?? 999) - (CATALOG_ORDER.get(b.type) ?? 999) ||
    a.userId.localeCompare(b.userId) ||
    (a.targetUserId ?? "").localeCompare(b.targetUserId ?? "") ||
    (a.targetPlayerId ?? "").localeCompare(b.targetPlayerId ?? "")
  );
}

/** Validate plays: damage budget, captain immunity, shields, Recurso al TAD. Order-independent. */
export function validateCards(cards: PlayedCard[], lineups: Record<string, Lineup>) {
  const sorted = [...cards].sort(canonical);
  const outcomes = new Map<number, CardOutcome>();
  // Shields first (they're never blocked): escudo / cerrojazo cover one of the owner's
  // players against anything aimed at him. A stopped attack still uses up its damage.
  const shields = new Map<string, Set<string>>();
  for (const c of sorted) {
    if ((c.type === "escudo" || c.type === "cerrojazo") && c.targetPlayerId) {
      if (!shields.has(c.userId)) shields.set(c.userId, new Set());
      shields.get(c.userId)!.add(c.targetPlayerId);
    }
  }
  // Recurso al TAD: each one cancels one attack its owner receives (the first in canonical order).
  const appeals = new Map<string, number>();
  for (const c of sorted) if (c.type === "recurso") appeals.set(c.userId, (appeals.get(c.userId) ?? 0) + 1);
  // Damage budget per victim. Everything aimed at them counts, blocked or not; the
  // server refuses plays that would go over, so "blocked:limit" only catches races.
  const used = new Map<string, number>();
  const valid: PlayedCard[] = [];
  for (const c of sorted) {
    if (ATTACK_TYPES.has(c.type) && c.targetUserId) {
      const victim = c.targetUserId;
      const d = damageOf(c.type);
      if ((used.get(victim) ?? 0) + d > DAMAGE_CAP) {
        outcomes.set(c.id, "blocked:limit");
        continue;
      }
      used.set(victim, (used.get(victim) ?? 0) + d);
      if (c.targetPlayerId && c.targetPlayerId === lineups[victim]?.captain) {
        outcomes.set(c.id, "blocked:captain");
        continue;
      }
      if (c.targetPlayerId && shields.get(victim)?.has(c.targetPlayerId)) {
        outcomes.set(c.id, "blocked:shield");
        continue;
      }
      const left = appeals.get(victim) ?? 0;
      if (left > 0) {
        appeals.set(victim, left - 1);
        outcomes.set(c.id, "blocked:appeal");
        continue;
      }
    }
    outcomes.set(c.id, "applied");
    valid.push(c);
  }
  return { valid, outcomes, shields };
}

type Ctx = {
  users: string[];
  lineups: Record<string, Lineup>;
  positions: Record<string, string>;
  /** Season goals before this matchday (for ESTRENO). */
  priorGoals: Record<string, number>;
  retired: Set<string>;
  cards: PlayedCard[]; // already validated
};

export type PlayerScore = {
  squad: Record<string, number>;
  cards: Record<string, number>;
  contributions: Record<string, Record<string, number>>;
  notes: Record<string, string[]>;
};

/** Ownership counted over frozen lineups (squad + bench), as the resolver did. */
export function ownershipCounts(lineups: Record<string, Lineup>) {
  const counts: Record<string, number> = {};
  for (const l of Object.values(lineups)) for (const p of new Set(l.players)) counts[p] = (counts[p] ?? 0) + 1;
  return counts;
}

/** Small stable string hash: the same inputs always pick the same Espontáneo. */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

type Stat = StatLine;
/** Boost cards that multiply one of your players, with their condition. */
const OWN_MULT: Record<string, { m: number; when?: (s: Stat) => boolean }> = {
  francotirador: { m: 2 },
  prima: { m: 1.5 },
  alcoyano: { m: 1.3 },
  mano_de_dios: { m: 3 },
  hat_trick_hero: { m: 3, when: (s) => s.goals > 0 },
  siuuu: { m: 4, when: (s) => s.goals > 0 },
  porteria_cero: { m: 2, when: (s) => (s.minutes ?? 0) >= 60 && (s.conceded ?? 0) === 0 },
  pase_de_la_muerte: { m: 3, when: (s) => (s.assists ?? 0) > 0 },
  doblete: { m: 5, when: (s) => s.goals >= 2 },
};
/** Cards that multiply a whole line (or the whole team) of yours. */
const LINE_MULT: Record<string, { m: number; pos?: string[] }> = {
  catenaccio: { m: 2, pos: ["DEF", "GK"] },
  cerrojazo: { m: 2, pos: ["DEF", "GK"] },
  muralla: { m: 1.5, pos: ["DEF", "GK"] },
  primo_zumosol: { m: 1.75, pos: ["DEF", "GK"] },
  golden_glove: { m: 3, pos: ["GK"] },
  tiki_taka: { m: 2, pos: ["MID"] },
  tridente: { m: 2, pos: ["FWD"] },
  chilena: { m: 1.5, pos: ["FWD"] },
  motivacion: { m: 1.3 },
  vitamina: { m: 1.15 },
  aficion: { m: 1.2 },
};

/** Card multiplier for one of your players. Every copy counts; multiplication doesn't care about order. */
function boostFor(cards: PlayedCard[], userId: string, pid: string, pos: string, s: Stat) {
  let m = 1;
  for (const c of cards) {
    if (c.userId !== userId) continue;
    const line = LINE_MULT[c.type];
    if (line && (!line.pos || line.pos.includes(pos))) m *= line.m;
    const own = OWN_MULT[c.type];
    if (own && c.targetPlayerId === pid && (!own.when || own.when(s))) m *= own.m;
  }
  return m;
}

/**
 * Team points for the given stat lines (one fixture or many):
 *   fantasy points × ownership% × cardMult (× 3 captain).
 * Plus the player-level card bonuses that depend on those players: ROBO,
 * FIESTERO, ESTRENO, GOL DE ORO (and ESPONTÁNEO, only when `pitchInvaderPool` is given).
 *
 * Rules that keep stacking sane:
 *  - attacks on the same player multiply (two yellows = 25%), never below 0, never touch a minus;
 *  - boosts multiply, every copy counts, and never make a minus bigger;
 *  - the captain's ×3 applies to the final figure, as in LaLiga Fantasy (minus included).
 */
export function scorePlayers(ctx: Ctx, stats: Record<string, StatLine>, opts: { pitchInvaderPool?: string[] } = {}): PlayerScore {
  const { users, lineups, positions, cards } = ctx;
  const own = ownershipCounts(lineups);
  const total = users.length;
  const raw = (pid: string) => {
    if (ctx.retired.has(pid)) return 0;
    const r = stats[pid]?.points;
    return r == null ? 0 : r;
  };
  const line = (pid: string): Stat => stats[pid] ?? { points: null, goals: 0 };
  const sorted = [...cards].sort(canonical);

  // What attacks leave of each (victim, player): product of every hit.
  const hit = new Map<string, number>();
  for (const c of sorted) {
    const f = PLAYER_HIT[c.type];
    if (f == null || !c.targetUserId || !c.targetPlayerId) continue;
    const k = `${c.targetUserId}|${c.targetPlayerId}`;
    hit.set(k, (hit.get(k) ?? 1) * f);
  }
  // ROBO: the first (canonical) thief of each (victim, player) gets him; only worth it if he scored.
  const robo = new Map<string, string>();
  for (const c of sorted) {
    if (c.type !== "robo" || !c.targetUserId || !c.targetPlayerId) continue;
    const k = `${c.targetUserId}|${c.targetPlayerId}`;
    if (!robo.has(k)) robo.set(k, c.userId);
  }

  const out: PlayerScore = { squad: {}, cards: {}, contributions: {}, notes: {} };
  const addCard = (u: string, v: number) => (out.cards[u] = round2((out.cards[u] ?? 0) + v));
  const note = (u: string, s: string) => (out.notes[u] ??= []).push(s);

  for (const u of users) {
    const lineup = lineups[u];
    out.squad[u] = 0;
    out.contributions[u] = {};
    if (!lineup) continue;
    for (const pid of new Set(lineup.players)) {
      if (!(pid in stats)) continue; // not in these fixtures
      const k = `${u}|${pid}`;
      let real = raw(pid);
      if (robo.has(k) && real > 0) {
        out.contributions[u][pid] = 0;
        continue;
      }
      // Attacks take points away; they never cancel a minus.
      if (real > 0 && hit.has(k)) real = round2(real * hit.get(k)!);

      const pop = ownershipPct(own[pid] ?? 1, total);
      const pos = positions[pid] ?? "MID";
      // Boosts never make a minus worse.
      const mult = real > 0 ? boostFor(sorted, u, pid, pos, line(pid)) : 1;
      let contrib = round2(real * pop * mult);
      if (pid === lineup.captain) contrib = round2(contrib * CAPTAIN_MULT);
      out.contributions[u][pid] = contrib;
      out.squad[u] = round2(out.squad[u] + contrib);
    }
  }

  // Flat bonuses tied to one of your players (only if he's still yours to score).
  for (const c of sorted) {
    if (!c.targetPlayerId || !(c.targetPlayerId in stats)) continue;
    const pid = c.targetPlayerId;
    if (robo.has(`${c.userId}|${pid}`) && raw(pid) > 0) continue;
    if (!lineups[c.userId]?.players.includes(pid)) continue;
    if (c.type === "estreno" && (ctx.priorGoals[pid] ?? 0) === 0 && line(pid).goals > 0) {
      addCard(c.userId, ESTRENO_BONUS);
      note(c.userId, `Estreno: +${ESTRENO_BONUS}`);
    }
    if (c.type === "gol_de_oro" && line(pid).goals > 0) {
      addCard(c.userId, GOLDEN_GOAL_BONUS);
      note(c.userId, `Gol de oro: +${GOLDEN_GOAL_BONUS}`);
    }
  }

  // ROBO: the thief gains the real points (no ownership scaling).
  for (const [k, thief] of robo) {
    const [victim, pid] = k.split("|");
    if (!(pid in stats) || !lineups[victim]?.players.includes(pid) || raw(pid) <= 0) continue;
    addCard(thief, raw(pid));
    note(thief, `Robo: +${raw(pid)}`);
  }
  // FIESTERO: +50% of a rival player's real points (nothing if he went negative).
  for (const c of sorted) {
    if (c.type !== "fiestero" || !c.targetPlayerId || !(c.targetPlayerId in stats)) continue;
    const bonus = round2(Math.max(0, raw(c.targetPlayerId)) * 0.5);
    if (!bonus) continue;
    addCard(c.userId, bonus);
    note(c.userId, `Fiestero: +${bonus}`);
  }
  // ESPONTÁNEO: a free player who played, picked by a hash so re-running gives the same one.
  if (opts.pitchInvaderPool?.length) {
    const pool = opts.pitchInvaderPool;
    const seen = new Map<string, number>();
    for (const c of sorted) {
      if (c.type !== "pitch_invader") continue;
      const k = seen.get(c.userId) ?? 0;
      seen.set(c.userId, k + 1);
      const pid = pool[hash(`${c.userId}:${k}:${pool.join(",")}`) % pool.length];
      const v = Math.max(0, raw(pid));
      addCard(c.userId, v);
      note(c.userId, `Espontáneo (${pid}): +${v}`);
    }
  }
  return out;
}

/** Players who played in these stats but are in nobody's lineup (ESPONTÁNEO pool). */
export function freePlayers(stats: Record<string, StatLine>, lineups: Record<string, Lineup>) {
  const owned = new Set(Object.values(lineups).flatMap((l) => l.players));
  return Object.keys(stats)
    .filter((p) => stats[p].points != null && !owned.has(p))
    .sort();
}

/** Hacienda / Grada factors and flat fines per victim. */
export function dayFactors(cards: PlayedCard[]) {
  const pct: Record<string, number> = {};
  const flat: Record<string, number> = {};
  const flatSelf: Record<string, number> = {};
  for (const c of cards) {
    const d = CARDS[c.type];
    if (!d) continue;
    if (c.type === "hacienda" && c.targetUserId) pct[c.targetUserId] = (pct[c.targetUserId] ?? 1) * 0.8;
    else if (c.type === "la_grada_pita" && c.targetUserId) pct[c.targetUserId] = (pct[c.targetUserId] ?? 1) * 0.85;
    else if (d.flatPoints && d.category === "attack" && c.targetUserId)
      flat[c.targetUserId] = (flat[c.targetUserId] ?? 0) + d.flatPoints;
    else if (d.flatPoints && d.category === "boost") flatSelf[c.userId] = (flatSelf[c.userId] ?? 0) + d.flatPoints;
  }
  return { pct, flat, flatSelf, chiringuito: cards.some((c) => c.type === "el_chiringuito") };
}

/**
 * Main-resolution totals, following the resolver's order:
 * flat self bonus → Hacienda/Grada % on (squad + cards) → flat fines →
 * + bets → El Chiringuito pairwise 25 % → + Quiniela.
 */
export function resolveDay(input: {
  users: string[];
  squad: Record<string, number>;
  cardPts: Record<string, number>;
  bets: Record<string, number>;
  quiniela: Record<string, number>;
  cards: PlayedCard[];
}) {
  const f = dayFactors(input.cards);
  const card: Record<string, number> = {};
  for (const u of input.users) {
    let c = round2((input.cardPts[u] ?? 0) + (f.flatSelf[u] ?? 0));
    // Hacienda / La grada pita take a share of what you made; a negative day has nothing to take.
    const subtotal = (input.squad[u] ?? 0) + c;
    if (f.pct[u] != null && subtotal > 0) c = round2(c - round2(subtotal * (1 - f.pct[u])));
    if (f.flat[u]) c = round2(c - f.flat[u]);
    card[u] = c;
  }
  const ffp: Record<string, number> = {};
  if (f.chiringuito && input.users.length >= 2) {
    const pre = Object.fromEntries(
      // Cards only ever touch team points: the split ignores quiniela and bets.
      input.users.map((u) => [u, round2((input.squad[u] ?? 0) + card[u])]),
    );
    // Ties broken by id so the pairing never depends on list order.
    const sorted = [...input.users].sort((a, b) => pre[b] - pre[a] || a.localeCompare(b));
    const n = sorted.length;
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const top = sorted[i], bot = sorted[n - 1 - i];
      if (top === bot) break;
      if (pre[top] <= pre[bot] || pre[top] <= 0) break; // nothing to hand down
      const t = round2(pre[top] * 0.25);
      ffp[top] = round2((ffp[top] ?? 0) - t);
      ffp[bot] = round2((ffp[bot] ?? 0) + t);
    }
  }
  const totals: Record<string, { squad: number; cards: number; bets: number; quiniela: number; ffp: number; total: number }> = {};
  for (const u of input.users) {
    const sq = input.squad[u] ?? 0, b = input.bets[u] ?? 0, q = input.quiniela[u] ?? 0, x = ffp[u] ?? 0;
    totals[u] = { squad: sq, cards: card[u], bets: b, quiniela: q, ffp: x, total: round2(sq + card[u] + b + q + x) };
  }
  return { totals, pctFactor: f.pct };
}

/** Quiniela: QUINIELA_CORRECT per correct sign, +QUINIELA_PLENO if every decided fixture is right. */
export function quinielaPoints(picks: Record<string, Sign | string>, actual: Record<string, Sign>, { pleno }: { pleno: boolean }) {
  let pts = 0, correct = 0;
  const ids = Object.keys(actual);
  for (const id of ids) if (picks[id] === actual[id]) { pts += QUINIELA_CORRECT; correct++; }
  if (pleno && ids.length > 0 && correct === ids.length) pts += QUINIELA_PLENO;
  return { pts, correct, of: ids.length };
}

/**
 * Prop bet, zero-sum within a league: everyone who picks stakes BET_STAKE and
 * the winners split the losers' stakes. Nobody right, or everybody right:
 * nothing changes hands. So an obvious question pays nothing, and a question
 * only its author answers can't be farmed.
 */
export function betPayouts(picks: { userId: string; option: string }[], answer: string) {
  const winners = picks.filter((p) => p.option === answer);
  const losers = picks.length - winners.length;
  const out: Record<string, number> = {};
  if (!winners.length || !losers) return out;
  const each = round2((losers * BET_STAKE) / winners.length);
  for (const p of picks) out[p.userId] = p.option === answer ? each : -BET_STAKE;
  return out;
}

/** Live % shown on the pitch: ownership × card multipliers × captain. */
export function liveMultiplier(pid: string, position: string, userId: string, cards: PlayedCard[], captain: string | null) {
  // Same tables as the resolver; conditional boosts (if he scores…) aren't known yet, so they're left out.
  let m = 1;
  for (const c of cards) {
    if (c.userId !== userId) continue;
    const line = LINE_MULT[c.type];
    if (line && (!line.pos || line.pos.includes(position))) m *= line.m;
    const own = OWN_MULT[c.type];
    if (own && !own.when && c.targetPlayerId === pid) m *= own.m;
  }
  if (pid === captain) m *= CAPTAIN_MULT;
  return m;
}
