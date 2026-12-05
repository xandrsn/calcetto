import { handler } from "@/lib/server/http";
import { createLeague, joinLeague, leagueInfo, manageLeague, LeagueError } from "@/lib/server/league";

/** Your league: name, invite code and members. Every member sees the code. */
export const GET = handler(async ({ db, user }) => leagueInfo(db, user.leagueId!));

/** Create a league or join one with a code (only while you're not in one). */
export const POST = handler<{ action: "create"; name: string } | { action: "join"; code: string }>(
  async ({ db, user, body }) => {
    if (body.action === "create") return createLeague(db, user.id, body.name ?? "");
    if (body.action === "join") return joinLeague(db, user.id, body.code ?? "");
    throw new LeagueError("bad_action");
  },
  { needsLeague: false },
);

/** League-admin actions: rename, new code, admins, signing cards, remove a member. */
export const PATCH = handler<Parameters<typeof manageLeague>[2]>(async ({ db, user, body }) => {
  await manageLeague(db, user, body);
  return leagueInfo(db, user.leagueId!);
});
