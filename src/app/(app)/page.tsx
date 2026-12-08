"use client";

import clsx from "clsx";
import Link from "next/link";
import { motion } from "motion/react";
import { useStore } from "@/lib/client/store";
import { countdownWords, fmtDay, fmtDayLong, fmtPts, fmtTime, rankIn, signed } from "@/lib/client/format";
import { Glass, Page, SectionTitle, Skeleton, spring, useNow } from "@/components/ui";
import { Crest } from "@/components/player";
import { IconChevron } from "@/components/icons";
import { CUSTOM_LEAD_MS } from "@/lib/game/bets";

const STEPS = [
  { key: "manage", label: "Alineaciones" },
  { key: "cards", label: "Cartas" },
  { key: "live", label: "Partidos" },
  { key: "done", label: "Puntos" },
] as const;

// `extra`: nice to do, never nags. Hollow dashed ring, no gold, doesn't count as pending.
type Task = { label: string; value: string; done: boolean; href: string; extra?: boolean };

export default function Home() {
  const { state, teams } = useStore();
  const now = useNow(15_000);
  if (!state) return <HomeSkeleton />;
  const md = state.live ?? state.editable;
  const e = state.editable;
  const fx = state.fixtures.filter((f) => f.matchday === (e?.number ?? state.live?.number)).sort((a, b) => (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9"));
  const liveFx = state.live ? state.fixtures.filter((f) => f.matchday === state.live!.number) : [];
  const totals = state.standings.map((s) => s.total);
  const allTied = totals.length > 1 && totals.every((t) => t === totals[0]);
  const me = state.standings.find((s) => s.userId === state.me?.id);
  const pos = me && !allTied ? rankIn(totals, me.total) : 0;
  const last = state.history[0];
  // The track follows the matchday the headline talks about (the one you can still act on).
  const focus = e && (e.phase === "manage" || e.phase === "cards") ? e : md;
  const stepIdx = focus ? STEPS.findIndex((s) => s.key === focus.phase) : -1;

  const capOk = e ? !!state.captains[e.number] : false;
  const openFx = fx.filter((f) => f.pickOpen);
  const qDone = openFx.filter((f) => state.quiniela[f.id]).length;
  const openBets = state.bets.filter((b) => openFx.some((f) => f.id === b.fixtureId));
  const bDone = openBets.filter((b) => b.mine).length;
  const hand = state.cards.filter((c) => c.status === "hand" && c.matchday === e?.number).length;

  const eFx = new Set(fx.map((f) => f.id));
  const myQuestion = state.bets.some((b) => !b.official && b.createdBy === state.me?.id && eFx.has(b.fixtureId));
  const canAsk = !!e?.lockAt && new Date(e.lockAt).getTime() - now > CUSTOM_LEAD_MS;

  const tasks: Task[] = [
    { label: "Plantilla", value: state.squad.length === 16 ? "Completa" : `${state.squad.length} de 16`, done: state.squad.length === 16, href: "/plantilla" },
    { label: "Capitán", value: capOk ? "Elegido" : "Sin elegir", done: capOk, href: "/plantilla" },
    ...(openFx.length ? [{ label: "Quiniela", value: `${qDone} de ${openFx.length}`, done: qDone === openFx.length, href: "/jornada" }] : []),
    ...(openBets.length ? [{ label: "Apuestas", value: `${bDone} de ${openBets.length}`, done: bDone === openBets.length, href: "/jornada?t=apuestas" }] : []),
    ...(myQuestion || canAsk ? [{ label: "Tu pregunta a la liga", value: myQuestion ? "Hecha" : "Si te animas", done: myQuestion, href: "/jornada?t=apuestas", extra: true }] : []),
    ...(e?.phase === "cards" ? [{ label: "Cartas", value: hand ? `${hand} sin jugar` : "Jugadas", done: hand === 0, href: "/cartas" }] : []),
  ];
  const pending = tasks.filter((t) => !t.done && !t.extra);

  // The headline says what matters now, in a sentence.
  let headline: React.ReactNode = "No hay ninguna jornada a la vista.";
  let sub: React.ReactNode = "Cuando LaLiga publique la siguiente, la verás aquí.";
  if (e?.phase === "cards" && e.lockAt) {
    headline = hand ? <>Tienes {countdownWords(e.lockAt, now)} para jugar {hand === 1 ? "tu última carta" : `tus ${hand} cartas`}.</> : <>Cartas jugadas. Se revelan en {countdownWords(e.lockAt, now)}.</>;
    sub = <>Tu alineación ya está cerrada. A las {fmtTime(e.lockAt)} empieza la jornada {e.number} y se descubre quién ha atacado a quién.</>;
  } else if (e?.canEditTeam && e.cardsOpenAt) {
    headline = pending.length ? <>Tienes {countdownWords(e.cardsOpenAt, now)} para dejar listo tu equipo.</> : <>Equipo listo para la jornada {e.number}.</>;
    sub = <>Las alineaciones se cierran el {fmtDayLong(e.cardsOpenAt)} a las {fmtTime(e.cardsOpenAt)}. Luego llegan las cartas.</>;
  } else if (state.live) {
    headline = <>La jornada {state.live.number} está en juego.</>;
    sub = "Los puntos se calculan cuando termina cada partido.";
  }

  return (
    <Page className="flex flex-col gap-10">
      <section>
        <h1 className="font-display text-[34px] sm:text-[46px] leading-[1.02] font-semibold max-w-[17ch]">{headline}</h1>
        <p className="mt-3 text-muted max-w-[52ch]">{sub}</p>
        {stepIdx >= 0 && <PhaseTrack idx={stepIdx} />}
      </section>

      {state.live && e && state.live.number !== e.number && <LiveCard />}

      <div className="grid sm:grid-cols-[1.1fr_1fr] gap-4">
        <Glass className="p-5">
          <SectionTitle>{pending.length ? "Te falta" : "Todo listo"}</SectionTitle>
          <ul>
            {tasks.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="group flex items-center gap-3 py-3 border-t border-line first:border-0">
                  <motion.span
                    initial={false}
                    animate={{ backgroundColor: t.done ? "var(--color-good)" : "rgba(0,0,0,0)", borderColor: t.done ? "var(--color-good)" : t.extra ? "rgba(243,241,231,0.22)" : "rgba(243,241,231,0.28)" }}
                    className={clsx("size-5 rounded-full grid place-items-center border-[1.5px] text-ink", t.extra && !t.done && "border-dashed")}
                  >
                    {t.done && <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                  </motion.span>
                  <span className={clsx("flex-1", (t.done || t.extra) && "text-muted")}>{t.label}</span>
                  <span className={clsx("text-sm tabular", t.done || t.extra ? "text-faint" : "text-gold font-semibold")}>{t.value}</span>
                  <IconChevron className="size-4 text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-fg" />
                </Link>
              </li>
            ))}
          </ul>
        </Glass>

        <Glass className="p-5 flex flex-col">
          <SectionTitle action={<Link href="/historial" className="text-sm text-muted hover:text-fg transition-colors">Historial</Link>}>Tu temporada</SectionTitle>
          <div className="flex items-baseline gap-2">
            <span className="font-display text-[56px] leading-none font-semibold tabular">{pos || "–"}</span>
            <span className="text-muted">{pos ? `de ${state.standings.length} en la liga` : allTied ? "todos empatados" : ""}</span>
          </div>
          <p className="mt-1 text-sm text-muted tabular">{fmtPts(me?.total ?? 0)} puntos</p>
          <Sparkline values={[...state.history].reverse().map((h) => h.total)} />
          <p className="mt-auto pt-3 text-sm text-muted">
            {last ? <>En la jornada {last.matchday} hiciste <span className={clsx("font-semibold tabular", last.total >= 0 ? "text-good" : "text-bad")}>{signed(last.total)}</span>.</> : "Tus puntos aparecen al cerrar tu primera jornada."}
          </p>
        </Glass>
      </div>

      <section>
        <SectionTitle action={<Link href="/clasificacion" className="text-sm text-muted hover:text-fg transition-colors">Ver entera</Link>}>Clasificación</SectionTitle>
        <div className="ruled py-1">
          <ol>
            {state.standings.slice(0, 5).map((s) => {
              const mine = s.userId === state.me?.id;
              return (
                <li key={s.userId}>
                  <Link href={`/rival/${s.userId}`} className="flex items-center gap-4 py-3 border-t border-line first:border-0 group">
                    <span className={clsx("w-5 text-right tabular text-sm", !allTied && rankIn(totals, s.total) === 1 ? "text-fg font-semibold" : "text-faint")}>{allTied ? "–" : rankIn(totals, s.total)}</span>
                    <span className={clsx("flex-1 truncate group-hover:text-fg transition-colors", mine ? "font-semibold" : "text-fg/90")}>
                      {s.username}
                      {mine && <span className="ml-2 text-xs text-muted font-normal">tú</span>}
                    </span>
                    <span className="tabular font-semibold">{fmtPts(s.total)}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      {(liveFx.length > 0 || fx.length > 0) && (
        <section>
          <SectionTitle action={<Link href="/jornada" className="text-sm text-muted hover:text-fg transition-colors">Quiniela</Link>}>Partidos de la jornada {liveFx.length ? state.live!.number : e?.number}</SectionTitle>
          <div className="ruled py-1 grid sm:grid-cols-2 sm:gap-x-8">
            {(liveFx.length ? liveFx : fx).map((f) => {
              const h = teams.get(f.homeId), a = teams.get(f.awayId);
              const played = f.homeScore != null;
              return (
                <div key={f.id} className="flex items-center gap-3 py-3 border-t border-line [&:nth-child(1)]:border-0 sm:[&:nth-child(2)]:border-0">
                  <div className="flex-1 min-w-0 grid gap-1.5">
                    {[h, a].map((t, k) => (
                      <div key={k} className="flex items-center gap-2.5">
                        <Crest team={t} size={18} />
                        <span className="text-sm truncate">{t?.name}</span>
                      </div>
                    ))}
                  </div>
                  {played ? (
                    <div className="grid gap-1.5 text-right font-semibold tabular text-sm">
                      <span>{f.homeScore}</span>
                      <span>{f.awayScore}</span>
                    </div>
                  ) : (
                    <div className="text-right text-xs text-muted leading-snug">
                      {f.status === "postponed" ? <span className="text-bad">Aplazado</span> : <>
                        <span className="block">{fmtDay(f.kickoff)}</span>
                        <span className="block text-fg font-semibold">{fmtTime(f.kickoff)}</span>
                      </>}
                    </div>
                  )}
                  {f.status === "live" && <span className="size-2 rounded-full bg-good animate-pulse" aria-label="En directo" />}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </Page>
  );
}

/** The matchday being played right now, while the headline talks about the next one. */
function LiveCard() {
  const { state, players } = useStore();
  const st = state!;
  const l = st.live!;
  const fx = st.fixtures.filter((f) => f.matchday === l.number);
  const finished = fx.filter((f) => f.status === "finished").length;
  const playing = fx.filter((f) => f.status === "live").length;
  const points = new Map(st.liveStats.map((r) => [r.playerId, r.pointsOverride ?? r.points]));
  const cap = st.liveLineup?.captain ? players.get(st.liveLineup.captain) : undefined;
  const capPts = cap ? points.get(cap.id) : undefined;
  const rated = (st.liveLineup?.starters ?? []).filter((id) => points.get(id) != null).length;
  return (
    <Link href="/plantilla" className="group block">
      <Glass className="p-5 flex items-center gap-4">
        <span className="relative grid place-items-center size-10 shrink-0">
          <span className="absolute inset-0 rounded-full bg-good/15" />
          <span className="size-2.5 rounded-full bg-good animate-pulse" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-display text-xl font-semibold leading-tight">Jornada {l.number} en juego</p>
          <p className="text-sm text-muted mt-0.5">
            {finished} de {fx.length} partidos terminados{playing ? `, ${playing} en directo` : ""}.{" "}
            {st.liveLineup ? (cap ? <>Tu capitán, {cap.shortName}, {capPts != null ? <>lleva <span className="text-fg font-semibold tabular">{capPts} {Math.abs(capPts) === 1 ? "punto" : "puntos"}</span> (×3)</> : "aún no ha jugado"}.</> : `${rated} de ${st.liveLineup.starters.length} titulares ya han jugado.`) : "No tenías equipo en esta jornada."}
          </p>
        </div>
        <IconChevron className="size-4 text-faint transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-fg" />
      </Glass>
    </Link>
  );
}

/** The four moments of a matchday, as a touchline. */
function PhaseTrack({ idx }: { idx: number }) {
  return (
    <div className="mt-7 max-w-[520px]">
      <div className="relative h-[3px] rounded-full bg-white/10">
        <motion.div className="absolute inset-y-0 left-0 rounded-full bg-accent" initial={false} animate={{ width: `${((idx + 0.5) / STEPS.length) * 100}%` }} transition={spring} />
      </div>
      <div className="mt-2.5 grid grid-cols-4 text-xs text-center">
        {STEPS.map((s, i) => (
          <span key={s.key} className={clsx("transition-colors", i === idx ? "text-fg font-semibold" : i < idx ? "text-muted" : "text-faint")}>{s.label}</span>
        ))}
      </div>
    </div>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="h-12" />;
  const w = 260, h = 48, max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - ((v - min) / (max - min || 1)) * (h - 6) - 3]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-4 w-full h-12" preserveAspectRatio="none" aria-hidden>
      <path d={d} fill="none" stroke="var(--color-good)" strokeWidth="1.75" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-10">
      <div className="space-y-3"><Skeleton className="h-10 w-4/5" /><Skeleton className="h-10 w-3/5" /><Skeleton className="h-5 w-2/3" /></div>
      <div className="grid sm:grid-cols-2 gap-4"><Skeleton className="h-[230px]" /><Skeleton className="h-[230px]" /></div>
      <Skeleton className="h-[240px]" />
    </div>
  );
}
