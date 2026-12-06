/**
 * LOCAL ONLY. Simulates the season so far for the test league (see
 * src/lib/server/dev-simulate.ts). With `next dev` running, prefer
 * POST /api/dev/simulate: PGlite is single-process.
 */
import { getDb } from "../src/lib/db";
import { simulateSeason } from "../src/lib/server/dev-simulate";

if (process.env.DATABASE_URL || process.env.VERCEL) {
  console.error("simulate-season is for the local database only.");
  process.exit(1);
}
console.log(await simulateSeason(await getDb()));
process.exit(0);
