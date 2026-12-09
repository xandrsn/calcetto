"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Player, PlayerInsights } from "@/lib/client/types";
import { PlayerHero, PlayerStats } from "@/components/player-stats";
import { PlayerRow, SearchBar, usePlayerSearch } from "@/components/player-list";
import { Crest, PlayerAvatar } from "@/components/player";
import { Glass, Page, SectionTitle, Sheet, Skeleton } from "@/components/ui";

const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("es-ES");
const ease = [0.23, 1, 0.32, 1] as const;
let memo: PlayerInsights | null = null;

/** Three little bars, oldest to newest: is it going up or down. */
function Spark({ seq, tone = "fg" }: { seq: (number | null)[]; tone?: "fg" | "accent" }) {
  const max = Math.max(1, ...seq.map((v) => Math.abs(v ?? 0)));
  return (
    <span className="inline-flex items-end gap-[3px] h-4" aria-hidden>
      {seq.map((v, i) => (
        <motion.span
          key={i}
          initial={{ height: 2 }}
          animate={{ height: v == null ? 2 : Math.max(2, (Math.abs(v) / max) * 16) }}
          transition={{ delay: 0.1 + i * 0.05, duration: 0.4, ease }}
          className={clsx("w-[5px] rounded-[2px]", v == null ? "bg-white/10" : (v ?? 0) < 0 ? "bg-bad" : tone === "accent" && i === seq.length - 1 ? "bg-accent" : "bg-fg/55")}
        />
      ))}
    </span>
  );
}

