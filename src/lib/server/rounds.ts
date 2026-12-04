/**
 * Official jornada numbers. ESPN has accurate kickoffs and results but no
 * matchday numbers, and inferring them breaks when LaLiga moves games across
 * weeks (Supercopa clubs playing a January round in December, postponed games
 * replayed months later). TheSportsDB publishes the official round of each
 * fixture; we use it only for that number and match fixtures by home+away
 * clubs (each pairing happens exactly once a season).
 */
import { fold } from "./photos";

const LEAGUE = "4335"; // Spanish La Liga
const KEY = () => process.env.THESPORTSDB_KEY ?? "123";

const ALIASES: Record<string, string> = {
  "deportivo alaves": "alaves",
  "athletic club": "athletic bilbao",
  "deportivo de a coruna": "deportivo",
  "deportivo la coruna": "deportivo",
  "racing de santander": "racing santander",
  "celta de vigo": "celta vigo",
  "celta": "celta vigo",
  "atletico de madrid": "atletico madrid",
  "rcd espanyol": "espanyol",
  "rcd mallorca": "mallorca",
};

export function clubKey(name: string) {
  const f = fold(name).replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  return ALIASES[f] ?? f;
}

export function seasonLabel(now = new Date()) {
  const y = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return `${y}-${y + 1}`;
}

async function fetchRound(r: number, season: string): Promise<{ home: string; away: string }[] | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://www.thesportsdb.com/api/v1/json/${KEY()}/eventsround.php?id=${LEAGUE}&r=${r}&s=${season}`, { cache: "no-store" });
    if (res.status === 429) {
      await new Promise((x) => setTimeout(x, 20_000));
      continue;
    }
    if (!res.ok) return null;
    const j = (await res.json()) as { events?: { strHomeTeam: string; strAwayTeam: string; intRound: string }[] | null };
    return (j.events ?? []).filter((e) => Number(e.intRound) === r).map((e) => ({ home: e.strHomeTeam, away: e.strAwayTeam }));
  }
  return null;
}

/** "homeKey|awayKey" → official round. Paced to the free key's rate limit (~2.2 s per call). */
export async function fetchOfficialRounds(opts: { rounds?: number[]; now?: Date; log?: (s: string) => void } = {}) {
  const season = seasonLabel(opts.now);
  const out = new Map<string, number>();
  const rounds = opts.rounds ?? Array.from({ length: 38 }, (_, i) => i + 1);
  for (const r of rounds) {
    const ev = await fetchRound(r, season);
    for (const e of ev ?? []) out.set(`${clubKey(e.home)}|${clubKey(e.away)}`, r);
    await new Promise((x) => setTimeout(x, 2200));
  }
  opts.log?.(`official rounds: ${out.size} fixtures from ${rounds.length} rounds`);
  return out;
}
