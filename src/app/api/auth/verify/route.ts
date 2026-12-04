import { AuthError, verifyCode } from "@/lib/server/auth";
import { json } from "@/lib/server/http";

export async function POST(req: Request) {
  try {
    const { email, code } = (await req.json()) as { email?: string; code?: string };
    const u = await verifyCode(email ?? "", code ?? "");
    return json({ ok: true, needsUsername: !u.username });
  } catch (e) {
    if (e instanceof AuthError) return json({ error: e.code }, e.status);
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
}
