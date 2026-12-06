import { eq } from "drizzle-orm";
import { handler } from "@/lib/server/http";
import { schema as S } from "@/lib/db";

/** All active players + clubs (≈650 rows; the client caches it). */
export const GET = handler(async ({ db }) => {
  const [players, teams] = await Promise.all([
    db.select({
      id: S.players.id, name: S.players.name, shortName: S.players.shortName, teamId: S.players.teamId, position: S.players.position,
      jersey: S.players.jersey, age: S.players.age, nationality: S.players.nationality, photoUrl: S.players.photoUrl, photoCredit: S.players.photoCredit,
      goals: S.players.goals, assists: S.players.assists, appearances: S.players.appearances, pointsSum: S.players.pointsSum,
      retired: S.players.retired, active: S.players.active,
    }).from(S.players).where(eq(S.players.active, true)),
    db.select().from(S.teams),
  ]);
  return { players, teams };
}, { needsUsername: false });
