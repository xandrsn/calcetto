import { devLoginEnabled } from "@/lib/server/auth";
import { GameError } from "@/lib/server/game";
import { handler } from "@/lib/server/http";
import { simulateSeason } from "@/lib/server/dev-simulate";

/** Local testing only: replays the season for the "aaa" test league. */
export const POST = handler(async ({ db }) => {
  if (!devLoginEnabled()) throw new GameError("forbidden", 403);
  return simulateSeason(db);
}, { admin: true });
