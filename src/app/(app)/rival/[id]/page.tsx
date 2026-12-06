"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Player } from "@/lib/client/types";
import { POSITIONS } from "@/lib/game/rules";
import { CARDS } from "@/lib/game/cards";
import { fmtPts } from "@/lib/client/format";
import { Glass, Page, Pill, SectionTitle, Skeleton } from "@/components/ui";
import { Pitch } from "@/components/pitch";

type R = {
  user: { id: string; username: string; formation: string; pichichiPick: string | null; assistPick: string | null };
  squad: { playerId: string; starter: boolean }[];
  liveLineup: { starters: string[]; bench: string[]; captain: string | null } | null;
  liveCaptain: string | null;
  scores: { matchday: number; squad: number; quiniela: number; bets: number; cards: number; ffp: number; total: number }[];
  cards: { id: number; type: string; targetUserId: string | null; outcome: string | null }[];
  live: number | null;
};

export default function Rival({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { players, state } = useStore();
  const [r, setR] = useState<R | null>(null);
  useEffect(() => {
    api<R>(`/api/users/${id}`).then(setR).catch(() => {});
  }, [id]);
  if (!r || !players.size) return <Skeleton className="h-[70dvh]" />;
  const starters = (r.liveLineup?.starters ?? r.squad.filter((s) => s.starter).map((s) => s.playerId)).map((x) => players.get(x)).filter(Boolean) as Player[];
  const bench = (r.liveLineup?.bench ?? r.squad.filter((s) => !s.starter).map((s) => s.playerId)).map((x) => players.get(x)).filter(Boolean) as Player[];
  const rows = POSITIONS.map((p) => starters.filter((x) => x.position === p).map((player) => ({ player, captain: player.id === r.liveCaptain })));
  const names = new Map((state?.users ?? []).map((u) => [u.id, u.username]));

  return (
    <Page className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-muted">{r.liveLineup ? `Alineación J${r.live}` : "Plantilla actual"}</p>
        <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">{r.user.username}</h1>
      </div>
      {starters.length ? <Pitch rows={rows} layoutPrefix="rv" /> : <Glass className="p-6 text-muted">Aún no ha elegido plantilla.</Glass>}
      {bench.length > 0 && <p className="text-sm text-muted -mt-2">Banquillo: {bench.map((b) => b.shortName).join(" · ")}</p>}
      {r.cards.length > 0 && (
        <section>
          <SectionTitle>Cartas de la jornada</SectionTitle>
          <div className="flex flex-wrap gap-2">{r.cards.map((c) => <Pill key={c.id} tone={c.outcome === "applied" ? "accent" : "neutral"}>{CARDS[c.type]?.name}{c.targetUserId ? ` → ${names.get(c.targetUserId)}` : ""}</Pill>)}</div>
        </section>
      )}
      <section>
        <SectionTitle action={<Link href={`/historial?u=${r.user.id}`} className="text-sm text-muted hover:text-fg transition-colors">Historial</Link>}>Jornadas</SectionTitle>
        <Glass className="p-2">
          {r.scores.length === 0 && <p className="p-3 text-sm text-muted">Sin jornadas puntuadas todavía.</p>}
          {r.scores.map((s) => (
            <Link key={s.matchday} href={`/historial?u=${r.user.id}&j=${s.matchday}`} className="flex items-center gap-3 p-2.5 border-b border-line last:border-0 text-sm hover:bg-white/[0.03] rounded-lg transition-colors">
              <span className="w-10 font-display text-lg font-semibold text-muted">J{s.matchday}</span>
              <span className="flex-1 text-muted tabular truncate">Equipo {fmtPts(s.squad)} · Quiniela {fmtPts(s.quiniela)} · Apuestas {fmtPts(s.bets)} · Cartas {fmtPts(s.cards + s.ffp)}</span>
              <span className="font-display text-xl font-semibold tabular">{fmtPts(s.total)}</span>
            </Link>
          ))}
        </Glass>
      </section>
    </Page>
  );
}
