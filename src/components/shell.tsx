"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "@/lib/client/store";
import { Countdown, spring } from "./ui";
import { IconAdmin, IconCalendar, IconCards, IconChat, IconHome, IconPitch, IconSettings, IconTrophy } from "./icons";
import { ChatPanel } from "./chat";

const NAV = [
  { href: "/", label: "Inicio", icon: IconHome },
  { href: "/plantilla", label: "Plantilla", icon: IconPitch },
  { href: "/jornada", label: "Jornada", icon: IconCalendar },
  { href: "/cartas", label: "Cartas", icon: IconCards },
  { href: "/clasificacion", label: "Liga", icon: IconTrophy },
];

const active = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

export function PhaseChip({ className }: { className?: string }) {
  const { state } = useStore();
  if (!state) return null;
  const e = state.editable;
  const l = state.live;
  let label: React.ReactNode = "Temporada en pausa";
  let tone = "bg-white/8 text-muted";
  if (e?.phase === "cards" && e.lockAt) {
    label = <>J{e.number} · cartas · cierra en <Countdown to={e.lockAt} /></>;
    tone = "bg-info/15 text-info";
  } else if (e?.canEditTeam && e.cardsOpenAt) {
    label = <>J{e.number} · prepara tu equipo · <Countdown to={e.cardsOpenAt} /></>;
    tone = "bg-accent/15 text-accent";
  } else if (l) {
    label = <>J{l.number} · en juego</>;
    tone = "bg-good/15 text-good";
  }
  return (
    <span className={clsx("inline-flex items-center gap-2 h-8 px-3 rounded-full text-xs font-semibold", tone, className)}>
      <span className="relative flex size-2">
        <span className="absolute inset-0 rounded-full bg-current opacity-60 animate-ping" />
        <span className="relative size-2 rounded-full bg-current" />
      </span>
      {label}
    </span>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="fixed z-[60] left-1/2 -translate-x-1/2 top-[max(14px,env(safe-area-inset-top))] flex flex-col items-center gap-2 pointer-events-none w-[min(92vw,420px)]">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} layout initial={{ opacity: 0, y: -14, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10, scale: 0.96 }} transition={spring}
            className={clsx("glass-strong rounded-2xl px-4 py-3 text-sm font-medium", t.tone === "error" ? "text-bad" : "text-fg")}>
            {t.msg}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { state } = useStore();
  const me = state?.me;
  return (
    <div className="min-h-dvh">
      <Toasts />
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[244px] flex-col p-4">
        <div className="glass rounded-[26px] flex-1 flex flex-col p-3">
          <Link href="/" className="flex items-center gap-2.5 px-3 pt-3 pb-6">
            <span className="size-7 rounded-full bg-accent grid place-items-center text-accent-ink font-display font-bold">C</span>
            <span className="font-display text-2xl font-semibold uppercase tracking-tight">Calcetto</span>
          </Link>
          <nav className="flex flex-col gap-1">
            {[...NAV, ...(me?.isAdmin ? [{ href: "/admin", label: "Admin", icon: IconAdmin }] : [])].map((n) => {
              const on = active(path, n.href);
              return (
                <Link key={n.href} href={n.href} className={clsx("relative flex items-center gap-3 h-11 px-3 rounded-2xl text-[15px] font-medium transition-colors", on ? "text-fg" : "text-muted hover:text-fg")}>
                  {on && <motion.span layoutId="side-nav" transition={spring} className="absolute inset-0 rounded-2xl bg-white/[0.08] shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]" />}
                  <n.icon className="relative size-5" />
                  <span className="relative">{n.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto">
            <Link href="/ajustes" className="flex items-center gap-3 p-3 rounded-2xl hover:bg-white/5">
              <span className="size-9 rounded-full bg-white/10 grid place-items-center font-display text-lg">{me?.username?.[0]?.toUpperCase() ?? "·"}</span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold truncate">{me?.username ?? ""}</span>
                <span className="block text-xs text-muted">Ajustes y avisos</span>
              </span>
            </Link>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-30 px-4 pt-[max(10px,env(safe-area-inset-top))] pb-2">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="font-display text-2xl font-semibold uppercase tracking-tight">Calcetto</Link>
          <div className="flex items-center gap-1.5">
            <Link href="/chat" aria-label="Chat" className={clsx("size-10 grid place-items-center rounded-full glass", path === "/chat" && "text-accent")}><IconChat className="size-5" /></Link>
            <Link href="/ajustes" aria-label="Ajustes" className="size-10 grid place-items-center rounded-full glass"><IconSettings className="size-5" /></Link>
          </div>
        </div>
        <PhaseChip className="mt-2" />
      </header>

      <div className="lg:pl-[244px] xl:pr-[360px]">
        <main className="mx-auto max-w-[880px] px-4 sm:px-6 lg:px-8 pt-2 lg:pt-8 pb-32 lg:pb-16">
          <div className="hidden lg:flex mb-6"><PhaseChip /></div>
          {children}
        </main>
      </div>

      {/* Desktop chat rail */}
      <aside className="hidden xl:flex fixed inset-y-0 right-0 w-[360px] p-4">
        <div className="glass rounded-[26px] flex-1 flex flex-col overflow-hidden"><ChatPanel /></div>
      </aside>

      {/* Mobile tab bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))]">
        <div className="glass-strong rounded-[26px] grid grid-cols-5 p-1.5">
          {NAV.map((n) => {
            const on = active(path, n.href);
            return (
              <Link key={n.href} href={n.href} className={clsx("relative flex flex-col items-center justify-center gap-0.5 h-14 rounded-[20px] text-[10.5px] font-semibold transition-colors", on ? "text-accent-ink" : "text-muted")}>
                {on && <motion.span layoutId="tab-nav" transition={spring} className="absolute inset-0 rounded-[20px] bg-accent" />}
                <n.icon className="relative size-[22px]" />
                <span className="relative">{n.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
