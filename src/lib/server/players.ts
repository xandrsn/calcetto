import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema as S } from "@/lib/db";
import { GameError } from "./game";
import { leagueMembers } from "./league";

const pts = (r: { points: number | null; pointsOverride: number | null }) => r.pointsOverride ?? r.points;

/**
 * One player's season: totals, the numbers that matter for his position and
 * his last five games, newest first.
 */
export async function playerDetail(db: DB, id: string) {
  const [p] = await db.select().from(S.players).where(eq(S.players.id, id));
  if (!p) throw new GameError("not_found", 404);
  const rows = await db
    .select({ s: S.playerStats, f: S.fixtures })
    .from(S.playerStats)
    .innerJoin(S.fixtures, eq(S.fixtures.id, S.playerStats.fixtureId))
    .where(eq(S.playerStats.playerId, id))
    .orderBy(desc(S.fixtures.kickoff));
  const played = rows.filter((r) => r.s.minutes > 0);
  const sum = (k: "minutes" | "goals" | "assists" | "yellow" | "red" | "saves" | "shots" | "pensSaved" | "conceded") => played.reduce((a, r) => a + r.s[k], 0);
  const points = played.reduce((a, r) => a + (pts(r.s) ?? 0), 0);
  const games = played.map((r) => {
    const home = r.f.homeId === p.teamId;
    return {
      fixtureId: r.f.id,
      matchday: r.f.matchday,
      kickoff: r.f.kickoff,
      opponentId: home ? r.f.awayId : r.f.homeId,
      home,
      gf: home ? r.f.homeScore : r.f.awayScore,
      ga: home ? r.f.awayScore : r.f.homeScore,
      minutes: r.s.minutes,
      goals: r.s.goals,
      assists: r.s.assists,
      yellow: r.s.yellow,
      red: r.s.red,
      saves: r.s.saves,
      conceded: r.s.conceded,
      points: pts(r.s),
    };
  });
  const last5 = games.slice(0, 5);
  const form = last5.length ? last5.reduce((a, g) => a + (g.points ?? 0), 0) / last5.length : 0;
  return {
    id: p.id,
    totals: {
      points: Math.round(points * 10) / 10,
      apps: played.length,
      starts: played.filter((r) => r.s.minutes >= 60).length,
      minutes: sum("minutes"),
      goals: sum("goals"),
      assists: sum("assists"),
      yellow: sum("yellow"),
      red: sum("red"),
      saves: sum("saves"),
      shots: sum("shots"),
      pensSaved: sum("pensSaved"),
      conceded: sum("conceded"),
      cleanSheets: played.filter((r) => r.s.minutes >= 60 && r.s.conceded === 0).length,
      avg: played.length ? Math.round((points / played.length) * 10) / 10 : 0,
      form: Math.round(form * 10) / 10,
    },
    last5,
  };
}

/**
 * What's going on around the league, for the Jugadores screen: players on a
 * roll, the best of the last matchday, and how the coaches in your league are doing lately.
 */
export async function playerInsights(db: DB, leagueId: string | null) {
  // Last three matchdays with any points in, in the order they were played.
  const fx = await db.select({ id: S.fixtures.id, matchday: S.fixtures.matchday, kickoff: S.fixtures.kickoff }).from(S.fixtures).where(and(eq(S.fixtures.status, "finished"), isNotNull(S.fixtures.statsIngestedAt)));
  const lastKick = new Map<number, number>();
  for (const f of fx) lastKick.set(f.matchday, Math.max(lastKick.get(f.matchday) ?? 0, f.kickoff?.getTime() ?? 0));
  const recent = [...lastKick.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => m);
  const lastMd = recent[0] ?? null;

  const stats = recent.length
    ? await db.select({ playerId: S.playerStats.playerId, matchday: S.playerStats.matchday, minutes: S.playerStats.minutes, goals: S.playerStats.goals, assists: S.playerStats.assists, points: S.playerStats.points, pointsOverride: S.playerStats.pointsOverride }).from(S.playerStats).where(inArray(S.playerStats.matchday, recent))
    : [];
  const hot = new Map<string, { points: number; games: number; goals: number; assists: number; seq: (number | null)[] }>();
  const best: { playerId: string; points: number; goals: number; assists: number }[] = [];
  for (const r of stats) {
    if (r.minutes <= 0) continue;
    const v = pts(r) ?? 0;
    const h = hot.get(r.playerId) ?? { points: 0, games: 0, goals: 0, assists: 0, seq: recent.map(() => null) };
    h.points += v;
    h.games++;
    h.goals += r.goals;
    h.assists += r.assists;
    h.seq[recent.indexOf(r.matchday)] = (h.seq[recent.indexOf(r.matchday)] ?? 0) + v;
    hot.set(r.playerId, h);
    if (r.matchday === lastMd) best.push({ playerId: r.playerId, points: v, goals: r.goals, assists: r.assists });
  }
  const onFire = [...hot.entries()]
    .filter(([, h]) => h.games >= 2)
    .map(([playerId, h]) => ({ playerId, points: Math.round(h.points * 10) / 10, goals: h.goals, assists: h.assists, seq: [...h.seq].reverse() }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 8);
  best.sort((a, b) => b.points - a.points);

  // Coaches: last three scored matchdays in this league.
  let coaches: { userId: string; username: string; last: number | null; recent: number; seq: (number | null)[] }[] = [];
  let scoredMds: number[] = [];
  if (leagueId) {
    const members = await leagueMembers(db, leagueId);
    const ids = members.map((m) => m.id);
    const scores = ids.length ? await db.select({ userId: S.matchdayScores.userId, matchday: S.matchdayScores.matchday, total: S.matchdayScores.total, updatedAt: S.matchdayScores.updatedAt }).from(S.matchdayScores).where(inArray(S.matchdayScores.userId, ids)) : [];
    const mdOrder = [...new Set(scores.map((s) => s.matchday))].sort((a, b) => (lastKick.get(b) ?? 0) - (lastKick.get(a) ?? 0) || b - a);
    scoredMds = mdOrder.slice(0, 3);
    coaches = members
      .map((m) => {
        const seq = scoredMds.map((n) => scores.find((s) => s.userId === m.id && s.matchday === n)?.total ?? null);
        return { userId: m.id, username: m.username ?? "?", last: seq[0] ?? null, recent: Math.round(seq.reduce<number>((a, v) => a + (v ?? 0), 0) * 10) / 10, seq: [...seq].reverse() };
      })
      .sort((a, b) => b.recent - a.recent);
  }
  return {
    lastMatchday: lastMd,
    recentMatchdays: [...recent].reverse(),
    onFire,
    best: best.slice(0, 10),
    coaches,
    coachMatchdays: [...scoredMds].reverse(),
  };
}
