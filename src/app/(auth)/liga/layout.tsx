import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";

/** Only for signed-in managers who haven't got a league yet. */
export default async function LigaGate({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/entrar");
  if (!user.username) redirect("/bienvenida");
  if (user.leagueId) redirect("/");
  return children;
}
