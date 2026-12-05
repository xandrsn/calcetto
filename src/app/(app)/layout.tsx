import { redirect } from "next/navigation";
import { currentUser } from "@/lib/server/auth";
import { StoreProvider } from "@/lib/client/store";
import { Shell } from "@/components/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  if (!user) redirect("/entrar");
  if (!user.username) redirect("/bienvenida");
  if (!user.leagueId) redirect("/liga");
  return (
    <StoreProvider>
      <Shell>{children}</Shell>
    </StoreProvider>
  );
}
