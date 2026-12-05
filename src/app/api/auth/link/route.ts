import { NextResponse } from "next/server";
import { verifyLink } from "@/lib/server/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    const u = await verifyLink(url.searchParams.get("t") ?? "");
    return NextResponse.redirect(new URL(!u.username ? "/bienvenida" : !u.leagueId ? "/liga" : "/", url));
  } catch {
    return NextResponse.redirect(new URL("/entrar?e=link", url));
  }
}
