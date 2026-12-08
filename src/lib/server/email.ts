import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Email transport, first one configured wins:
 *  1. Gmail SMTP (GMAIL_USER + GMAIL_APP_PASSWORD): sends to anyone, ~500/day.
 *  2. Resend HTTP API (RESEND_API_KEY + EMAIL_FROM).
 *  3. Local dev: written to `.data/outbox/*.html` and logged.
 * Failures are logged with the provider's reason so they show in Vercel logs.
 */
export type Mail = { to: string; subject: string; html: string; text: string; headers?: Record<string, string> };

export function appUrl() {
  return (process.env.APP_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
}

// ── One-click unsubscribe (RFC 8058) ───────────────────────────────────────
// Gmail and others show an "Unsubscribe" button for mail with these headers and
// treat it as legit bulk mail instead of spam. The link is signed so nobody can
// switch off someone else's emails by guessing an id.

const unsubKey = () => process.env.CRON_SECRET ?? "dev-unsubscribe";
export function unsubToken(userId: string) {
  return createHmac("sha256", unsubKey()).update(`unsub:${userId}`).digest("base64url").slice(0, 32);
}
export function checkUnsubToken(userId: string, token: string) {
  const a = Buffer.from(unsubToken(userId)), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}
export function unsubUrl(userId: string) {
  return `${appUrl()}/api/unsubscribe?u=${encodeURIComponent(userId)}&t=${unsubToken(userId)}`;
}
export function unsubHeaders(userId: string): Record<string, string> {
  return { "List-Unsubscribe": `<${unsubUrl(userId)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

let gmail: import("nodemailer").Transporter | null = null;

async function sendGmail(m: Mail, user: string, pass: string) {
  if (!gmail) {
    const nodemailer = await import("nodemailer");
    gmail = nodemailer.createTransport({ service: "gmail", auth: { user, pass: pass.replace(/\s+/g, "") } });
  }
  const info = await gmail.sendMail({ from: { name: "Pachanga", address: user }, to: m.to, subject: m.subject, html: m.html, text: m.text, headers: m.headers });
  return { ok: true, id: info.messageId };
}

export async function sendMail(m: Mail): Promise<{ ok: boolean; id?: string; error?: string }> {
  const gUser = process.env.GMAIL_USER, gPass = process.env.GMAIL_APP_PASSWORD;
  if (gUser && gPass) {
    try {
      return await sendGmail(m, gUser, gPass);
    } catch (e) {
      console.error("[mail] gmail failed:", (e as Error).message);
      return { ok: false, error: (e as Error).message };
    }
  }
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.VERCEL) {
      console.error("[mail] no email provider configured");
      return { ok: false, error: "no provider" };
    }
    const dir = path.join(process.cwd(), ".data", "outbox");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${m.to.replace(/[^a-z0-9]/gi, "_")}.html`);
    await writeFile(file, `<!-- to: ${m.to} | ${m.subject} -->\n${m.html}`);
    console.log(`\n[mail] → ${m.to} · ${m.subject}\n${m.text}\n(${file})\n`);
    return { ok: true, id: "dev" };
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "Pachanga <onboarding@resend.dev>",
      to: [m.to],
      subject: m.subject,
      html: m.html,
      text: m.text,
      ...(m.headers ? { headers: m.headers } : {}),
    }),
  });
  if (!res.ok) {
    const error = `${res.status} ${await res.text()}`;
    console.error("[mail] resend failed:", error);
    return { ok: false, error };
  }
  const j = (await res.json()) as { id?: string };
  return { ok: true, id: j.id };
}

// ── Templates ───────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Email layout: dark, quiet, one accent. Tables + inline styles only, so it
 * renders in Gmail / Outlook / Apple Mail.
 */
export function layout(opts: { preheader: string; title: string; body: string; cta?: { label: string; href: string }; footer?: string; unsubscribe?: string }) {
  const cta = opts.cta
    ? `<tr><td style="padding:8px 32px 28px"><a href="${opts.cta.href}" style="display:inline-block;background:#e9ff70;color:#0b0f0c;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:12px">${esc(opts.cta.label)}</a></td></tr>`
    : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark light"><title>${esc(opts.title)}</title></head>
<body style="margin:0;background:#0b0f0c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#e8ece9">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0f0c;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#141a16;border:1px solid #26302a;border-radius:20px">
<tr><td style="padding:28px 32px 4px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#8a978f">Pachanga</td></tr>
<tr><td style="padding:6px 32px 8px;font-size:24px;line-height:1.25;font-weight:650;color:#ffffff">${esc(opts.title)}</td></tr>
<tr><td style="padding:8px 32px 20px;font-size:15px;line-height:1.6;color:#c9d2cc">${opts.body}</td></tr>
${cta}
</table>
<p style="max-width:520px;font-size:12px;line-height:1.5;color:#6b766f;margin:18px auto 0">${opts.footer ?? `Recibes esto porque juegas en Pachanga. <a href="${appUrl()}/ajustes" style="color:#8a978f">Elige qué avisos quieres</a>${opts.unsubscribe ? ` o <a href="${opts.unsubscribe}" style="color:#8a978f">date de baja de todos</a>` : ""}.`}</p>
</td></tr></table></body></html>`;
}

/**
 * Login code: deliberately plain. Light background, one short paragraph, the
 * code as text and one link. Heavy dark templates with big buttons look like
 * marketing to spam filters; this reads like a personal note.
 */
export function loginEmail(code: string, link: string): Mail & { to: "" } {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Tu código de Pachanga</title></head>
<body style="margin:0;padding:24px 16px;background:#ffffff;color:#1a1f1c;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.55">
<p style="margin:0 0 12px">Hola,</p>
<p style="margin:0 0 12px">Tu código para entrar en Pachanga es:</p>
<p style="margin:0 0 16px;font-size:28px;font-weight:700;letter-spacing:.2em;font-family:ui-monospace,Menlo,Consolas,monospace">${code}</p>
<p style="margin:0 0 12px">O <a href="${link}" style="color:#1f6f43">entra directamente desde aquí</a>.</p>
<p style="margin:0;color:#5c6660;font-size:13px">Caduca en 15 minutos y solo sirve una vez. Si no lo has pedido tú, ignora este correo.</p>
</body></html>`;
  return {
    to: "",
    subject: `Tu código de Pachanga: ${code}`,
    html,
    text: `Hola,

Tu código para entrar en Pachanga es: ${code}

O entra directamente: ${link}

Caduca en 15 minutos y solo sirve una vez. Si no lo has pedido tú, ignora este correo.`,
  };
}

export { esc };
