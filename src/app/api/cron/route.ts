import { getDb } from "@/lib/db";
import { tick } from "@/lib/server/tick";
import { json } from "@/lib/server/http";

export const maxDuration = 300;

/** Called by Vercel Cron (daily) and the GitHub Actions schedule (every 15 min). */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return json({ error: "unauthorized" }, 401);
  const full = new URL(req.url).searchParams.get("full") === "1";
  return json(await tick(await getDb(), { full }));
}
