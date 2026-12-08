"use client";

import Link from "next/link";
import { IconChevron } from "@/components/icons";

import clsx from "clsx";
import { motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { Button, Glass, Page, SectionTitle, Skeleton, spring } from "@/components/ui";
import { PlayerRow, SearchBar, usePlayerSearch } from "@/components/player-list";
import { Sheet } from "@/components/ui";
import { SEASON_PICK_PTS } from "@/lib/game/rules";
import { LeaguePanel } from "@/components/league-panel";

const PREFS = [
  { key: "phases", label: "Cierres y cartas", hint: "Cuando se abren las cartas (tienes pocas horas) y un aviso antes del cierre solo si te falta algo.", often: "1–2 por jornada" },
  { key: "results", label: "Resultado de la jornada", hint: "Tus puntos, tu posición y las cartas que te jugaron. Si un aplazado te mueve 50 puntos o más, también.", often: "1 por jornada" },
  { key: "schedule", label: "Cambios de horario", hint: "Solo si LaLiga mueve partidos y cambia la hora de cierre de tu próxima jornada.", often: "Muy pocos" },
  { key: "chat", label: "Menciones en el chat", hint: "Cuando alguien escribe @tunombre.", often: "Máximo 1 por hora" },
  { key: "attacks", label: "Ataques al momento", hint: "Un correo aparte en cuanto se revelan las cartas contra ti. Ya van en el resultado de la jornada.", often: "Opcional" },
] as const;

export default function Ajustes() {
  const { state, players, mutate, refresh, toast } = useStore();
  const router = useRouter();
  const [pickFor, setPickFor] = useState<"pichichiPick" | "assistPick" | null>(null);
  const pool = [...players.values()].filter((p) => p.position === "FWD" || p.position === "MID");
  const s = usePlayerSearch(pool);
  if (!state?.me) return <Skeleton className="h-[60dvh]" />;
  const me = state.me;

  async function toggle(key: string, value: boolean) {
    await mutate((st) => ({ ...st, me: st.me && { ...st.me, notify: { ...st.me.notify, [key]: value } } }), () => api("/api/me", { method: "PATCH", body: { notify: { [key]: value } } })).catch(() => {});
  }
  async function replayTour() {
    await api("/api/me", { method: "PATCH", body: { tutorial: "again" } }).catch(() => {});
    await refresh().catch(() => {});
    router.push("/");
  }
  async function setPick(id: string) {
    try {
      await api("/api/me", { method: "PATCH", body: { [pickFor!]: id } });
      await refresh();
      setPickFor(null);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    router.replace("/entrar");
  }

  return (
    <Page className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-muted">{me.email}</p>
        <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">{me.username}</h1>
      </div>

      <LeaguePanel />

      <Glass className="p-5">
        <SectionTitle>Avisos por email</SectionTitle>
        <p className="text-sm text-muted -mt-1 mb-2">Sin app que instalar, los avisos llegan por correo. Con lo que viene activado, unos 2 por jornada.</p>
        {PREFS.map((p) => {
          const on = me.notify[p.key];
          return (
            <button key={p.key} role="switch" aria-checked={on} onClick={() => toggle(p.key, !on)} className="w-full flex items-center gap-4 py-3.5 border-b border-line last:border-0 text-left">
              <span className="flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{p.label}</span>
                  <span className="text-xs text-faint shrink-0">{p.often}</span>
                </span>
                <span className="block text-sm text-muted mt-0.5">{p.hint}</span>
              </span>
              <span className={clsx("relative w-12 h-7 rounded-full transition-colors shrink-0", on ? "bg-accent" : "bg-white/12")}>
                <motion.span layout transition={spring} className={clsx("absolute top-1 size-5 rounded-full shadow", on ? "right-1 bg-accent-ink" : "left-1 bg-white/80")} />
              </span>
            </button>
          );
        })}
      </Glass>

      <Glass className="p-5">
        <SectionTitle>Apuestas de temporada</SectionTitle>
        <p className="text-sm text-muted -mt-1 mb-3">{SEASON_PICK_PTS} puntos por cada gol de tu Pichichi y cada asistencia de tu máximo asistente. Se cierran tras tu primera jornada.</p>
        {(["pichichiPick", "assistPick"] as const).map((k) => {
          const p = me[k] ? players.get(me[k]!) : null;
          return (
            <div key={k} className="flex items-center gap-3 py-2.5 border-b border-line last:border-0">
              <span className="flex-1">
                <span className="block font-medium">{k === "pichichiPick" ? "Pichichi" : "Máximo asistente"}</span>
                <span className="block text-sm text-muted">{p ? `${p.name} · ${k === "pichichiPick" ? `${p.goals} goles` : `${p.assists} asistencias`}` : "Sin elegir"}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => setPickFor(k)}>{p ? "Cambiar" : "Elegir"}</Button>
            </div>
          );
        })}
      </Glass>

      {me.isAdmin && (
        <Link href="/admin" className="lg:hidden glass rounded-[20px] p-5 flex items-center gap-3">
          <span className="flex-1">
            <span className="block font-medium">Administración</span>
            <span className="block text-sm text-muted">Calendario, estadísticas, apuestas y sincronizar.</span>
          </span>
          <IconChevron className="size-4 text-faint" />
        </Link>
      )}

      <button onClick={replayTour} className="glass rounded-[20px] p-5 flex items-center gap-3 text-left">
        <span className="flex-1">
          <span className="block font-medium">Cómo funciona Pachanga</span>
          <span className="block text-sm text-muted">Repasa el tutorial: fases, plantilla, cartas y clasificación.</span>
        </span>
        <IconChevron className="size-4 text-faint" />
      </button>

      <Button variant="danger" onClick={logout} className="self-start">Cerrar sesión</Button>

      <Sheet open={!!pickFor} onClose={() => setPickFor(null)} title={pickFor === "pichichiPick" ? "Tu Pichichi" : "Tu asistente"}>
        <SearchBar s={s} />
        <div className="mt-2 flex flex-col gap-0.5 max-h-[55dvh] overflow-y-auto no-scrollbar">
          {s.list.slice(0, 80).map((p) => <PlayerRow key={p.id} p={p} onClick={() => setPick(p.id)} />)}
        </div>
      </Sheet>
    </Page>
  );
}
