import { logout } from "@/lib/server/auth";
import { json } from "@/lib/server/http";

export async function POST() {
  await logout();
  return json({ ok: true });
}
