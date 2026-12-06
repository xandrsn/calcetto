import type { BetKind } from "@/lib/db/schema";

/**
 * Official questions: five a matchday, on its five biggest games, each from a
 * template that answers itself from the final score and box score.
 * Community questions (kind "custom") are yes/no, built from a QSpec so
 * they too answer themselves from the box score.
 */
export const BET_TEMPLATES: { kind: Exclude<BetKind, "custom" | "winner">; question: string; options: string[] }[] = [
  { kind: "total_goals", question: "¿Cuántos goles habrá?", options: ["0", "1", "2-3", "4+"] },
  { kind: "btts", question: "¿Marcan los dos equipos?", options: ["Sí", "No"] },
  { kind: "cards_total", question: "¿Habrá más de 4 tarjetas?", options: ["Sí", "No"] },
  { kind: "home_goals", question: "¿Cuántos goles marca el local?", options: ["0", "1", "2", "3+"] },
  { kind: "red_card", question: "¿Habrá tarjeta roja?", options: ["Sí", "No"] },
  { kind: "margin", question: "¿Por cuánto se decide?", options: ["Empate", "1 gol", "2 goles", "3+"] },
  { kind: "away_scores", question: "¿Marca el visitante?", options: ["Sí", "No"] },
];

export const OFFICIAL_PER_MATCHDAY = 5;
export const CUSTOM_PER_USER = 1;
export const CUSTOM_PER_LEAGUE = 12;
/** Community questions close this long before the matchday locks. */
export const CUSTOM_LEAD_MS = 48 * 3_600_000;

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A different template for each of the matchday's games, varied week to week. */
export function templatesFor(fixtureIds: string[], matchday: number) {
  const start = hash(`md${matchday}`) % BET_TEMPLATES.length;
  return fixtureIds.map((_, i) => BET_TEMPLATES[(start + i * 3) % BET_TEMPLATES.length]);
}

/**
 * The matchday's biggest games: by the sum of both teams' league points,
 * ties broken by the better-placed team.
 */
export function topFixtures<F extends { id: string; homeId: string; awayId: string }>(
  fixtures: F[],
  table: { team: string; pts: number }[],
  n = OFFICIAL_PER_MATCHDAY,
) {
  const pts = new Map(table.map((r) => [r.team, r.pts]));
  const pos = new Map(table.map((r, i) => [r.team, i]));
  const score = (f: F) => (pts.get(f.homeId) ?? 0) + (pts.get(f.awayId) ?? 0);
  const best = (f: F) => Math.min(pos.get(f.homeId) ?? 99, pos.get(f.awayId) ?? 99);
  return [...fixtures].sort((a, b) => score(b) - score(a) || best(a) - best(b) || a.id.localeCompare(b.id)).slice(0, n);
}

export function autoAnswer(
  kind: BetKind,
  r: { homeScore: number; awayScore: number; yellows: number; reds: number },
  options: string[] = [],
): string | null {
  const total = r.homeScore + r.awayScore;
  const diff = Math.abs(r.homeScore - r.awayScore);
  switch (kind) {
    case "total_goals":
      // Older bets used three bands.
      if (options.includes("0-1")) return total <= 1 ? "0-1" : total <= 3 ? "2-3" : "4+";
      return total === 0 ? "0" : total === 1 ? "1" : total <= 3 ? "2-3" : "4+";
    case "home_goals":
      return r.homeScore >= 3 ? "3+" : String(r.homeScore);
    case "margin":
      return diff === 0 ? "Empate" : diff === 1 ? "1 gol" : diff === 2 ? "2 goles" : "3+";
    case "btts":
      return r.homeScore > 0 && r.awayScore > 0 ? "Sí" : "No";
    case "red_card":
      return r.reds > 0 ? "Sí" : "No";
    case "yellows":
      return r.yellows > 4 ? "Sí" : "No";
    case "cards_total":
      return r.yellows + r.reds > 4 ? "Sí" : "No";
    case "away_scores":
      return r.awayScore > 0 ? "Sí" : "No";
    case "winner":
      return r.homeScore > r.awayScore ? "Local" : r.awayScore > r.homeScore ? "Visitante" : "Empate";
    default:
      return null;
  }
}

