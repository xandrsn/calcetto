import { handler } from "@/lib/server/http";
import { matchdayFeed } from "@/lib/server/bets";

/** GET /api/matchday?n=16 → games, quiniela and questions of one matchday. */
export const GET = handler(async ({ db, user, req }) => {
  const n = Number(new URL(req.url).searchParams.get("n"));
  return matchdayFeed(db, user, Number.isFinite(n) && n > 0 ? n : null);
});
