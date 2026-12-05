import { inArray, sql } from "drizzle-orm";
import { handler } from "@/lib/server/http";
import { schema as S } from "@/lib/db";
import { leagueTable } from "@/lib/game/rules";
import { standings } from "@/lib/server/tick";

export const GET = handler(async ({ db, user }) => {
  const table = await standings(db, user.leagueId!);
  const ids = table.map((r) => r.userId);
  const [perMd, teams, fx] = await Promise.all([
    db.select().from(S.matchdayScores).where(inArray(S.matchdayScores.userId, ids.length ? ids : ["-"])),
    db.select().from(S.teams),
    db.select().from(S.fixtures).where(sql`${S.fixtures.status} = 'finished'`),
  ]);
  const liga = leagueTable(
    teams.map((t) => t.id),
    fx.filter((f) => f.homeScore != null && f.awayScore != null).map((f) => ({ home: f.homeId, away: f.awayId, hs: f.homeScore!, as: f.awayScore!, at: f.kickoff?.getTime() ?? 0 })),
  );
  return { table, perMd, liga };
});
