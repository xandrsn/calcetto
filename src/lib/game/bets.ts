import type { BetKind } from "@/lib/db/schema";

/**
 * Official questions: five a matchday, on its five biggest games, each from a
 * template that answers itself from the final score and box score.
 * Community questions (kind "custom") are yes/no and answered by an admin.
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
/** An unanswered community question is voided this long after kick-off. */
export const CUSTOM_ANSWER_WINDOW_MS = 7 * 24 * 3_600_000;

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

/** Normalised text for spotting the same question asked twice. */
export function questionKey(q: string) {
  return q
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w))
    .sort()
    .join(" ");
}
const STOP = new Set(["el", "la", "los", "las", "del", "que", "una", "uno", "por", "con", "para", "hay", "habra", "mas"]);

/** Two questions on the same game that say the same thing. */
export function isDuplicate(a: string, b: string) {
  const x = new Set(questionKey(a).split(" ").filter(Boolean));
  const y = new Set(questionKey(b).split(" ").filter(Boolean));
  if (!x.size || !y.size) return false;
  const inter = [...x].filter((w) => y.has(w)).length;
  return inter / (x.size + y.size - inter) >= 0.8;
}

/** Trim and punctuate a question: "marca mbappe" → "¿Marca mbappe?" */
export function tidyQuestion(raw: string) {
  let q = raw.replace(/\s+/g, " ").trim().replace(/^¿+/, "").replace(/\?+$/, "").trim();
  if (!q) return "";
  q = q[0].toUpperCase() + q.slice(1);
  return `¿${q}?`;
}