// ── Community questions ─────────────────────────────────────────────────────

/** What a community question asks, in a form the box score can answer. */
export type QSpec =
  | { t: "p_goal" | "p_goal2" | "p_assist" | "p_ga" | "p_yellow" | "p_red" | "p_60" | "p_shots3" | "p_saves3"; player: string }
  | { t: "m_goals_over" | "m_cards_over"; n: number }
  | { t: "m_btts" | "m_draw" | "m_red" | "m_own_goal" | "m_pen_missed" }
  | { t: "t_win" | "t_score" | "t_clean"; team: string }
  | { t: "t_goals"; team: string; n: number };

type QDef = { label: string; about: "player" | "match" | "team"; text: (x: { p?: string; team?: string; n?: number }) => string; n?: { min: number; max: number; def: number }; gkOnly?: boolean };

/** The menu the question builder offers, in order. */
export const QUESTIONS: Record<QSpec["t"], QDef> = {
  p_goal: { about: "player", label: "Marca", text: ({ p }) => `¿Marcará ${p}?` },
  p_goal2: { about: "player", label: "Marca dos o más", text: ({ p }) => `¿Marcará ${p} dos o más goles?` },
  p_assist: { about: "player", label: "Da una asistencia", text: ({ p }) => `¿Dará ${p} una asistencia?` },
  p_ga: { about: "player", label: "Marca o asiste", text: ({ p }) => `¿Marcará o asistirá ${p}?` },
  p_yellow: { about: "player", label: "Ve una amarilla", text: ({ p }) => `¿Verá ${p} una amarilla?` },
  p_red: { about: "player", label: "Ve una roja", text: ({ p }) => `¿Verá ${p} una roja?` },
  p_60: { about: "player", label: "Juega 60 minutos o más", text: ({ p }) => `¿Jugará ${p} 60 minutos o más?` },
  p_shots3: { about: "player", label: "Tira 3 veces o más", text: ({ p }) => `¿Tirará ${p} 3 veces o más?` },
  p_saves3: { about: "player", label: "Hace 3 paradas o más", text: ({ p }) => `¿Hará ${p} 3 paradas o más?`, gkOnly: true },
  t_win: { about: "team", label: "Gana", text: ({ team }) => `¿Ganará el ${team}?` },
  t_score: { about: "team", label: "Marca", text: ({ team }) => `¿Marcará el ${team}?` },
  t_clean: { about: "team", label: "Deja la portería a cero", text: ({ team }) => `¿Dejará el ${team} la portería a cero?` },
  t_goals: { about: "team", label: "Marca X o más", text: ({ team, n }) => `¿Marcará el ${team} ${n} o más goles?`, n: { min: 2, max: 5, def: 2 } },
  m_goals_over: { about: "match", label: "Más de X goles", text: ({ n }) => `¿Habrá más de ${n} ${n === 1 ? "gol" : "goles"}?`, n: { min: 0, max: 6, def: 2 } },
  m_cards_over: { about: "match", label: "Más de X tarjetas", text: ({ n }) => `¿Habrá más de ${n} tarjetas?`, n: { min: 1, max: 10, def: 5 } },
  m_btts: { about: "match", label: "Marcan los dos", text: () => "¿Marcarán los dos equipos?" },
  m_draw: { about: "match", label: "Acaba en empate", text: () => "¿Acabará en empate?" },
  m_red: { about: "match", label: "Hay alguna roja", text: () => "¿Habrá alguna roja?" },
  m_own_goal: { about: "match", label: "Hay gol en propia", text: () => "¿Habrá algún gol en propia?" },
  m_pen_missed: { about: "match", label: "Se falla un penalti", text: () => "¿Fallará alguien un penalti?" },
};

