import { eq, inArray } from "drizzle-orm";
import type { DB } from "@/lib/db";
import { schema } from "@/lib/db";
import { DEFAULT_NOTIFY, type NotifyPrefs } from "@/lib/db/schema";
import { appUrl, layout, sendMail, esc, unsubHeaders, unsubUrl } from "./email";

const { users, emailLog } = schema;

type U = typeof users.$inferSelect;

/**
 * Send one email per user, at most once per `key` (cron runs are idempotent),
 * only to users who have `pref` switched on and have finished onboarding.
 */
export async function notifyUsers(
  db: DB,
  opts: {
    pref: keyof NotifyPrefs;
    key: string; // dedupe key; the user id is appended
    userIds?: string[];
    build: (u: U) => { subject: string; title: string; preheader: string; body: string; cta?: { label: string; href: string } } | null;
  },
) {
  const list = opts.userIds
    ? opts.userIds.length
      ? await db.select().from(users).where(inArray(users.id, opts.userIds))
      : []
    : await db.select().from(users);
  let sent = 0;
  for (const u of list) {
    if (!u.username || !u.leagueId) continue;
    if (!(u.notify?.[opts.pref] ?? DEFAULT_NOTIFY[opts.pref])) continue;
    const key = `${opts.key}:${u.id}`;
    const [dup] = await db.select().from(emailLog).where(eq(emailLog.key, key));
    if (dup) continue;
    const m = opts.build(u);
    if (!m) continue;
    // Claim the key first so a concurrent run can't double-send.
    const claimed = await db.insert(emailLog).values({ key, userId: u.id, kind: opts.pref }).onConflictDoNothing().returning();
    if (!claimed.length) continue;
    const res = await sendMail({
      to: u.email,
      subject: m.subject,
      html: layout({ preheader: m.preheader, title: m.title, body: m.body, cta: m.cta, unsubscribe: unsubUrl(u.id) }),
      text: `${m.title}\n\n${m.body.replace(/<[^>]+>/g, "")}\n\n${m.cta?.href ?? appUrl()}\n\n—\nElige qué avisos quieres: ${appUrl()}/ajustes\nDarte de baja de todos: ${unsubUrl(u.id)}`,
      headers: unsubHeaders(u.id),
    });
    if (!res.ok) {
      await db.delete(emailLog).where(eq(emailLog.key, key)); // retry next tick
      console.error(`[mail] ${u.email}: ${res.error}`);
    } else sent++;
  }
  return sent;
}

const tz = "Europe/Madrid";
export function fmtWhen(d: Date | null | undefined) {
  if (!d) return "sin fecha";
  return new Intl.DateTimeFormat("es-ES", { timeZone: tz, weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(d);
}

export function rows(items: [string, string][]) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:10px 0;border-top:1px solid #26302a">${items
    .map(([a, b]) => `<tr><td style="padding:9px 0;border-bottom:1px solid #26302a;color:#c9d2cc">${esc(a)}</td><td align="right" style="padding:9px 0;border-bottom:1px solid #26302a;color:#ffffff;font-weight:600">${esc(b)}</td></tr>`)
    .join("")}</table>`;
}

export { appUrl, esc };
