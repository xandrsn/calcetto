"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Player, PlayerDetail } from "@/lib/client/types";
import { POSITION_LABEL, type Position } from "@/lib/game/rules";
import { Crest } from "./player";

// Fetched once per player per session: opening a sheet twice is instant.
const memo = new Map<string, PlayerDetail>();

const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString("es-ES");
const dayMonth = (d?: string | null) => (d ? new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "short" }).replace(".", "") : "");

/** The numbers that say the most about each position. */
function keyNumbers(pos: Player["position"], t: PlayerDetail["totals"]): [string, string, string?][] {
  const perGame = (n: number) => (t.apps ? one(n / t.apps) : "–");
  switch (pos) {
    case "GK":
      return [["Porterías a 0", String(t.cleanSheets)], ["Paradas", String(t.saves), `${perGame(t.saves)} por partido`], ["Encajados", String(t.conceded), `${perGame(t.conceded)} por partido`], ["Penaltis parados", String(t.pensSaved)]];
    case "DEF":
      return [["Porterías a 0", String(t.cleanSheets)], ["Goles", String(t.goals)], ["Asistencias", String(t.assists)], ["Tarjetas", `${t.yellow}·${t.red}`, "amarillas · rojas"]];
    case "MID":
      return [["Goles", String(t.goals)], ["Asistencias", String(t.assists)], ["Titular", `${t.starts}/${t.apps}`, "60 min o más"], ["Tarjetas", `${t.yellow}·${t.red}`, "amarillas · rojas"]];
    default:
      return [["Goles", String(t.goals)], ["Asistencias", String(t.assists)], ["Tiros", String(t.shots), `${perGame(t.shots)} por partido`], ["Min. por gol", t.goals ? String(Math.round(t.minutes / t.goals)) : "–"]];
  }
}

