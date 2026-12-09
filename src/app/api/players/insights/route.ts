import { handler } from "@/lib/server/http";
import { playerInsights } from "@/lib/server/players";

/** GET /api/players/insights → players on a roll, best of the last matchday, coaches in form. */
export const GET = handler(({ db, user }) => playerInsights(db, user.leagueId));
