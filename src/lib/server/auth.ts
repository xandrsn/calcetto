import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { getDb, schema as S } from "@/lib/db";
import { appUrl, loginEmail, sendMail } from "./email";

/**
 * Passwordless email sign-in: a 6-digit code and a one-tap link in the same
 * email (the code works when the link opens in another browser, e.g. a phone
 * mail app). First sign-in creates the account; the username comes next.
 */

const COOKIE = "calcetto_session";
const SESSION_DAYS = 90;
const CODE_MINUTES = 15;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const normEmail = (e: string) => e.trim().toLowerCase();
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

export class AuthError extends Error {
  constructor(public code: string, public status = 400) {
    super(code);
  }
}

export async function startLogin(rawEmail: string, invite?: string) {
  const email = normEmail(rawEmail);
  if (!isEmail(email)) throw new AuthError("invalid_email");
  const db = await getDb();
  const [existing] = await db.select().from(S.users).where(eq(S.users.email, email));
  const gate = process.env.INVITE_CODE;
  if (!existing && gate && (invite ?? "").trim().toLowerCase() !== gate.toLowerCase()) throw new AuthError("invite_required", 403);

  const hourAgo = new Date(Date.now() - 3_600_000);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(S.loginCodes)
    .where(and(eq(S.loginCodes.email, email), gt(S.loginCodes.createdAt, hourAgo)));
  if (n >= 6) throw new AuthError("too_many_requests", 429);

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const token = randomBytes(32).toString("base64url");
  await db.insert(S.loginCodes).values({
    id: randomUUID(),
    email,
    codeHash: sha(`${email}:${code}`),
    linkHash: sha(token),
    expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
  });
  const m = loginEmail(code, `${appUrl()}/api/auth/link?t=${token}`);
  const res = await sendMail({ ...m, to: email });
  if (!res.ok) throw new AuthError("email_failed", 502);
  return { isNew: !existing };
}

async function consume(row: typeof S.loginCodes.$inferSelect) {
  const db = await getDb();
  const used = await db
    .update(S.loginCodes)
    .set({ usedAt: new Date() })
    .where(and(eq(S.loginCodes.id, row.id), isNull(S.loginCodes.usedAt)))
    .returning();
  if (!used.length) throw new AuthError("code_used");
  const user = await getOrCreateUser(row.email);
  await createSession(user.id);
  return user;
}

export async function verifyCode(rawEmail: string, code: string) {
  const email = normEmail(rawEmail);
  const db = await getDb();
  const [row] = await db
    .select()
    .from(S.loginCodes)
    .where(and(eq(S.loginCodes.email, email), isNull(S.loginCodes.usedAt), gt(S.loginCodes.expiresAt, new Date())))
    .orderBy(desc(S.loginCodes.createdAt))
    .limit(1);
  if (!row) throw new AuthError("code_expired");
  if (row.attempts >= 5) throw new AuthError("too_many_attempts", 429);
  await db.update(S.loginCodes).set({ attempts: row.attempts + 1 }).where(eq(S.loginCodes.id, row.id));
  const a = Buffer.from(sha(`${email}:${code.replace(/\D/g, "")}`));
  const b = Buffer.from(row.codeHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new AuthError("wrong_code");
  return consume(row);
}

export async function verifyLink(token: string) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(S.loginCodes)
    .where(and(eq(S.loginCodes.linkHash, sha(token)), isNull(S.loginCodes.usedAt), gt(S.loginCodes.expiresAt, new Date())));
  if (!row) throw new AuthError("link_expired");
  return consume(row);
}

async function getOrCreateUser(email: string) {
  const db = await getDb();
  const [u] = await db.select().from(S.users).where(eq(S.users.email, email));
  if (u) return u;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(S.users).where(sql`${S.users.email} not like '%@calcetto.local'`);
  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map(normEmail).filter(Boolean);
  const [created] = await db
    .insert(S.users)
    .values({ id: randomUUID(), email, isAdmin: n === 0 || admins.includes(email) })
    .onConflictDoNothing()
    .returning();
  return created ?? (await db.select().from(S.users).where(eq(S.users.email, email)))[0];
}

async function createSession(userId: string) {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(S.sessions).values({ id: sha(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export type SessionUser = typeof S.users.$inferSelect;

export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [s] = await db.select().from(S.sessions).where(and(eq(S.sessions.id, sha(token)), gt(S.sessions.expiresAt, new Date())));
  if (!s) return null;
  const [u] = await db.select().from(S.users).where(eq(S.users.id, s.userId));
  if (!u) return null;
  if (!u.lastSeenAt || Date.now() - u.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(S.users).set({ lastSeenAt: new Date() }).where(eq(S.users.id, u.id));
  }
  return u;
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) {
    const db = await getDb();
    await db.delete(S.sessions).where(eq(S.sessions.id, sha(token)));
  }
  jar.delete(COOKIE);
}

/** Local testing only: "aaa" as the email signs in as an admin of a fake league. */
export const devLoginEnabled = () => process.env.NODE_ENV !== "production" && !process.env.VERCEL;

export async function devLogin() {
  if (!devLoginEnabled()) throw new AuthError("invalid_email");
  const db = await getDb();
  const leagueId = "lg_dev";
  const [lg] = await db.select().from(S.leagues).where(eq(S.leagues.id, leagueId));
  if (!lg) await db.insert(S.leagues).values({ id: leagueId, name: "Liga de pruebas", code: "PRUEBA" });
  const email = "aaa@calcetto.local";
  let [u] = await db.select().from(S.users).where(eq(S.users.email, email));
  if (!u) {
    [u] = await db.insert(S.users).values({ id: randomUUID(), email, username: "aaa", isAdmin: true, leagueId, leagueAdmin: true }).returning();
    if (!lg) await db.update(S.leagues).set({ createdBy: u.id }).where(eq(S.leagues.id, leagueId));
  } else if (!u.leagueId) {
    await db.update(S.users).set({ leagueId, leagueAdmin: true, isAdmin: true }).where(eq(S.users.id, u.id));
  }
  // Rivals: copies of the seeded demo managers' squads, living only in this league.
  const rivals = await db.select().from(S.users).where(sql`${S.users.email} like 'demo%@calcetto.local'`);
  const names = ["Nacho", "Sara", "Bea", "Rubén", "Álex"];
  for (const [i, d] of rivals.entries()) {
    const cloneEmail = d.email.replace("demo", "dev");
    const [have] = await db.select().from(S.users).where(eq(S.users.email, cloneEmail));
    if (have) continue;
    const id = randomUUID();
    await db.insert(S.users).values({ id, email: cloneEmail, username: names[i % names.length] + (i >= names.length ? i : ""), formation: d.formation, leagueId });
    const squad = await db.select().from(S.squadPlayers).where(eq(S.squadPlayers.userId, d.id));
    if (squad.length) await db.insert(S.squadPlayers).values(squad.map((r) => ({ ...r, userId: id })));
  }
  await createSession(u.id);
}