/** Season card for one player: total, average and form, position numbers, last five games. */
export function PlayerStats({ player }: { player: Player }) {
  const { teams } = useStore();
  const [data, setData] = useState<PlayerDetail | null>(memo.get(player.id) ?? null);
  useEffect(() => {
    let alive = true;
    api<PlayerDetail>(`/api/players/${player.id}`)
      .then((d) => {
        memo.set(player.id, d);
        if (alive) setData(d);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [player.id]);

  const d = data?.id === player.id ? data : null;
  if (!d) {
    return (
      <div className="mt-4 flex flex-col gap-3" aria-busy>
        <div className="h-[84px] rounded-2xl bg-white/[0.045] animate-pulse" />
        <div className="h-[72px] rounded-2xl bg-white/[0.045] animate-pulse" />
        <div className="h-[180px] rounded-2xl bg-white/[0.045] animate-pulse" />
      </div>
    );
  }
  const t = d.totals;
  const max = Math.max(4, ...d.last5.map((g) => Math.abs(g.points ?? 0)));
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }} className="mt-4 flex flex-col gap-4">
      {/* headline numbers */}
      <div className="flex items-end gap-5 rounded-2xl bg-white/[0.05] px-4 py-3.5">
        <div>
          <p className="text-[11px] text-muted">Puntos</p>
          <p className="font-display text-[38px] leading-none font-bold mt-1">{one(t.points)}</p>
        </div>
        <div className="pb-0.5">
          <p className="text-[11px] text-muted">Media</p>
          <p className="font-display text-xl font-semibold leading-none mt-1">{t.apps ? one(t.avg) : "–"}</p>
        </div>
        <div className="pb-0.5">
          <p className="text-[11px] text-muted">Últimos 5</p>
          <p className={clsx("font-display text-xl font-semibold leading-none mt-1", d.last5.length && t.form > t.avg + 0.5 ? "text-good" : d.last5.length && t.form < t.avg - 0.5 ? "text-bad" : "")}>{d.last5.length ? one(t.form) : "–"}</p>
        </div>
        <div className="ml-auto pb-0.5 text-right">
          <p className="text-[11px] text-muted">Partidos</p>
          <p className="font-display text-xl font-semibold leading-none mt-1">{t.apps}</p>
        </div>
      </div>

      {/* what matters for his position */}
      <div className="grid grid-cols-4 gap-2">
        {keyNumbers(player.position, t).map(([k, v, hint]) => (
          <div key={k} className="rounded-2xl bg-white/[0.035] ring-1 ring-inset ring-white/[0.05] px-2 py-2.5 text-center" title={hint}>
            <p className="font-display text-[22px] font-semibold leading-none">{v}</p>
            <p className="text-[10.5px] text-muted mt-1.5 leading-tight">{k}</p>
          </div>
        ))}
      </div>

      {/* last five games */}
      <section>
        <p className="text-sm font-semibold mb-1.5">Últimos partidos</p>
        {d.last5.length ? (
          <ul className="flex flex-col">
            {d.last5.map((g, i) => {
              const res = g.gf == null || g.ga == null ? null : g.gf > g.ga ? "V" : g.gf < g.ga ? "D" : "E";
              const p = g.points ?? 0;
              return (
                <motion.li
                  key={g.fixtureId}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.04 * i, duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-2.5 border-t border-line first:border-0"
                >
                  <span className="flex items-center gap-2 w-[92px]">
                    <Crest team={teams.get(g.opponentId)} size={22} />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold leading-tight truncate">{g.home ? "" : "en "}{teams.get(g.opponentId)?.short}</span>
                      <span className="block text-[11px] text-faint leading-tight whitespace-nowrap">J{g.matchday} · {dayMonth(g.kickoff)}</span>
                    </span>
                  </span>
                  <span className="flex items-center gap-2 min-w-0 text-[12px] text-muted">
                    {res && <span className={clsx("size-5 rounded-md grid place-items-center text-[10.5px] font-bold shrink-0", res === "V" ? "bg-good/20 text-good" : res === "D" ? "bg-bad/20 text-bad" : "bg-white/10 text-fg/80")}>{res}</span>}
                    <span className="tabular shrink-0">{g.gf}–{g.ga}</span>
                    <span className="tabular shrink-0 text-faint">{g.minutes}′</span>
                    <span className="truncate">
                      {[g.goals ? `${g.goals} gol${g.goals > 1 ? "es" : ""}` : "", g.assists ? `${g.assists} asist.` : "", player.position === "GK" && g.saves ? `${g.saves} paradas` : "", g.yellow ? "amarilla" : "", g.red ? "roja" : ""].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 justify-end">
                    <span className="w-14 h-1.5 rounded-full bg-white/[0.06] overflow-hidden flex" aria-hidden>
                      <motion.span initial={{ width: 0 }} animate={{ width: `${(Math.abs(p) / max) * 100}%` }} transition={{ delay: 0.05 + 0.04 * i, duration: 0.45, ease: [0.23, 1, 0.32, 1] }} className={clsx("h-full rounded-full", p < 0 ? "bg-bad" : p >= 8 ? "bg-good" : "bg-fg/60")} />
                    </span>
                    <span className={clsx("w-8 text-right font-display text-[17px] font-semibold tabular", p < 0 && "text-bad", p >= 8 && "text-good")}>{g.points == null ? "–" : one(p)}</span>
                  </span>
                </motion.li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted">Todavía no ha jugado esta temporada.</p>
        )}
      </section>
    </motion.div>
  );
}

/** Photo header for a player sheet: club colour wash, cut-out photo, name and club. */
export function PlayerHero({ player: p }: { player: Player }) {
  const { teams } = useStore();
  const t = teams.get(p.teamId);
  return (
    <div className="relative -mx-5 -mt-2 h-44 overflow-hidden" style={{ background: `radial-gradient(90% 120% at 30% 0%, #${t?.color ?? "333"}66, transparent 70%)` }}>
      {p.photoUrl ? (
        <motion.img
          key={p.id}
          initial={{ opacity: 0, x: 12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
          src={p.photoUrl.replace(/width=\d+/, "width=640")}
          alt=""
          className="absolute right-0 bottom-0 h-full w-2/3 object-cover object-[50%_15%] [mask-image:linear-gradient(to_left,black_55%,transparent)]"
        />
      ) : null}
      <div className="absolute left-5 bottom-4">
        <Crest team={t} size={30} />
        <h3 className="mt-2 font-display text-[34px] leading-[1] font-semibold max-w-[60%]">{p.name}</h3>
        <p className="text-sm text-muted mt-1">{t?.name} · {POSITION_LABEL[p.position as Position]}{p.age ? ` · ${p.age} años` : ""}</p>
      </div>
    </div>
  );
}
