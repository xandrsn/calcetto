import { NextResponse } from "next/server";
import { AuthError, currentUser, type SessionUser } from "./auth";
import { GameError } from "./game";
import { LeagueError } from "./league";
import { getDb, type DB } from "@/lib/db";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

/** Route wrapper: session (optional admin), DB, and uniform error JSON. */
export function handler<T = unknown>(
  fn: (ctx: { req: Request; user: SessionUser; db: DB; body: T; params: Record<string, string> }) => Promise<unknown>,
  opts: { admin?: boolean; needsUsername?: boolean; needsLeague?: boolean } = {},
) {
  return async (req: Request, routeCtx?: { params?: Promise<Record<string, string>> }) => {
    try {
      const user = await currentUser();
      if (!user) return json({ error: "unauthorized" }, 401);
      if (opts.admin && !user.isAdmin) return json({ error: "forbidden" }, 403);
      if (opts.needsUsername !== false && !user.username) return json({ error: "needs_username" }, 409);
      if (opts.needsLeague !== false && opts.needsUsername !== false && !user.leagueId) return json({ error: "needs_league" }, 409);
      const body = (req.method === "GET" ? {} : await req.json().catch(() => ({}))) as T;
      const params = (await routeCtx?.params) ?? {};
      const out = await fn({ req, user, db: await getDb(), body, params });
      return out instanceof Response ? out : json(out ?? { ok: true });
    } catch (e) {
      if (e instanceof GameError || e instanceof AuthError || e instanceof LeagueError) return json({ error: e.code }, e.status);
      console.error(e);
      return json({ error: "server_error" }, 500);
    }
  };
}