export default function Jugadores() {
  const { players, teams, state } = useStore();
  const [data, setData] = useState<PlayerInsights | null>(memo);
  const [sel, setSel] = useState<Player | null>(null);
  const [shown, setShown] = useState(30);
  const pool = useMemo(() => [...players.values()], [players]);
  const s = usePlayerSearch(pool);
  useEffect(() => {
    api<PlayerInsights>("/api/players/insights")
      .then((d) => {
        memo = d;
        setData(d);
      })
      .catch(() => {});
  }, []);
  const mine = new Set(state?.squad.map((x) => x.playerId));
  const meId = state?.me?.id;

  return (
    <Page className="flex flex-col gap-8">
      <div>
        <p className="text-sm text-muted">{data?.lastMatchday ? `Hasta la jornada ${data.lastMatchday}` : "Temporada 25/26"}</p>
        <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">Jugadores</h1>
      </div>

      {/* on a roll */}
      <section>
        <SectionTitle>En racha</SectionTitle>
        <p className="text-sm text-muted -mt-2 mb-3">Puntos en las tres últimas jornadas.</p>
        {data ? (
          data.onFire.length ? (
            <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-3 overflow-x-auto no-scrollbar snap-x pb-1">
              {data.onFire.map((h, i) => {
                const p = players.get(h.playerId);
                if (!p) return null;
                const t = teams.get(p.teamId);
                return (
                  <motion.button
                    key={h.playerId}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.04, duration: 0.3, ease }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => setSel(p)}
                    className="snap-start shrink-0 w-[148px] rounded-[18px] overflow-hidden text-left glass hover:bg-white/[0.06] transition-colors"
                  >
                    <div className="relative h-[112px]" style={{ background: `radial-gradient(100% 100% at 50% 0%, #${t?.color ?? "333"}55, transparent 75%)` }}>
                      {p.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.photoUrl.replace(/width=\d+/, "width=320")} alt="" loading="lazy" className="absolute inset-x-0 bottom-0 mx-auto h-full object-cover object-[50%_15%] [mask-image:linear-gradient(to_top,transparent,black_30%)]" />
                      ) : (
                        <span className="absolute inset-0 grid place-items-center"><PlayerAvatar player={p} team={t} size={64} /></span>
                      )}
                      <span className="absolute left-2.5 top-2.5 font-display text-[13px] font-bold tabular text-fg/70">{i + 1}</span>
                      {mine.has(p.id) && <span className="absolute right-2.5 top-2.5 rounded-full bg-accent text-accent-ink text-[10px] font-semibold px-1.5 py-0.5">Tuyo</span>}
                    </div>
                    <div className="px-3 pb-3 pt-1.5">
                      <p className="flex items-center gap-1.5 font-semibold text-[14px] leading-tight">
                        <Crest team={t} size={14} />
                        <span className="truncate">{p.shortName}</span>
                      </p>
                      <div className="mt-2 flex items-end justify-between">
                        <span className="font-display text-[24px] font-bold tabular leading-none">{one(h.points)}</span>
                        <Spark seq={h.seq} tone="accent" />
                      </div>
                      <p className="mt-1.5 text-[11px] text-muted tabular">{h.goals} G · {h.assists} A</p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted">Aún no hay partidos suficientes.</p>
          )
        ) : (
          <div className="flex gap-3 overflow-hidden"><Skeleton className="h-[200px] w-[148px] shrink-0" /><Skeleton className="h-[200px] w-[148px] shrink-0" /><Skeleton className="h-[200px] w-[148px] shrink-0" /></div>
        )}
      </section>

      <div className="grid lg:grid-cols-2 gap-4">
        {/* best of the last matchday */}
        <Glass className="p-5">
          <SectionTitle>{data?.lastMatchday ? `Lo mejor de la jornada ${data.lastMatchday}` : "Lo mejor de la jornada"}</SectionTitle>
          {data ? (
            <ol>
              {data.best.map((b, i) => {
                const p = players.get(b.playerId);
                if (!p) return null;
                return (
                  <li key={b.playerId}>
                    <button onClick={() => setSel(p)} className="group w-full grid grid-cols-[18px_auto_1fr_auto] items-center gap-3 py-2 border-t border-line first:border-0 text-left">
                      <span className="text-sm text-faint tabular text-right">{i + 1}</span>
                      <PlayerAvatar player={p} team={teams.get(p.teamId)} size={32} />
                      <span className="min-w-0">
                        <span className={clsx("block text-[14px] font-semibold truncate group-hover:text-fg", mine.has(p.id) ? "text-accent" : "")}>{p.shortName}</span>
                        <span className="block text-[11px] text-muted tabular">{[b.goals ? `${b.goals} G` : "", b.assists ? `${b.assists} A` : ""].filter(Boolean).join(" · ") || teams.get(p.teamId)?.short}</span>
                      </span>
                      <span className="font-display text-[18px] font-semibold tabular">{one(b.points)}</span>
                    </button>
                  </li>
                );
              })}
              {!data.best.length && <p className="text-sm text-muted">Sin datos todavía.</p>}
            </ol>
          ) : (
            <Skeleton className="h-[320px]" />
          )}
        </Glass>

        {/* coaches in form */}
        <Glass className="p-5">
          <SectionTitle action={<Link href="/clasificacion" className="text-sm text-muted hover:text-fg transition-colors">Clasificación</Link>}>Entrenadores en forma</SectionTitle>
          <p className="text-sm text-muted -mt-2 mb-2">Tu liga en las tres últimas jornadas{data?.coachMatchdays.length ? ` (${data.coachMatchdays.map((n) => `J${n}`).join(", ")})` : ""}.</p>
          {data ? (
            data.coaches.length ? (
              <ol>
                {data.coaches.map((c, i) => (
                  <li key={c.userId}>
                    <Link href={c.userId === meId ? "/historial" : `/rival/${c.userId}`} className="grid grid-cols-[18px_1fr_auto_auto] items-center gap-3 py-2.5 border-t border-line first:border-0 hover:text-fg">
                      <span className="text-sm text-faint tabular text-right">{i + 1}</span>
                      <span className={clsx("truncate font-semibold text-[14px]", c.userId === meId && "text-accent")}>{c.username}{c.userId === meId && <span className="text-muted font-normal"> · tú</span>}</span>
                      <Spark seq={c.seq} />
                      <span className="w-12 text-right font-display text-[18px] font-semibold tabular">{one(c.recent)}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">Cuando se cierre la primera jornada verás aquí quién va mejor.</p>
            )
          ) : (
            <Skeleton className="h-[240px]" />
          )}
        </Glass>
      </div>

      {/* everyone */}
      <section>
        <SectionTitle>Todos</SectionTitle>
        <SearchBar s={s} />
        <div className="mt-2 flex flex-col gap-0.5">
          {s.list.slice(0, shown).map((p) => (
            <PlayerRow key={p.id} p={p} onClick={() => setSel(p)} />
          ))}
        </div>
        {s.list.length > shown && (
          <button onClick={() => setShown((n) => n + 40)} className="mt-3 w-full h-11 rounded-xl text-sm text-muted hover:text-fg hover:bg-white/[0.04] transition-colors">
            Ver más ({s.list.length - shown})
          </button>
        )}
      </section>

      <Sheet open={!!sel} onClose={() => setSel(null)}>
        {sel && (
          <div className="pt-2 pb-2">
            <PlayerHero player={sel} />
            <PlayerStats player={sel} />
            {sel.photoCredit && <p className="text-[11px] text-faint mt-4">Foto: {sel.photoCredit.replace("Wikimedia Commons: ", "Wikimedia Commons · ")}</p>}
          </div>
        )}
      </Sheet>
    </Page>
  );
}
