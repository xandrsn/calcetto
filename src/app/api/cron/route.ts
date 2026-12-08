import { getDb } from "@/lib/db";
import { tick, tickDue } from "@/lib/server/tick";
import { json } from "@/lib/server/http";

export const maxDuration = 300;

/**
 * Vercel Cron calls this daily (full pass). The GitHub Actions schedule calls it
 * hourly with `?due=1`: it only syncs while a matchday is being played or about
 * to change, so points come in as matches finish and it goes quiet in between.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const q = new URL(req.url).searchParams;
  const db = await getDb();
  if (q.get("due") === "1") {
    const why = await tickDue(db);
    if (!why) return json({ skipped: "idle" });
    return json({ due: why, ...(await tick(db)) });
  }
  return json(await tick(db, { full: q.get("full") === "1" }));
}
