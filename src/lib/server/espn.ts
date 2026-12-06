/**
 * ESPN public soccer API (no key). Same source the original fetch_scores.py
 * used, but we key everything on ESPN ids, so no name-mapping file is needed.
 */
import type { FixtureStatus } from "@/lib/db/schema";

const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer/esp.1";
const HEADERS = { "User-Agent": "Mozilla/5.0 (pachanga)", Accept: "application/json" };

async function get<T>(path: string, attempt = 0): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: HEADERS, cache: "no-store" });
  if (!res.ok) {
    if (attempt < 2 && res.status >= 500) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      return get(path, attempt + 1);
    }
    throw new Error(`ESPN ${res.status} ${path}`);
  }
  return res.json() as Promise<T>;
}

export function mapPosition(p?: { abbreviation?: string; name?: string; displayName?: string }): "GK" | "DEF" | "MID" | "FWD" {
  const s = `${p?.displayName ?? p?.name ?? ""}`.toLowerCase();
  const a = (p?.abbreviation ?? "").toUpperCase();
  if (s.includes("goal") || a === "G" || a === "GK") return "GK";
  if (s.includes("defen") || a === "D" || a.startsWith("CB") || a.endsWith("B")) return "DEF";
  if (s.includes("forward") || s.includes("striker") || a === "F" || a === "ST" || a === "CF" || a.endsWith("W")) return "FWD";
  return "MID";
}

export type EspnTeam = { id: string; name: string; short: string; color: string; altColor: string; logo: string | null };

export async function fetchTeams(): Promise<EspnTeam[]> {
  type R = { sports: { leagues: { teams: { team: { id: string; displayName: string; abbreviation: string; color?: string; alternateColor?: string; logos?: { href: string }[] } }[] }[] }[] };
  const d = await get<R>("/teams");
  return d.sports[0].leagues[0].teams.map(({ team: t }) => ({
    id: t.id,
    name: t.displayName,
    short: t.abbreviation,
    color: t.color ?? "888888",
    altColor: t.alternateColor ?? "ffffff",
    logo: t.logos?.[0]?.href ?? null,
  }));
}

export type EspnPlayer = { id: string; name: string; shortName: string; position: "GK" | "DEF" | "MID" | "FWD"; jersey: string | null; age: number | null; nationality: string | null };

export async function fetchRoster(teamId: string): Promise<EspnPlayer[]> {
  type A = { id: string; displayName: string; shortName?: string; jersey?: string; age?: number; position?: { abbreviation?: string; name?: string; displayName?: string }; flag?: { alt?: string } };
  const d = await get<{ athletes: A[] }>(`/teams/${teamId}/roster`);
  return (d.athletes ?? []).map((a) => ({
    id: a.id,
    name: a.displayName,
    shortName: a.shortName ?? a.displayName,
    position: mapPosition(a.position),
    jersey: a.jersey ?? null,
    age: a.age ?? null,
    nationality: a.flag?.alt ?? null,
  }));
}

export type EspnEvent = {
  id: string;
  kickoff: Date;
  status: FixtureStatus;
  homeId: string;
  awayId: string;
  homeScore: number | null;
  awayScore: number | null;
};

type RawEvent = {
  id: string;
  date: string;
  status: { type: { name: string; state: string; completed: boolean } };
  competitions: { competitors: { homeAway: string; team: { id: string }; score?: string }[] }[];
};

export function mapStatus(t: { name: string; state: string; completed: boolean }): FixtureStatus {
  const n = t.name.toUpperCase();
  if (n.includes("POSTPONED") || n.includes("SUSPENDED") || n.includes("DELAYED")) return "postponed";
  if (n.includes("CANCEL") || n.includes("ABANDON") || n.includes("FORFEIT")) return "canceled";
  if (t.state === "post" && t.completed) return "finished";
  if (t.state === "in") return "live";
  return "scheduled";
}

function toEvent(e: RawEvent): EspnEvent | null {
  const c = e.competitions?.[0]?.competitors ?? [];
  const home = c.find((x) => x.homeAway === "home");
  const away = c.find((x) => x.homeAway === "away");
  if (!home || !away) return null;
  const status = mapStatus(e.status.type);
  const num = (s?: string) => (s == null || s === "" || Number.isNaN(Number(s)) ? null : Number(s));
  const played = status === "finished" || status === "live";
  return {
    id: e.id,
    kickoff: new Date(e.date),
    status,
    homeId: home.team.id,
    awayId: away.team.id,
    homeScore: played ? num(home.score) : null,
    awayScore: played ? num(away.score) : null,
  };
}

/** Every date La Liga has games this season (from the scoreboard calendar). */
export async function fetchCalendar(): Promise<string[]> {
  const d = await get<{ leagues: { calendar?: string[] }[] }>("/scoreboard");
  return (d.leagues?.[0]?.calendar ?? []).map((s) => s.slice(0, 10).replaceAll("-", ""));
}

export async function fetchEventsOn(yyyymmdd: string): Promise<EspnEvent[]> {
  const d = await get<{ events?: RawEvent[] }>(`/scoreboard?dates=${yyyymmdd}&limit=50`);
  return (d.events ?? []).map(toEvent).filter((x): x is EspnEvent => !!x);
}

