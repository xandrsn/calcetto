import type { BetKind } from "@/lib/db/schema";

/**
 * One prop bet per fixture (as before), but only from templates that can be
 * answered automatically from the final score and box score, so nothing waits
 * on the admin. The admin can still edit a question or add custom ones.
 */
export const BET_TEMPLATES: { kind: Exclude<BetKind, "custom">; question: string; options: string[] }[] = [
  { kind: "total_goals", question: "¿Cuántos goles en total?", options: ["0-1", "2-3", "4+"] },
  { kind: "btts", question: "¿Marcan los dos equipos?", options: ["Sí", "No"] },
  { kind: "red_card", question: "¿Habrá tarjeta roja?", options: ["Sí", "No"] },
  { kind: "yellows", question: "¿Más de 4 amarillas?", options: ["Sí", "No"] },
  { kind: "away_scores", question: "¿Marca el visitante?", options: ["Sí", "No"] },
];

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function pickBetTemplate(fixtureId: string) {
  return BET_TEMPLATES[hash(fixtureId) % BET_TEMPLATES.length];
}

export function autoAnswer(
  kind: BetKind,
  r: { homeScore: number; awayScore: number; yellows: number; reds: number },
): string | null {
  const total = r.homeScore + r.awayScore;
  switch (kind) {
    case "total_goals":
      return total <= 1 ? "0-1" : total <= 3 ? "2-3" : "4+";
    case "btts":
      return r.homeScore > 0 && r.awayScore > 0 ? "Sí" : "No";
    case "red_card":
      return r.reds > 0 ? "Sí" : "No";
    case "yellows":
      return r.yellows > 4 ? "Sí" : "No";
    case "away_scores":
      return r.awayScore > 0 ? "Sí" : "No";
    case "winner":
      return r.homeScore > r.awayScore ? "Local" : r.awayScore > r.homeScore ? "Visitante" : "Empate";
    default:
      return null;
  }
}
