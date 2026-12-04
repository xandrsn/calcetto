import { eq } from "drizzle-orm";
import { handler } from "@/lib/server/http";
import { schema as S } from "@/lib/db";

/** One matchday's fixtures with box-score highlights (?md=12). */
export const GET = handler(async ({ db, req }) => {
  const md = Number(new URL(req.url).searchParams.get("md"));
  const [fixtures, stats, matchday] = await Promise.all([
    db.select().from(S.fixtures).where(eq(S.fixtures.matchday, md)),
    db.select().from(S.playerStats).where(eq(S.playerStats.matchday, md)),
    db.select().from(S.matchdays).where(eq(S.matchdays.number, md)),
  ]);
  return { matchday: matchday[0] ?? null, fixtures, stats };
});