export function questionText(spec: QSpec, names: { player?: string; team?: string }) {
  const n = "n" in spec ? spec.n : undefined;
  return QUESTIONS[spec.t].text({ p: names.player, team: names.team, n });
}

/** Same question twice on one game: same type, same subject, same number. */
export function specKey(s: QSpec) {
  return [s.t, "player" in s ? s.player : "", "team" in s ? s.team : "", "n" in s ? s.n : ""].join("|");
}

/** Check a spec from the client; returns the clean spec or an error code. */
export function validateSpec(raw: unknown, ctx: { homeId: string; awayId: string; player?: { teamId: string; position: string; active: boolean } }): QSpec | string {
  const s = raw as Record<string, unknown> | null;
  const t = s?.t as QSpec["t"];
  const def = t && QUESTIONS[t];
  if (!def) return "custom_bad";
  if (def.about === "player") {
    const p = ctx.player;
    if (typeof s!.player !== "string" || !p || !p.active || (p.teamId !== ctx.homeId && p.teamId !== ctx.awayId)) return "custom_player";
    if (def.gkOnly && p.position !== "GK") return "custom_player";
    return { t, player: s!.player } as QSpec;
  }
  let n: number | undefined;
  if (def.n) {
    n = Number(s!.n);
    if (!Number.isInteger(n) || n < def.n.min || n > def.n.max) return "custom_bad";
  }
  if (def.about === "team") {
    if (s!.team !== ctx.homeId && s!.team !== ctx.awayId) return "custom_bad";
    return (n != null ? { t, team: s!.team, n } : { t, team: s!.team }) as QSpec;
  }
  return (n != null ? { t, n } : { t }) as QSpec;
}

export type BoxRow = { playerId: string; minutes: number; goals: number; assists: number; yellow: number; red: number; shots: number; saves: number; ownGoals: number; pensMissed: number };

/** Answer a community question from the final score and box score. A player who didn't play: "No". */
export function answerSpec(spec: QSpec, f: { homeId: string; awayId: string; homeScore: number; awayScore: number }, rows: BoxRow[]): "Sí" | "No" {
  const yes = (b: boolean) => (b ? "Sí" : "No");
  const sum = (k: keyof BoxRow) => rows.reduce((a, r) => a + (r[k] as number), 0);
  const goalsOf = (team: string) => (team === f.homeId ? f.homeScore : f.awayScore);
  const against = (team: string) => (team === f.homeId ? f.awayScore : f.homeScore);
  if ("player" in spec) {
    const r = rows.find((x) => x.playerId === spec.player);
    if (!r || r.minutes <= 0) return "No";
    switch (spec.t) {
      case "p_goal": return yes(r.goals >= 1);
      case "p_goal2": return yes(r.goals >= 2);
      case "p_assist": return yes(r.assists >= 1);
      case "p_ga": return yes(r.goals + r.assists >= 1);
      case "p_yellow": return yes(r.yellow >= 1);
      case "p_red": return yes(r.red >= 1);
      case "p_60": return yes(r.minutes >= 60);
      case "p_shots3": return yes(r.shots >= 3);
      case "p_saves3": return yes(r.saves >= 3);
    }
  }
  switch (spec.t) {
    case "t_win": return yes(goalsOf(spec.team) > against(spec.team));
    case "t_score": return yes(goalsOf(spec.team) > 0);
    case "t_clean": return yes(against(spec.team) === 0);
    case "t_goals": return yes(goalsOf(spec.team) >= spec.n);
    case "m_goals_over": return yes(f.homeScore + f.awayScore > spec.n);
    case "m_cards_over": return yes(sum("yellow") + sum("red") > spec.n);
    case "m_btts": return yes(f.homeScore > 0 && f.awayScore > 0);
    case "m_draw": return yes(f.homeScore === f.awayScore);
    case "m_red": return yes(sum("red") > 0);
    case "m_own_goal": return yes(sum("ownGoals") > 0);
    case "m_pen_missed": return yes(sum("pensMissed") > 0);
  }
  return "No";
}
