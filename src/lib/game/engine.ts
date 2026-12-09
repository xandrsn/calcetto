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
import { ATTACK_TYPES, CARDS, MAX_ATTACKS_PER_VICTIM } from "./cards";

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

/** Validate plays in time order: captain immunity, 3 attacks per victim. */
export function validateCards(cards: PlayedCard[], lineups: Record<string, Lineup>) {
  const sorted = [...cards].sort((a, b) => a.playedAt.getTime() - b.playedAt.getTime() || a.id - b.id);
  const outcomes = new Map<number, CardOutcome>();
  const counts = new Map<string, number>();
  const valid: PlayedCard[] = [];
  // Recurso al TAD: each one cancels the first attack its owner receives.
  const appeals = new Map<string, number>();
  for (const c of sorted) if (c.type === "recurso") appeals.set(c.userId, (appeals.get(c.userId) ?? 0) + 1);
  for (const c of sorted) {
    if (ATTACK_TYPES.has(c.type) && c.targetUserId) {
      const cap = lineups[c.targetUserId]?.captain;
      if (c.targetPlayerId && cap && c.targetPlayerId === cap) {
        outcomes.set(c.id, "blocked:captain");
        continue;
      }
      const left = appeals.get(c.targetUserId) ?? 0;
      if (left > 0) {
        appeals.set(c.targetUserId, left - 1);
        outcomes.set(c.id, "blocked:appeal");
        continue;
      }
      const n = counts.get(c.targetUserId) ?? 0;
      if (n >= MAX_ATTACKS_PER_VICTIM) {
        outcomes.set(c.id, "blocked:limit");
        continue;
      }
      counts.set(c.targetUserId, n + 1);
    }
    outcomes.set(c.id, "applied");
    valid.push(c);
  }
  // Shields: escudo / cerrojazo protect the owner's targeted player.
  const shields = new Map<string, Set<string>>();
  for (const c of valid) {
    if ((c.type === "escudo" || c.type === "cerrojazo") && c.targetPlayerId) {
      if (!shields.has(c.userId)) shields.set(c.userId, new Set());
      shields.get(c.userId)!.add(c.targetPlayerId);
    }
  }
  const shielded = (victim: string | null, pid: string | null) =>
    !!victim && !!pid && (shields.get(victim)?.has(pid) ?? false);
  for (const c of valid) {
    if (["red_card", "mordisco", "yellow_card", "piscinazo", "el_var", "fuera_de_juego", "robo"].includes(c.type) && shielded(c.targetUserId, c.targetPlayerId)) {
      outcomes.set(c.id, "blocked:shield");
    }
  }
  return { valid: valid.filter((c) => outcomes.get(c.id) === "applied"), outcomes, shields };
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

/**
 * Team points for the given stat lines (one fixture or many):
 *   fantasy points × ownership% × cardMult (× 3 captain).
 * Plus the player-level card bonuses that depend on those players: ROBO,
 * FIESTERO, ESTRENO (and ESPONTÁNEO, only when `pitchInvaderPool` is given).
 */
export function scorePlayers(
  ctx: Ctx,
  stats: Record<string, StatLine>,
  opts: { pitchInvaderPool?: string[]; rng?: () => number } = {},
): PlayerScore {
  const { users, lineups, positions, cards } = ctx;
  const own = ownershipCounts(lineups);
  const total = users.length;
  const raw = (pid: string) => {
    if (ctx.retired.has(pid)) return 0;
    const r = stats[pid]?.points;
    return r == null ? 0 : r;
  };
  const goals = (pid: string) => stats[pid]?.goals ?? 0;

  const by = (type: string) => cards.filter((c) => c.type === type);
  const setFor = (types: string[]) => {
    const m = new Map<string, Set<string>>();
    for (const c of cards.filter((c) => types.includes(c.type))) {
      if (!c.targetUserId || !c.targetPlayerId) continue;
      if (!m.has(c.targetUserId)) m.set(c.targetUserId, new Set());
      m.get(c.targetUserId)!.add(c.targetPlayerId);
    }
    return m;
  };
  const zero = setFor(["red_card", "mordisco"]);
  const half = setFor(["yellow_card", "piscinazo"]);
  const var75 = setFor(["el_var"]);
  const offside = setFor(["fuera_de_juego"]);

  // First valid ROBO per (victim, player) wins.
  const robo = new Map<string, Map<string, string>>();
  for (const c of by("robo")) {
    if (!c.targetUserId || !c.targetPlayerId) continue;
    if (!robo.has(c.targetUserId)) robo.set(c.targetUserId, new Map());
    const m = robo.get(c.targetUserId)!;
    if (!m.has(c.targetPlayerId)) m.set(c.targetPlayerId, c.userId);
  }

  const ownTargets = (type: string) => {
    const m = new Map<string, Set<string>>();
    for (const c of by(type)) {
      if (!c.targetPlayerId) continue;
      if (!m.has(c.userId)) m.set(c.userId, new Set());
      m.get(c.userId)!.add(c.targetPlayerId);
    }
    return m;
  };
  const hatTrick = ownTargets("hat_trick_hero");
  const siuuu = ownTargets("siuuu");
  const estreno = ownTargets("estreno");
  const doubled = ownTargets("francotirador");
  const prima = ownTargets("prima");
  const alcoyano = ownTargets("alcoyano");
  const mano = ownTargets("mano_de_dios");
  const cleanSheet = ownTargets("porteria_cero");
  const killerPass = ownTargets("pase_de_la_muerte");
  const brace = ownTargets("doblete");
  const goldenGoal = ownTargets("gol_de_oro");
  const line = (pid: string) => stats[pid] ?? { points: null, goals: 0 };
  const has = (type: string) => new Set(by(type).map((c) => c.userId));
  const catenaccio = has("catenaccio"), tiki = has("tiki_taka"), glove = has("golden_glove"),
    muralla = has("muralla"), zumosol = has("primo_zumosol"), cerrojazo = has("cerrojazo"),
    tridente = has("tridente"), chilena = has("chilena");
  const globalMult = new Map<string, number>();
  for (const c of cards) {
    if (c.type === "motivacion") globalMult.set(c.userId, (globalMult.get(c.userId) ?? 1) * 1.3);
    if (c.type === "vitamina") globalMult.set(c.userId, (globalMult.get(c.userId) ?? 1) * 1.15);
    if (c.type === "aficion") globalMult.set(c.userId, (globalMult.get(c.userId) ?? 1) * 1.2);
  }

  const out: PlayerScore = { squad: {}, cards: {}, contributions: {}, notes: {} };
  const addCard = (u: string, v: number) => (out.cards[u] = round2((out.cards[u] ?? 0) + v));
  const note = (u: string, s: string) => (out.notes[u] ??= []).push(s);

  for (const u of users) {
    const lineup = lineups[u];
    out.squad[u] = 0;
    out.contributions[u] = {};
    if (!lineup) continue;
    const robbed = robo.get(u) ?? new Map<string, string>();
    for (const pid of new Set(lineup.players)) {
      if (!(pid in stats)) continue; // not in these fixtures
      if (robbed.has(pid)) {
        out.contributions[u][pid] = 0;
        continue;
      }
      let real = raw(pid);
      // Attacks take points away; they never cancel a minus.
      if (real <= 0) {
        /* keep the negative as is */
      } else if (zero.get(u)?.has(pid)) real = 0;
      else if (half.get(u)?.has(pid)) real = round2(real * 0.5);
      else if (offside.get(u)?.has(pid)) real = round2(real * 0.6);
      else if (var75.get(u)?.has(pid)) real = round2(real * 0.75);

      const pop = ownershipPct(own[pid] ?? 1, total);
      const pos = positions[pid] ?? "MID";
      let mult = globalMult.get(u) ?? 1;
      if (pos === "DEF" || pos === "GK") {
        if (catenaccio.has(u)) mult *= 2;
        if (cerrojazo.has(u)) mult *= 2;
        if (muralla.has(u)) mult *= 1.5;
        if (zumosol.has(u)) mult *= 1.75;
      }
      if (pos === "MID" && tiki.has(u)) mult *= 2;
      if (pos === "GK" && glove.has(u)) mult *= 3;
      if (pos === "FWD") {
        if (tridente.has(u)) mult *= 2;
        if (chilena.has(u)) mult *= 1.5;
      }
      if (doubled.get(u)?.has(pid)) mult *= 2;
      if (prima.get(u)?.has(pid)) mult *= 1.5;
      if (alcoyano.get(u)?.has(pid)) mult *= 1.3;
      if (mano.get(u)?.has(pid)) mult *= 3;
      if (hatTrick.get(u)?.has(pid) && goals(pid) > 0) mult *= 3;
      if (siuuu.get(u)?.has(pid) && goals(pid) > 0) mult *= 4;
      if (cleanSheet.get(u)?.has(pid) && (line(pid).minutes ?? 0) >= 60 && (line(pid).conceded ?? 0) === 0) mult *= 2;
      if (killerPass.get(u)?.has(pid) && (line(pid).assists ?? 0) > 0) mult *= 3;
      if (brace.get(u)?.has(pid) && goals(pid) >= 2) mult *= 5;
      if (goldenGoal.get(u)?.has(pid) && goals(pid) > 0) {
        addCard(u, GOLDEN_GOAL_BONUS);
        note(u, `Gol de oro: +${GOLDEN_GOAL_BONUS}`);
      }
      if (estreno.get(u)?.has(pid) && (ctx.priorGoals[pid] ?? 0) === 0 && goals(pid) > 0) {
        addCard(u, ESTRENO_BONUS);
        note(u, `Estreno: +${ESTRENO_BONUS}`);
      }
      let contrib = round2(real * pop * mult);
      if (pid === lineup.captain) contrib = round2(contrib * CAPTAIN_MULT);
      out.contributions[u][pid] = contrib;
      out.squad[u] = round2(out.squad[u] + contrib);
    }
  }

  // ROBO: the thief gains the real points (no ownership scaling).
  for (const [victim, m] of robo) {
    for (const [pid, thief] of m) {
      if (!(pid in stats) || !lineups[victim]?.players.includes(pid)) continue;
      addCard(thief, raw(pid));
      note(thief, `Robo: +${raw(pid)}`);
    }
  }
  // FIESTERO: +50% of a rival player's real points.
  for (const c of by("fiestero")) {
    if (!c.targetPlayerId || !(c.targetPlayerId in stats)) continue;
    const bonus = round2(raw(c.targetPlayerId) * 0.5);
    addCard(c.userId, bonus);
    note(c.userId, `Fiestero: +${bonus}`);
  }
  // ESPONTÁNEO: a random free player who played.
  if (opts.pitchInvaderPool) {
    const pool = opts.pitchInvaderPool;
    const rng = opts.rng ?? Math.random;
    for (const c of by("pitch_invader")) {
      if (!pool.length) break;
      const pid = pool[Math.floor(rng() * pool.length)];
      addCard(c.userId, raw(pid));
      note(c.userId, `Espontáneo (${pid}): +${raw(pid)}`);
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
    if (f.pct[u] != null) {
      const subtotal = (input.squad[u] ?? 0) + c;
      c = round2(c - round2(subtotal * (1 - f.pct[u])));
    }
    if (f.flat[u]) c = round2(c - f.flat[u]);
    card[u] = c;
  }
  const ffp: Record<string, number> = {};
  if (f.chiringuito && input.users.length >= 2) {
    const pre = Object.fromEntries(
      // Cards only ever touch team points: the split ignores quiniela and bets.
      input.users.map((u) => [u, round2((input.squad[u] ?? 0) + card[u])]),
    );
    const sorted = [...input.users].sort((a, b) => pre[b] - pre[a]);
    const n = sorted.length;
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const top = sorted[i], bot = sorted[n - 1 - i];
      if (top === bot) break;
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
  let m = 1;
  for (const c of cards.filter((c) => c.userId === userId)) {
    switch (c.type) {
      case "tiki_taka": if (position === "MID") m *= 2; break;
      case "catenaccio": case "cerrojazo": if (position === "DEF" || position === "GK") m *= 2; break;
      case "golden_glove": if (position === "GK") m *= 3; break;
      case "tridente": if (position === "FWD") m *= 2; break;
      case "chilena": if (position === "FWD") m *= 1.5; break;
      case "muralla": if (position === "DEF" || position === "GK") m *= 1.5; break;
      case "primo_zumosol": if (position === "DEF" || position === "GK") m *= 1.75; break;
      case "motivacion": m *= 1.3; break;
      case "vitamina": m *= 1.15; break;
      case "aficion": m *= 1.2; break;
      case "francotirador": if (c.targetPlayerId === pid) m *= 2; break;
      case "prima": if (c.targetPlayerId === pid) m *= 1.5; break;
      case "alcoyano": if (c.targetPlayerId === pid) m *= 1.3; break;
      case "mano_de_dios": if (c.targetPlayerId === pid) m *= 3; break;
    }
  }
  if (pid === captain) m *= CAPTAIN_MULT;
  return m;
}
