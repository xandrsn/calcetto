import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { appUrl, checkUnsubToken, esc } from "@/lib/server/email";
import type { NotifyPrefs } from "@/lib/db/schema";

/**
 * Unsubscribe from all notification emails (login codes still arrive).
 * POST: the mail client's one-click button (RFC 8058) or the form below.
 * GET: a confirmation page, so link scanners that open URLs don't unsubscribe anyone.
 */
const OFF: NotifyPrefs = { phases: false, results: false, attacks: false, schedule: false, chat: false };

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(title)} · Pachanga</title></head>
<body style="margin:0;padding:48px 20px;background:#0b0f0c;color:#e8ece9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6">
<main style="max-width:440px;margin:0 auto">
<p style="margin:0 0 6px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#8a978f">Pachanga</p>
<h1 style="margin:0 0 12px;font-size:24px;line-height:1.25;color:#fff">${esc(title)}</h1>
${body}
</main></body></html>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

const btn = "display:inline-block;background:#e9ff70;color:#0b0f0c;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border:0;border-radius:12px;cursor:pointer;font-family:inherit";
const link = "color:#c9d2cc";

function params(req: Request) {
  const q = new URL(req.url).searchParams;
  const u = q.get("u") ?? "", t = q.get("t") ?? "";
  return u && t && checkUnsubToken(u, t) ? { u, t } : null;
}

const bad = () => page("Enlace no válido", `<p style="color:#c9d2cc">Este enlace no funciona. Puedes cambiar tus avisos desde <a href="${appUrl()}/ajustes" style="${link}">Ajustes</a>.</p>`, 400);

export async function GET(req: Request) {
  const p = params(req);
  if (!p) return bad();
  return page(
    "¿Dejar de recibir avisos?",
    `<p style="color:#c9d2cc;margin:0 0 20px">Dejarás de recibir todos los correos de avisos (jornadas, resultados, menciones…). El código para entrar te seguirá llegando.</p>
<form method="post" action="/api/unsubscribe?u=${encodeURIComponent(p.u)}&t=${encodeURIComponent(p.t)}"><button type="submit" style="${btn}">Darme de baja</button></form>
<p style="color:#8a978f;font-size:13px;margin-top:20px">¿Solo quieres algunos? Elígelos en <a href="${appUrl()}/ajustes" style="${link}">Ajustes</a>.</p>`,
  );
}

export async function POST(req: Request) {
  const p = params(req);
  if (!p) return bad();
  const db = await getDb();
  await db.update(schema.users).set({ notify: OFF }).where(eq(schema.users.id, p.u));
  return page(
    "Listo, no más avisos",
    `<p style="color:#c9d2cc">No te enviaremos más correos de avisos. Si cambias de idea, actívalos de nuevo en <a href="${appUrl()}/ajustes" style="${link}">Ajustes</a>.</p>`,
  );
}
