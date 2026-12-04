"use client";

import clsx from "clsx";
import Link from "next/link";
import { motion } from "motion/react";
import { useStore } from "@/lib/client/store";
import { fmtDay, fmtPts, fmtTime, signed, fmtDayLong } from "@/lib/client/format";
import { Countdown, Glass, Page, Pill, SectionTitle, Skeleton, spring } from "@/components/ui";
import { Crest } from "@/components/player";
import { IconChevron } from "@/components/icons";

const STEPS = [
  { key: "manage", label: "Prepara" },
  { key: "cards", label: "Cartas" },
  { key: "live", label: "En juego" },
  { key: "done", label: "Puntos" },
] as const;

export default function Home() {
  const { state, teams } = useStore();
  if (!state) return <HomeSkeleton />;
  const md = state.live ?? state.editable;
  const e = state.editable;
  const fx = state.fixtures.filter((f) => f.matchday === (state.editable?.number ?? state.live?.number)).sort((a, b) => (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9"));
  const liveFx = state.live ? state.fixtures.filter((f) => f.matchday === state.live!.number) : [];
  const me = state.standings.find((s) => s.userId === state.me?.id);
  const pos = state.standings.findIndex((s) => s.userId === state.me?.id) + 1;
  const last = state.history[0];
  const stepIdx = md ? STEPS.findIndex((s) => s.key === md.phase) : 0;

  const capOk = e ? !!state.captains[e.number] : false;
  const openFx = fx.filter((f) => f.pickOpen);
  const qDone = openFx.filter((f) => state.quiniela[f.id]).length;
  const openBets = state.bets.filter((b) => openFx.some((f) => f.id === b.fixtureId));
  const bDone = openBets.filter((b) => b.mine).length;
  const hand = state.cards.filter((c) => c.status === "hand" && c.matchday === e?.number).length;
  const tasks = [
    { label: "Plantilla", value: `${state.squad.length}/16`, done: state.squad.length === 16, href: "/plantilla" },
    { label: "Capitán", value: capOk ? "Elegido" : "Falta", done: capOk, href: "/plantilla" },
    openFx.length
      ? { label: "Quiniela", value: `${qDone}/${openFx.length}`, done: qDone === openFx.length, href: "/jornada" }
      : { label: "Quiniela", value: `${fx.filter((f) => state.quiniela[f.id]).length} pronósticos`, done: true, href: "/jornada" },
    openBets.length
      ? { label: "Apuestas", value: `${bDone}/${openBets.length}`, done: bDone === openBets.length, href: "/jornada?t=apuestas" }
      : { label: "Apuestas", value: "Cerradas", done: true, href: "/jornada?t=apuestas" },
    ...(e?.phase === "cards" ? [{ label: "Cartas por jugar", value: String(hand), done: hand === 0, href: "/cartas" }] : []),
  ];

  return (
    <Page className="flex flex-col gap-5">
      {/* Matchday hero */}
      <Glass className="relative overflow-hidden p-5 sm:p-7">
        <div className="absolute -right-10 -top-16 font-display font-bold text-[220px] leading-none text-white/[0.035] select-none pointer-events-none">{md?.number ?? ""}</div>
        <div className="relative">
          <p className="text-xs uppercase tracking-[0.18em] text-muted">{md ? `Jornada ${md.number}` : "LaLiga 2026-27"}</p>
          <h1 className="mt-1 font-display text-[44px] sm:text-[56px] leading-[0.9] font-semibold uppercase">
            {!md ? "Sin jornada programada" : md.phase === "manage" ? "Prepara tu equipo" : md.phase === "cards" ? "Hora de las cartas" : md.phase === "live" ? "Balón rodando" : "Jornada cerrada"}
          </h1>
          {md && (
            <p className="mt-3 text-[15px] text-muted max-w-lg">
              {md.phase === "manage" && e?.cardsOpenAt && <>Alineación, capitán, quiniela y apuestas hasta el <span className="text-fg">{fmtDayLong(e.cardsOpenAt)} a las {fmtTime(e.cardsOpenAt)}</span>.</>}
              {md.phase === "cards" && e?.lockAt && <>Tu equipo ya está cerrado. Juega tus cartas antes de las <span className="text-fg">{fmtTime(e.lockAt)}</span>.</>}
              {md.phase === "live" && <>Los puntos se calculan al terminar los partidos. {e && e.cardsOpenAt && <>Ya puedes preparar la Jornada {e.number}.</>}</>}
            </p>
          )}
          {e && (e.phase === "manage" ? e.cardsOpenAt : e.lockAt) && (
            <div className="mt-5 flex items-baseline gap-3">
              <Countdown to={(e.phase === "manage" ? e.cardsOpenAt : e.lockAt)!} className="font-display text-5xl font-semibold" />
              <span className="text-sm text-muted">{e.phase === "manage" ? "para cerrar alineaciones" : "para jugar cartas"}</span>
            </div>
          )}
          <div className="mt-6 grid grid-cols-4 gap-1.5">
            {STEPS.map((s, i) => (
              <div key={s.key}>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  {i <= stepIdx && <motion.div layoutId={`step-${i}`} initial={{ width: 0 }} animate={{ width: "100%" }} transition={{ ...spring, delay: i * 0.08 }} className={clsx("h-full rounded-full", i === stepIdx ? "bg-accent" : "bg-white/40")} />}
                </div>
                <p className={clsx("mt-1.5 text-[11px] font-semibold uppercase tracking-wider", i === stepIdx ? "text-accent" : "text-faint")}>{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </Glass>

      <div className="grid sm:grid-cols-2 gap-5">
        {/* Checklist */}
        <Glass className="p-5">
          <SectionTitle>{e ? `Jornada ${e.number}` : "Tu equipo"}</SectionTitle>
          <ul className="flex flex-col">
            {tasks.map((t) => (
              <li key={t.label}>
                <Link href={t.href} className="group flex items-center gap-3 py-2.5 border-b border-line last:border-0">
                  <span className={clsx("size-5 rounded-full grid place-items-center border", t.done ? "bg-good border-good text-ink" : "border-white/25")}>
                    {t.done && <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>}
                  </span>
                  <span className="flex-1 text-[15px]">{t.label}</span>
                  <span className={clsx("text-sm tabular", t.done ? "text-muted" : "text-fg font-semibold")}>{t.value}</span>
                  <IconChevron className="size-4 text-faint group-hover:text-fg transition" />
                </Link>
              </li>
            ))}
          </ul>
        </Glass>

        {/* Me in the league */}
        <Glass className="p-5 flex flex-col">
          <SectionTitle action={<Link href="/clasificacion" className="text-sm text-muted hover:text-fg">Ver liga</Link>}>Tu temporada</SectionTitle>
          <div className="flex items-end gap-4">
            <div>
              <p className="font-display text-6xl font-semibold leading-none tabular">{pos ? `${pos}º` : "—"}</p>
              <p className="text-xs text-muted mt-1">de {state.standings.length}</p>
            </div>
            <div className="ml-auto text-right">
              <p className="font-display text-3xl font-semibold tabular">{fmtPts(me?.total ?? 0)}</p>
              <p className="text-xs text-muted">puntos</p>
            </div>
          </div>
          <Sparkline values={[...state.history].reverse().map((h) => h.total)} />
          {last && <p className="mt-auto pt-3 text-sm text-muted">Última jornada (J{last.matchday}): <span className="text-fg font-semibold">{signed(last.total)}</span></p>}
          {!last && <p className="mt-auto pt-3 text-sm text-muted">Tus puntos aparecerán al cerrar tu primera jornada.</p>}
        </Glass>
      </div>

      {/* Top of the table */}
      <Glass className="p-5">
        <SectionTitle action={<Link href="/clasificacion" className="text-sm text-muted hover:text-fg">Completa</Link>}>Clasificación</SectionTitle>
        <ol>
          {state.standings.slice(0, 5).map((s, i) => (
            <motion.li key={s.userId} layout transition={spring}>
              <Link href={`/rival/${s.userId}`} className={clsx("flex items-center gap-3 py-2.5 border-b border-line last:border-0", s.userId === state.me?.id && "text-accent")}>
                <span className="w-6 font-display text-xl font-semibold tabular text-muted">{i + 1}</span>
                <span className="flex-1 font-medium">{s.username}</span>
                <span className="font-display text-xl font-semibold tabular">{fmtPts(s.total)}</span>
              </Link>
            </motion.li>
          ))}
        </ol>
      </Glass>

      {/* Fixtures */}
      {(liveFx.length > 0 || fx.length > 0) && (
        <section>
          <SectionTitle action={<Link href="/jornada" className="text-sm text-muted hover:text-fg">Quiniela</Link>}>Partidos</SectionTitle>
          <div className="-mx-4 px-4 flex gap-3 overflow-x-auto no-scrollbar snap-x pb-1">
            {(liveFx.length ? liveFx : fx).map((f) => {
              const h = teams.get(f.homeId), a = teams.get(f.awayId);
              const played = f.homeScore != null;
              return (
                <Glass key={f.id} className="snap-start shrink-0 w-[168px] p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>{f.status === "postponed" ? "Aplazado" : fmtDay(f.kickoff)}</span>
                    {f.status === "live" ? <Pill tone="good">Directo</Pill> : <span>{f.status === "finished" ? "Final" : fmtTime(f.kickoff)}</span>}
                  </div>
                  {[h, a].map((t, k) => (
                    <div key={k} className="mt-2.5 flex items-center gap-2">
                      <Crest team={t} size={22} />
                      <span className="flex-1 text-sm font-medium truncate">{t?.short}</span>
                      {played && <span className="font-display text-lg font-semibold tabular">{k === 0 ? f.homeScore : f.awayScore}</span>}
                    </div>
                  ))}
                </Glass>
              );
            })}
          </div>
        </section>
      )}
    </Page>
  );
}

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <div className="h-14" />;
  const w = 260, h = 56, max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - ((v - min) / (max - min || 1)) * (h - 6) - 3]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-4 w-full h-14" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="spark" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--color-accent)" stopOpacity=".35" /><stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" /></linearGradient>
      </defs>
      <path d={`${d} L${w},${h} L0,${h} Z`} fill="url(#spark)" />
      <motion.path d={d} fill="none" stroke="var(--color-accent)" strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }} />
    </svg>
  );
}

function HomeSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-[260px]" />
      <div className="grid sm:grid-cols-2 gap-5"><Skeleton className="h-[240px]" /><Skeleton className="h-[240px]" /></div>
      <Skeleton className="h-[260px]" />
    </div>
  );
}
