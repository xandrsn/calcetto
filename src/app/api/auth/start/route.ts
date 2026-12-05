import { AuthError, devLogin, devLoginEnabled, startLogin } from "@/lib/server/auth";
import { json } from "@/lib/server/http";

export async function POST(req: Request) {
  try {
    const { email, invite } = (await req.json()) as { email?: string; invite?: string };
    if (devLoginEnabled() && email?.trim().toLowerCase() === "aaa") {
      await devLogin();
      return json({ dev: true });
    }
    return json(await startLogin(email ?? "", invite));
  } catch (e) {
    if (e instanceof AuthError) return json({ error: e.code }, e.status);
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
}
