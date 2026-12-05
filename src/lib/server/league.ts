import { randomInt, randomUUID } from "node:crypto";
import { and, eq, isNotNull } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema as S } from "@/lib/db";

/** Unambiguous alphabet: no 0/O, 1/I/L. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export class LeagueError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export const normCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");

async function freshCode(db: DB) {
  for (let i = 0; i < 20; i++) {
    const code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
    const [taken] = await db.select({ id: S.leagues.id }).from(S.leagues).where(eq(S.leagues.code, code));
    if (!taken) return code;
  }
  throw new LeagueError("code_space", 500);
}

/** Managers of a league (only those who finished sign-up). */
export function leagueMembers(db: DB, leagueId: string) {
  return db
    .select()
    .from(S.users)
    .where(and(eq(S.users.leagueId, leagueId), isNotNull(S.users.username)));
}

export async function leagueMemberIds(db: DB, leagueId: string) {
  return new Set((await leagueMembers(db, leagueId)).map((u) => u.id));
}

/** Players retired by a RETIRADA card in this league. `before` = only cards from earlier matchdays. */
export async function retiredIn(db: DB, leagueId: string, before?: number) {
  const rows = await db.select().from(S.leagueRetired).where(eq(S.leagueRetired.leagueId, leagueId));
  return new Set(rows.filter((r) => before === undefined || r.matchday < before).map((r) => r.playerId));
}

export async function createLeague(db: DB, userId: string, name: string) {
  const clean = name.trim().replace(/\s+/g, " ");
  if (clean.length < 2 || clean.length > 40) throw new LeagueError("league_name");
  const [u] = await db.select().from(S.users).where(eq(S.users.id, userId));
  if (u?.leagueId) throw new LeagueError("already_in_league", 409);
  const id = `lg_${randomUUID().slice(0, 12)}`;
  const code = await freshCode(db);
  await db.insert(S.leagues).values({ id, name: clean, code, createdBy: userId });
  await db.update(S.users).set({ leagueId: id, leagueAdmin: true }).where(eq(S.users.id, userId));
  await db.insert(S.activity).values({ kind: "join", leagueId: id, userId, message: `${u?.username ?? "Alguien"} crea la liga ${clean}` });
  return { id, name: clean, code };
}

export async function joinLeague(db: DB, userId: string, rawCode: string) {
  const code = normCode(rawCode);
  if (code.length !== 6) throw new LeagueError("league_code");
  const [lg] = await db.select().from(S.leagues).where(eq(S.leagues.code, code));
  if (!lg) throw new LeagueError("league_not_found", 404);
  const [u] = await db.select().from(S.users).where(eq(S.users.id, userId));
  if (u?.leagueId === lg.id) return lg;
  if (u?.leagueId) throw new LeagueError("already_in_league", 409);
  await db.update(S.users).set({ leagueId: lg.id, leagueAdmin: false }).where(eq(S.users.id, userId));
  await db.insert(S.activity).values({ kind: "join", leagueId: lg.id, userId, message: `${u?.username ?? "Alguien"} se une a la liga` });
  return lg;
}

export async function leagueInfo(db: DB, leagueId: string) {
  const [lg] = await db.select().from(S.leagues).where(eq(S.leagues.id, leagueId));
  if (!lg) throw new LeagueError("league_not_found", 404);
  const members = (await leagueMembers(db, leagueId))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((m) => ({ id: m.id, username: m.username!, admin: m.leagueAdmin, signingCards: m.signingCards, lastSeenAt: m.lastSeenAt }));
  return { id: lg.id, name: lg.name, code: lg.code, createdBy: lg.createdBy, members };
}

/** League-admin actions. Only touch members of the same league. */
export async function manageLeague(
  db: DB,
  admin: { id: string; leagueId: string | null; leagueAdmin: boolean },
  body: { action: "rename"; name: string } | { action: "newCode" } | { action: "admin"; userId: string; value: boolean } | { action: "signingCards"; userId: string; delta: number } | { action: "remove"; userId: string },
) {
  if (!admin.leagueId || !admin.leagueAdmin) throw new LeagueError("forbidden", 403);
  const lg = admin.leagueId;
  const member = async (id: string) => {
    const [m] = await db.select().from(S.users).where(and(eq(S.users.id, id), eq(S.users.leagueId, lg)));
    if (!m) throw new LeagueError("not_member", 404);
    return m;
  };
  switch (body.action) {
    case "rename": {
      const clean = body.name.trim().replace(/\s+/g, " ");
      if (clean.length < 2 || clean.length > 40) throw new LeagueError("league_name");
      await db.update(S.leagues).set({ name: clean }).where(eq(S.leagues.id, lg));
      return;
    }
    case "newCode":
      await db.update(S.leagues).set({ code: await freshCode(db) }).where(eq(S.leagues.id, lg));
      return;
    case "admin":
      await member(body.userId);
      if (body.userId === admin.id && !body.value) throw new LeagueError("last_admin");
      await db.update(S.users).set({ leagueAdmin: body.value }).where(eq(S.users.id, body.userId));
      return;
    case "signingCards": {
      const m = await member(body.userId);
      await db.update(S.users).set({ signingCards: Math.max(0, m.signingCards + Math.sign(body.delta)) }).where(eq(S.users.id, m.id));
      return;
    }
    case "remove": {
      if (body.userId === admin.id) throw new LeagueError("cant_remove_self");
      await member(body.userId);
      await db.update(S.users).set({ leagueId: null, leagueAdmin: false }).where(eq(S.users.id, body.userId));
      return;
    }
  }
}
