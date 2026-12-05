import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { handler } from "@/lib/server/http";
import { schema as S } from "@/lib/db";
import { GameError } from "@/lib/server/game";
import { notifyUsers, appUrl, esc } from "@/lib/server/notify";

/** Polling chat: ?after=<id> returns only newer messages; also the latest activity feed. */
export const GET = handler(async ({ db, req, user }) => {
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0);
  const mine = eq(S.chatMessages.leagueId, user.leagueId!);
  const messages = after
    ? await db.select().from(S.chatMessages).where(and(mine, gt(S.chatMessages.id, after))).orderBy(S.chatMessages.id).limit(100)
    : (await db.select().from(S.chatMessages).where(mine).orderBy(desc(S.chatMessages.id)).limit(60)).reverse();
  // League news plus app-wide news (schedule changes, phases).
  const activity = await db.select().from(S.activity).where(or(eq(S.activity.leagueId, user.leagueId!), isNull(S.activity.leagueId))).orderBy(desc(S.activity.id)).limit(30);
  return { messages, activity };
});

export const POST = handler<{ text: string }>(async ({ db, user, body }) => {
  const text = (body.text ?? "").trim().slice(0, 500);
  if (!text) throw new GameError("empty");
  const [m] = await db.insert(S.chatMessages).values({ userId: user.id, leagueId: user.leagueId, text }).returning();
  // @mentions get an email (if the person has chat notifications on).
  const names = [...text.matchAll(/@([\p{L}\p{N}_.-]{2,20})/gu)].map((x) => x[1].toLowerCase());
  if (names.length) {
    const us = await db.select().from(S.users).where(and(eq(S.users.leagueId, user.leagueId!), sql`lower(${S.users.username}) in ${names}`));
    await notifyUsers(db, {
      pref: "chat",
      // At most one mention email per person per hour, however chatty the chat gets.
      key: `mention:${Math.floor(Date.now() / 3_600_000)}`,
      userIds: us.filter((u) => u.id !== user.id).map((u) => u.id),
      build: () => ({
        subject: `${user.username} te ha mencionado`,
        title: `${user.username} te ha mencionado`,
        preheader: text.slice(0, 90),
        body: `<div style="padding:14px 16px;border-radius:14px;background:#1b231e;color:#fff">${esc(text)}</div>`,
        cta: { label: "Responder", href: `${appUrl()}/chat` },
      }),
    });
  }
  return m;
});
