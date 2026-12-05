"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Fixture } from "@/lib/client/types";
import { fmtDay, fmtTime } from "@/lib/client/format";
import { BET_STAKE, QUINIELA_CORRECT, QUINIELA_PLENO } from "@/lib/game/rules";
import { Glass, Page, Pill, Segmented, Skeleton, spring, Empty } from "@/components/ui";
import { Crest } from "@/components/player";
import { IconLock } from "@/components/icons";

function JornadaInner() {
  const params = useSearchParams();
  const { state, teams, mutate } = useStore();
  const [tab, setTab] = useState<"quiniela" | "apuestas">(params.get("t") === "apuestas" ? "apuestas" : "quiniela");
  const mdOptions = [state?.editable, state?.live].filter(Boolean) as NonNullable<NonNullable<typeof state>["editable"]>[];
  const [mdSel, setMdSel] = useState<number | null>(null);
  if (!state) return <Skeleton className="h-[70dvh]" />;
  const md = mdOptions.find((m) => m.number === mdSel) ?? state.editable ?? state.live;
  if (!md) return <Empty title="Sin jornada">No hay ninguna jornada programada ahora mismo.</Empty>;

  const fx = state.fixtures.filter((f) => f.matchday === md.number).sort((a, b) => (a.kickoff ?? "9999").localeCompare(b.kickoff ?? "9999"));
  const days = groupByDay(fx);
  const picked = fx.filter((f) => state.quiniela[f.id]).length;

  async function pick(f: Fixture, sign: string) {
    await mutate((s) => ({ ...s, quiniela: { ...s.quiniela, [f.id]: sign } }), () => api("/api/quiniela", { body: { fixtureId: f.id, sign } })).catch(() => {});
  }
  async function bet(betId: number, option: string) {
    await mutate((s) => ({ ...s, bets: s.bets.map((b) => (b.id === betId ? { ...b, mine: option } : b)) }), () => api("/api/bets", { body: { betId, option } })).catch(() => {});
  }

  return (
    <Page className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{md.phase === "live" ? "En juego" : md.canEditTeam ? "Abierta" : "Cerrada"}</p>
          <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">Jornada {md.number}</h1>
        </div>
        {mdOptions.length > 1 && (
          <Segmented layoutId="md-sel" value={String(md.number)} onChange={(v) => setMdSel(Number(v))} options={mdOptions.map((m) => ({ value: String(m.number), label: `J${m.number}` }))} />
        )}
      </div>

      <Segmented layoutId="jornada-tab" className="self-start" value={tab} onChange={setTab} options={[{ value: "quiniela", label: `Quiniela ${picked}/${fx.length}` }, { value: "apuestas", label: "Apuestas" }]} />

      {tab === "quiniela" && (
        <p className="text-sm text-muted -mt-1">
          {QUINIELA_CORRECT} puntos por acierto y {QUINIELA_PLENO} extra si aciertas todos (pleno). Cada partido se cierra al empezar.
        </p>
      )}
      {tab === "apuestas" && (
        <p className="text-sm text-muted -mt-1">Cada participante pone {BET_STAKE} al bote (no se resta). El bote se reparte entre quienes acierten.</p>
      )}

      {days.map(([day, list]) => (
        <section key={day}>
          <p className="text-sm font-semibold text-muted mb-2 first-letter:uppercase">{day}</p>
          <Glass className="px-4 sm:px-5">
            {list.map((f) => {
              const h = teams.get(f.homeId), a = teams.get(f.awayId);
              const mine = state.quiniela[f.id];
              const result = f.homeScore != null && f.awayScore != null ? (f.homeScore > f.awayScore ? "1" : f.homeScore < f.awayScore ? "2" : "X") : null;
              const b = state.bets.find((x) => x.fixtureId === f.id);
              return (
                <div key={f.id} className="py-4 border-t border-line first:border-0">
                  <div className="flex items-center gap-3">
                    <div className="flex-1 min-w-0 grid gap-1.5">
                      {[h, a].map((t, k) => (
                        <div key={k} className="flex items-center gap-2.5 min-w-0">
                          <Crest team={t} size={20} />
                          <span className="font-medium truncate">{t?.name}</span>
                          {f.homeScore != null && <span className="ml-auto font-display text-xl font-semibold tabular">{k ? f.awayScore : f.homeScore}</span>}
                        </div>
                      ))}
                    </div>
                    <div className="text-right text-xs text-muted shrink-0 w-[76px]">
                      {f.status === "postponed" ? <Pill tone="bad">Aplazado</Pill> : f.status === "live" ? <Pill tone="good">Directo</Pill> : f.status === "finished" ? <Pill>Final</Pill> : <span className="font-display text-lg font-semibold text-fg">{fmtTime(f.kickoff)}</span>}
                      {!f.pickOpen && f.status === "scheduled" && <span className="mt-1 flex items-center justify-end gap-1"><IconLock className="size-3" />Cerrado</span>}
                    </div>
                  </div>

                  {tab === "quiniela" ? (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      {(["1", "X", "2"] as const).map((s) => {
                        const on = mine === s;
                        const right = result && on && result === s;
                        const wrong = result && on && result !== s;
                        return (
                          <button key={s} disabled={!f.pickOpen} onClick={() => pick(f, s)} className={clsx("relative h-10 rounded-[10px] font-display text-lg font-semibold transition-colors duration-200 disabled:cursor-not-allowed", on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg hover:bg-white/[0.06]", !on && !f.pickOpen && "opacity-50")}>
                            {on && <motion.span layoutId={`q-${f.id}`} transition={spring} className={clsx("absolute inset-0 rounded-[10px]", right ? "bg-good" : wrong ? "bg-bad" : "bg-accent")} />}
                            <span className="relative">{s}</span>
                            {result === s && !on && <span className="absolute top-1 right-1.5 size-1.5 rounded-full bg-good" />}
                          </button>
                        );
                      })}
                    </div>
                  ) : b ? (
                    <div className="mt-3">
                      <p className="text-sm font-medium">{b.question}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {b.options.map((o) => {
                          const on = b.mine === o;
                          const total = Object.values(b.counts).reduce((x, y) => x + y, 0);
                          const n = b.counts[o] ?? 0;
                          const won = b.answer === o;
                          return (
                            <button key={o} disabled={!f.pickOpen} onClick={() => bet(b.id, o)} className={clsx("relative h-9 px-3.5 rounded-[10px] text-sm font-semibold transition-colors duration-200 overflow-hidden", on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg", won && !on && "ring-1 ring-good text-good")}>
                              {on && <motion.span layoutId={`b-${b.id}`} transition={spring} className={clsx("absolute inset-0", b.answer ? (won ? "bg-good" : "bg-bad") : "bg-accent")} />}
                              <span className="relative">{o}</span>
                              {total > 0 && <span className="relative ml-1.5 text-[11px] opacity-70 tabular">{n}</span>}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-2 text-xs text-muted">Bote: {Object.values(b.counts).reduce((x, y) => x + y, 0) * BET_STAKE} pts{b.answer ? ` · Resultado: ${b.answer}` : ""}</p>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </Glass>
        </section>
      ))}
    </Page>
  );
}

function groupByDay(fx: Fixture[]) {
  const m = new Map<string, Fixture[]>();
  for (const f of fx) {
    const k = f.status === "postponed" || !f.kickoff ? "Aplazados" : fmtDay(f.kickoff);
    m.set(k, [...(m.get(k) ?? []), f]);
  }
  return [...m.entries()];
}

export default function Jornada() {
  return (
    <Suspense>
      <JornadaInner />
    </Suspense>
  );
}
