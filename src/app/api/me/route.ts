import { and, eq, ne } from "drizzle-orm";
import { handler } from "@/lib/server/http";
import { schema as S } from "@/lib/db";
import { GameError } from "@/lib/server/game";
import type { NotifyPrefs } from "@/lib/db/schema";

type Body = { username?: string; notify?: Partial<NotifyPrefs>; pichichiPick?: string | null; assistPick?: string | null };

export const PATCH = handler<Body>(async ({ db, user, body }) => {
  const set: Partial<typeof S.users.$inferInsert> = {};
  if (body.username !== undefined) {
    const name = body.username.trim();
    if (!/^[\p{L}\p{N}_. -]{2,20}$/u.test(name)) throw new GameError("bad_username");
    const [taken] = await db.select().from(S.users).where(and(eq(S.users.username, name), ne(S.users.id, user.id)));
    if (taken) throw new GameError("username_taken", 409);
    set.username = name;
  }
  if (body.notify) set.notify = { ...user.notify, ...body.notify };
  // Season picks can change until the first matchday the manager plays locks.
  if (body.pichichiPick !== undefined || body.assistPick !== undefined) {
    const [snap] = await db.select().from(S.lineupSnapshots).where(eq(S.lineupSnapshots.userId, user.id)).limit(1);
    if (snap) throw new GameError("season_picks_locked", 423);
    if (body.pichichiPick !== undefined) set.pichichiPick = body.pichichiPick;
    if (body.assistPick !== undefined) set.assistPick = body.assistPick;
  }
  if (Object.keys(set).length) await db.update(S.users).set(set).where(eq(S.users.id, user.id));
  if (set.username && !user.username) await db.insert(S.activity).values({ kind: "join", userId: user.id, message: `${set.username} se une a la liga` });
  return { ok: true };
}, { needsUsername: false });

export const GET = handler(async ({ user }) => ({ id: user.id, email: user.email, username: user.username, isAdmin: user.isAdmin }), { needsUsername: false });
