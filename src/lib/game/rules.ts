/**
 * Scoring constants and pure rules. Values match SCORING.md of the original
 * app (kRatingBase, kBetStake, kQuinielaCorrectPts, …) so the game plays the same.
 */

export const RATING_BASE = 18;
export const CAPTAIN_MULT = 3;
export const BET_STAKE = 50;
export const QUINIELA_CORRECT = 100;
export const QUINIELA_PLENO = 500;
export const SEASON_PICK_PTS = 100;
export const ESTRENO_BONUS = 50;

export const POSITIONS = ["GK", "DEF", "MID", "FWD"] as const;
export type Position = (typeof POSITIONS)[number];

/** Squad = 16: 2 GK, 5 DEF, 5 MID, 4 FWD. 11 start (by formation), 5 on the bench. */
export const SQUAD_SHAPE: Record<Position, number> = { GK: 2, DEF: 5, MID: 5, FWD: 4 };
export const SQUAD_SIZE = 16;

export const FORMATIONS = ["4-3-3", "4-4-2", "4-2-4", "3-5-2", "3-4-3", "5-3-2", "5-4-1", "4-5-1", "3-3-4"] as const;

export function parseFormation(f: string): Record<Position, number> {
  const [d, m, fw] = f.split("-").map(Number);
  return { GK: 1, DEF: d, MID: m, FWD: fw };
}

export const POSITION_LABEL: Record<Position, string> = {
  GK: "Portero",
  DEF: "Defensa",
  MID: "Centrocampista",
  FWD: "Delantero",
};
export const POSITION_SHORT: Record<Position, string> = { GK: "POR", DEF: "DEF", MID: "MED", FWD: "DEL" };

/** Ownership curve: fewer owners → bigger share (floor 0.33, cap 1.0). */
export function ownershipPct(owners: number, totalUsers: number): number {
  if (owners <= 1 || totalUsers <= 0) return 1;
  const ratio = Math.min(1, (owners - 1) / totalUsers);
  return 0.33 + 0.67 * (1 - Math.sqrt(ratio));
}

export type Sign = "1" | "X" | "2";
export function signOf(home: number, away: number): Sign {
  return home > away ? "1" : away > home ? "2" : "X";
}

/**
 * Match rating (1–10) from an ESPN box score. The original app expected the
 * admin to type ratings; deriving them keeps `rating × 18` fully automatic, and
 * the admin can still override any value.
 */
export function deriveRating(s: {
  position: string;
  minutes: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  conceded: number;
  teamGoals: number;
}): number | null {
  if (s.minutes <= 0) return null;
  let r = s.minutes >= 60 ? 6.0 : 5.6;
  const goalW = s.position === "FWD" ? 1.0 : s.position === "MID" ? 1.2 : 1.4;
  r += s.goals * goalW;
  r += s.assists * 0.7;
  const fullish = s.minutes >= 60;
  if (s.conceded === 0 && fullish) {
    r += s.position === "GK" ? 1.0 : s.position === "DEF" ? 0.8 : s.position === "MID" ? 0.2 : 0;
  }
  if ((s.position === "GK" || s.position === "DEF") && s.conceded >= 3) r -= 0.5;
  if (s.teamGoals > s.conceded) r += 0.3;
  else if (s.teamGoals < s.conceded) r -= 0.3;
  r -= s.yellow * 0.3;
  r -= s.red * 1.5;
  return Math.round(Math.min(10, Math.max(3, r)) * 10) / 10;
}

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// ── La Liga table (official tiebreakers: pts → h2h pts → h2h GD → GD → GF) ──

export type TableRow = { team: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; gd: number; form: ("W" | "D" | "L")[] };
type Result = { home: string; away: string; hs: number; as: number; at: number };

function blank(team: string): TableRow {
  return { team, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, gd: 0, form: [] };
}

function accumulate(rows: Map<string, TableRow>, m: Result) {
  const h = rows.get(m.home);
  const a = rows.get(m.away);
  if (!h || !a) return;
  h.p++; a.p++;
  h.gf += m.hs; h.ga += m.as; a.gf += m.as; a.ga += m.hs;
  if (m.hs > m.as) { h.w++; a.l++; h.form.push("W"); a.form.push("L"); }
  else if (m.as > m.hs) { a.w++; h.l++; a.form.push("W"); h.form.push("L"); }
  else { h.d++; a.d++; h.form.push("D"); a.form.push("D"); }
  h.pts = h.w * 3 + h.d; a.pts = a.w * 3 + a.d;
  h.gd = h.gf - h.ga; a.gd = a.gf - a.ga;
}

export function leagueTable(teams: string[], results: Result[]): TableRow[] {
  const rows = new Map(teams.map((t) => [t, blank(t)]));
  for (const m of [...results].sort((x, y) => x.at - y.at)) accumulate(rows, m);
  const list = [...rows.values()];
  list.sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || a.team.localeCompare(b.team));
  // Head-to-head among runs tied on points.
  for (let i = 0; i < list.length; ) {
    let j = i + 1;
    while (j < list.length && list[j].pts === list[i].pts) j++;
    if (j - i > 1) {
      const tied = list.slice(i, j);
      const set = new Set(tied.map((t) => t.team));
      const mini = new Map(tied.map((t) => [t.team, blank(t.team)]));
      for (const m of results) if (set.has(m.home) && set.has(m.away)) accumulate(mini, m);
      tied.sort((a, b) => {
        const ha = mini.get(a.team)!, hb = mini.get(b.team)!;
        return hb.pts - ha.pts || hb.gd - ha.gd || hb.gf - ha.gf || b.gd - a.gd || b.gf - a.gf || a.team.localeCompare(b.team);
      });
      list.splice(i, j - i, ...tied);
    }
    i = j;
  }
  for (const r of list) r.form = r.form.slice(-5);
  return list;
}