export type BoxLine = {
  playerId: string;
  teamId: string;
  name: string;
  shortName: string;
  position: "GK" | "DEF" | "MID" | "FWD";
  jersey: string | null;
  minutes: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  saves: number;
  shots: number;
  ownGoals: number;
  pensMissed: number;
  pensSaved: number;
  /** Goals conceded while this player was on the pitch. */
  conceded: number;
};

export type Summary = { homeId: string; awayId: string; homeScore: number | null; awayScore: number | null; status: FixtureStatus; lines: BoxLine[] };

/** Minute of a key event, capped at 90 ("45'+2'" → 45, "90'+4'" → 90). */
function minuteOf(display?: string) {
  const n = parseInt(display ?? "", 10);
  return Number.isFinite(n) ? Math.min(90, Math.max(0, n)) : 0;
}

export async function fetchSummary(eventId: string): Promise<Summary> {
  type Entry = {
    starter?: boolean; subbedIn?: boolean; subbedOut?: boolean; jersey?: string;
    position?: { abbreviation?: string; name?: string; displayName?: string };
    athlete: { id: string; displayName: string; shortName?: string };
    stats?: { abbreviation: string; value?: number }[];
  };
  type KeyEvent = {
    type: { text: string };
    clock?: { displayValue?: string };
    scoringPlay?: boolean;
    team?: { id: string };
    participants?: { athlete: { id: string } }[];
  };
  type R = {
    header: { competitions: { status: { type: { name: string; state: string; completed: boolean } }; competitors: { homeAway: string; team: { id: string }; score?: string }[] }[] };
    rosters?: { homeAway: string; team: { id: string }; roster?: Entry[] }[];
    keyEvents?: KeyEvent[];
  };
  const d = await get<R>(`/summary?event=${eventId}`);
  const comp = d.header.competitions[0];
  const home = comp.competitors.find((c) => c.homeAway === "home")!;
  const away = comp.competitors.find((c) => c.homeAway === "away")!;
  const events = d.keyEvents ?? [];
  const pid = (k: KeyEvent, i = 0) => k.participants?.[i]?.athlete.id;

  // Time on the pitch from substitutions and red cards (ESPN gives no minutes).
  const on = new Map<string, number>();
  const off = new Map<string, number>();
  for (const k of events) {
    const t = k.type.text;
    if (t === "Substitution") {
      const [i, o] = [pid(k, 0), pid(k, 1)];
      if (i) on.set(i, minuteOf(k.clock?.displayValue));
      if (o) off.set(o, minuteOf(k.clock?.displayValue));
    } else if (t === "Red Card" && pid(k)) off.set(pid(k)!, minuteOf(k.clock?.displayValue));
  }
  // Goals by minute and the team they count for (own goals carry the beneficiary).
  const goals = events.filter((k) => k.scoringPlay && k.team).map((k) => ({ team: k.team!.id, at: minuteOf(k.clock?.displayValue) }));
  const pensMissed = new Map<string, number>();
  const savedAgainst: { team: string; at: number }[] = [];
  for (const k of events) {
    if (!/^Penalty - (Missed|Saved)/.test(k.type.text) || !pid(k)) continue;
    pensMissed.set(pid(k)!, (pensMissed.get(pid(k)!) ?? 0) + 1);
    if (k.type.text.startsWith("Penalty - Saved") && k.team) savedAgainst.push({ team: k.team.id, at: minuteOf(k.clock?.displayValue) });
  }

  const lines: BoxLine[] = [];
  for (const block of d.rosters ?? []) {
    const opp = block.team.id === home.team.id ? away.team.id : home.team.id;
    for (const e of block.roster ?? []) {
      const id = e.athlete.id;
      const st = Object.fromEntries((e.stats ?? []).map((s) => [s.abbreviation, Math.round(Number(s.value ?? 0))]));
      const played = e.starter || e.subbedIn;
      const from = e.starter ? 0 : (on.get(id) ?? 90);
      const to = off.get(id) ?? 90;
      const minutes = played ? Math.max(1, to - from) : 0;
      const onPitch = (at: number) => played && at >= from && at <= to;
      const position = mapPosition(e.position);
      lines.push({
        playerId: id,
        teamId: block.team.id,
        name: e.athlete.displayName,
        shortName: e.athlete.shortName ?? e.athlete.displayName,
        position,
        jersey: e.jersey ?? null,
        minutes,
        goals: st.G ?? 0,
        assists: st.A ?? 0,
        yellow: st.YC ?? 0,
        red: st.RC ?? 0,
        saves: st.SV ?? 0,
        shots: st.SHOT ?? 0,
        ownGoals: st.OG ?? 0,
        pensMissed: pensMissed.get(id) ?? 0,
        // A saved penalty goes to whichever keeper was in goal at the time.
        pensSaved: position === "GK" ? savedAgainst.filter((p) => p.team === opp && onPitch(p.at)).length : 0,
        conceded: goals.filter((g) => g.team === opp && onPitch(g.at)).length,
      });
    }
  }
  const n = (s?: string) => (s == null || s === "" ? null : Number(s));
  return { homeId: home.team.id, awayId: away.team.id, homeScore: n(home.score), awayScore: n(away.score), status: mapStatus(comp.status.type), lines };
}
