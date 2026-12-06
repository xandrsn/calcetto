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
};

export type Summary = { homeId: string; awayId: string; homeScore: number | null; awayScore: number | null; status: FixtureStatus; lines: BoxLine[] };

export async function fetchSummary(eventId: string): Promise<Summary> {
  type Entry = {
    starter?: boolean; subbedIn?: boolean; subbedOut?: boolean; jersey?: string;
    position?: { abbreviation?: string; name?: string; displayName?: string };
    athlete: { id: string; displayName: string; shortName?: string };
    stats?: { abbreviation: string; value?: number }[];
  };
  type R = {
    header: { competitions: { status: { type: { name: string; state: string; completed: boolean } }; competitors: { homeAway: string; team: { id: string }; score?: string }[] }[] };
    rosters?: { homeAway: string; team: { id: string }; roster?: Entry[] }[];
  };
  const d = await get<R>(`/summary?event=${eventId}`);
  const comp = d.header.competitions[0];
  const home = comp.competitors.find((c) => c.homeAway === "home")!;
  const away = comp.competitors.find((c) => c.homeAway === "away")!;
  const lines: BoxLine[] = [];
  for (const block of d.rosters ?? []) {
    for (const e of block.roster ?? []) {
      // ESPN has no exact minutes; infer from flags like the original script.
      const minutes = e.starter ? (e.subbedOut ? 60 : 90) : e.subbedIn ? 30 : 0;
      const st = Object.fromEntries((e.stats ?? []).map((s) => [s.abbreviation, Math.round(Number(s.value ?? 0))]));
      lines.push({
        playerId: e.athlete.id,
        teamId: block.team.id,
        name: e.athlete.displayName,
        shortName: e.athlete.shortName ?? e.athlete.displayName,
        position: mapPosition(e.position),
        jersey: e.jersey ?? null,
        minutes,
        goals: st.G ?? 0,
        assists: st.A ?? 0,
        yellow: st.YC ?? 0,
        red: st.RC ?? 0,
      });
    }
  }
  const n = (s?: string) => (s == null || s === "" ? null : Number(s));
  return { homeId: home.team.id, awayId: away.team.id, homeScore: n(home.score), awayScore: n(away.score), status: mapStatus(comp.status.type), lines };
}
