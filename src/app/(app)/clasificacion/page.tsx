"use client";

import clsx from "clsx";
import Link from "next/link";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { fmtPts } from "@/lib/client/format";
import { Glass, Page, Segmented, Skeleton, spring } from "@/components/ui";
import { Crest } from "@/components/player";

type Row = { userId: string; username: string; matchdays: number; season: number; total: number };
type MdScore = { userId: string; matchday: number; squad: number; bets: number; quiniela: number; cards: number; ffp: number; total: number };
type Liga = { team: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number; gd: number; form: ("W" | "D" | "L")[] };

export default function Clasificacion() {
  const { state, teams } = useStore();
  const [tab, setTab] = useState<"pena" | "liga">("pena");
  const [data, setData] = useState<{ table: Row[]; perMd: MdScore[]; liga: Liga[] } | null>(null);
  useEffect(() => {
    api<{ table: Row[]; perMd: MdScore[]; liga: Liga[] }>("/api/standings").then(setData).catch(() => {});
  }, []);
  const lastMd = data ? Math.max(0, ...data.perMd.map((m) => m.matchday)) : 0;

  return (
    <Page className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-[44px] leading-[0.9] font-semibold uppercase">Clasificación</h1>
        <Segmented layoutId="clas-tab" value={tab} onChange={setTab} options={[{ value: "pena", label: "La peña" }, { value: "liga", label: "LaLiga" }]} />
      </div>
      {!data ? <Skeleton className="h-[60dvh]" /> : tab === "pena" ? (
        <div className="flex flex-col gap-2.5">
          {data.table.map((r, i) => {
            const mine = r.userId === state?.me?.id;
            const md = data.perMd.filter((m) => m.userId === r.userId);
            const last = md.find((m) => m.matchday === lastMd);
            const sum = (k: keyof MdScore) => md.reduce((s, m) => s + (m[k] as number), 0);
            const max = Math.max(1, data.table[0]?.total ?? 1);
            return (
              <motion.div key={r.userId} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0, transition: { delay: i * 0.04 } }} transition={spring}>
                <Link href={`/rival/${r.userId}`}>
                  <Glass className={clsx("p-4 hover:bg-white/[0.06] transition-colors", mine && "ring-1 ring-accent/40")}>
                    <div className="flex items-center gap-3">
                      <span className={clsx("w-8 font-display text-3xl font-semibold tabular", i === 0 ? "text-gold" : "text-muted")}>{i + 1}</span>
                      <span className="flex-1 min-w-0">
                        <span className="block font-semibold truncate">{r.username}{mine && <span className="text-accent"> · tú</span>}</span>
                        <span className="block text-xs text-muted mt-0.5">{last ? `J${lastMd}: ${fmtPts(last.total)}` : "Sin jornadas"}{r.season ? ` · temporada +${fmtPts(r.season)}` : ""}</span>
                      </span>
                      <span className="font-display text-3xl font-semibold tabular">{fmtPts(r.total)}</span>
                    </div>
                    <div className="mt-3 h-1.5 rounded-full bg-white/[0.06] overflow-hidden flex">
                      {(["squad", "quiniela", "bets", "cards"] as const).map((k, j) => (
                        <motion.span key={k} initial={{ width: 0 }} animate={{ width: `${Math.max(0, (sum(k) / max) * 100)}%` }} transition={{ ...spring, delay: 0.1 + j * 0.05 }} className={["bg-accent", "bg-info", "bg-gold", "bg-good"][j]} />
                      ))}
                    </div>
                  </Glass>
                </Link>
              </motion.div>
            );
          })}
          <div className="flex flex-wrap gap-4 text-xs text-muted px-1 mt-1">
            {[["bg-accent", "Equipo"], ["bg-info", "Quiniela"], ["bg-gold", "Apuestas"], ["bg-good", "Cartas"]].map(([c, l]) => (
              <span key={l} className="flex items-center gap-1.5"><span className={clsx("size-2 rounded-full", c)} />{l}</span>
            ))}
          </div>
        </div>
      ) : (
        <Glass className="p-2 sm:p-3 overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead>
              <tr className="text-[11px] uppercase tracking-wider text-muted">
                <th className="text-left font-medium p-2" colSpan={2}>Equipo</th>
                <th className="font-medium p-2">PJ</th><th className="font-medium p-2 hidden sm:table-cell">G</th><th className="font-medium p-2 hidden sm:table-cell">E</th><th className="font-medium p-2 hidden sm:table-cell">P</th>
                <th className="font-medium p-2">DG</th><th className="font-medium p-2 hidden md:table-cell">Forma</th><th className="font-medium p-2 text-right">Pts</th>
              </tr>
            </thead>
            <tbody>
              {data.liga.map((r, i) => {
                const t = teams.get(r.team);
                return (
                  <tr key={r.team} className="border-t border-line">
                    <td className={clsx("p-2 w-8 font-display text-lg font-semibold", i < 4 ? "text-info" : i >= 17 ? "text-bad" : "text-muted")}>{i + 1}</td>
                    <td className="p-2"><span className="flex items-center gap-2.5"><Crest team={t} size={22} /><span className="font-medium truncate">{t?.name}</span></span></td>
                    <td className="p-2 text-center">{r.p}</td><td className="p-2 text-center hidden sm:table-cell">{r.w}</td><td className="p-2 text-center hidden sm:table-cell">{r.d}</td><td className="p-2 text-center hidden sm:table-cell">{r.l}</td>
                    <td className="p-2 text-center">{r.gd > 0 ? `+${r.gd}` : r.gd}</td>
                    <td className="p-2 hidden md:table-cell"><span className="flex gap-1 justify-center">{r.form.map((f, k) => <span key={k} className={clsx("size-2 rounded-full", f === "W" ? "bg-good" : f === "D" ? "bg-white/35" : "bg-bad")} />)}</span></td>
                    <td className="p-2 text-right font-display text-lg font-semibold">{r.pts}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Glass>
      )}
    </Page>
  );
}
