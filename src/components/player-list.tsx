"use client";

import clsx from "clsx";
import { useMemo, useState } from "react";
import { useStore } from "@/lib/client/store";
import type { Player } from "@/lib/client/types";
import { ownershipPct } from "@/lib/game/rules";
import { Crest, PlayerAvatar, POS_TONE } from "./player";
import { IconSearch } from "./icons";

/** Average fantasy points per match played. */
export const avgPoints = (p: Player) => (p.appearances ? p.pointsSum / p.appearances : 0);

export function usePlayerSearch(pool: Player[]) {
  const [q, setQ] = useState("");
  const [team, setTeam] = useState<string>("");
  const [sort, setSort] = useState<"form" | "goals" | "rare">("form");
  const { state } = useStore();
  const own = state?.ownership;
  const gone = useMemo(() => new Set(state?.retired ?? []), [state?.retired]);
  const list = useMemo(() => {
    const f = q.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return pool
      .filter((p) => !gone.has(p.id) && (!team || p.teamId === team) && (!f || p.name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().includes(f)))
      .sort((a, b) =>
        sort === "goals" ? b.goals + b.assists * 0.6 - (a.goals + a.assists * 0.6) :
        sort === "rare" ? (own?.counts[a.id] ?? 0) - (own?.counts[b.id] ?? 0) || avgPoints(b) - avgPoints(a) :
        avgPoints(b) * Math.min(1, b.appearances / 5) - avgPoints(a) * Math.min(1, a.appearances / 5),
      );
  }, [pool, q, team, sort, own, gone]);
  return { list, q, setQ, team, setTeam, sort, setSort };
}

export function SearchBar({ s }: { s: ReturnType<typeof usePlayerSearch> }) {
  const { teams } = useStore();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 h-11 rounded-xl bg-black/15 ring-1 ring-inset ring-white/10 px-3.5 focus-within:ring-accent/60 transition">
        <IconSearch className="size-[18px] text-muted" />
        <input value={s.q} onChange={(e) => s.setQ(e.target.value)} placeholder="Buscar jugador" className="flex-1 bg-transparent outline-none text-[16px] min-w-0" />
      </div>
      <div className="flex gap-2">
        <select value={s.team} onChange={(e) => s.setTeam(e.target.value)} className="h-11 flex-1 min-w-0 rounded-[10px] bg-black/15 ring-1 ring-inset ring-white/10 px-2.5 text-[16px] outline-none">
          <option value="">Todos los equipos</option>
          {[...teams.values()].sort((a, b) => a.name.localeCompare(b.name)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select value={s.sort} onChange={(e) => s.setSort(e.target.value as never)} className="h-11 rounded-[10px] bg-black/15 ring-1 ring-inset ring-white/10 px-2.5 text-[16px] outline-none">
          <option value="form">Más puntos</option>
          <option value="goals">Goles y asist.</option>
          <option value="rare">Menos elegidos</option>
        </select>
      </div>
    </div>
  );
}

export function PlayerRow({ p, selected, disabled, onClick, right }: { p: Player; selected?: boolean; disabled?: boolean; onClick?: () => void; right?: React.ReactNode }) {
  const { teams, state } = useStore();
  const owners = state?.ownership.counts[p.id] ?? 0;
  const pct = ownershipPct(owners + 1, Math.max(1, state?.ownership.users ?? 1));
  const r = avgPoints(p);
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        "w-full flex items-center gap-3 p-2.5 rounded-[14px] text-left transition-colors duration-200 disabled:opacity-35",
        selected ? "bg-white/[0.09] ring-1 ring-inset ring-accent/60" : "hover:bg-white/[0.05]",
      )}
    >
      <PlayerAvatar player={p} team={teams.get(p.teamId)} size={44} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="font-semibold truncate">{p.name}</span>
        </span>
        <span className="flex items-center gap-2 text-xs text-muted mt-1">
          <Crest team={teams.get(p.teamId)} size={14} />
          <span>{teams.get(p.teamId)?.short}</span>
          <span className={clsx("font-semibold", POS_TONE[p.position])}>{{ GK: "POR", DEF: "DEF", MID: "MED", FWD: "DEL" }[p.position]}</span>
          <span className="tabular">{p.appearances} PJ</span>
          {p.goals + p.assists > 0 && <span className="tabular">{p.goals} G {p.assists} A</span>}
        </span>
      </span>
      {right ?? (
        <span className="text-right shrink-0">
          <span className="block font-display text-xl font-semibold leading-none tabular" title="Puntos por partido">{p.appearances ? r.toFixed(1) : "–"}</span>
          <span className="block text-[11px] text-muted mt-1 tabular" title="Porcentaje de sus puntos que te llevarías según cuántos lo tienen">{Math.round(pct * 100)}%</span>
        </span>
      )}
    </button>
  );
}
