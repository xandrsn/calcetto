"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "@/lib/client/store";
import { Countdown, spring, useNow } from "./ui";
import { IconCalendar, IconCards, IconChat, IconHome, IconPitch, IconSettings, IconShirt, IconTrophy } from "./icons";
import { ChatPanel, useChatUnread } from "./chat";
import { Tour } from "./tour";

const NAV = [
  { href: "/", label: "Inicio", icon: IconHome },
  { href: "/plantilla", label: "Plantilla", icon: IconPitch },
  { href: "/jornada", label: "Jornada", icon: IconCalendar },
  { href: "/cartas", label: "Cartas", icon: IconCards },
  { href: "/clasificacion", label: "Clasificación", icon: IconTrophy },
];

const active = (path: string, href: string) => (href === "/" ? path === "/" : path.startsWith(href));

/** The centre circle and spot, drawn in chalk: the app's mark. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={clsx("size-7", className)} aria-hidden>
      <circle cx="16" cy="16" r="11.5" fill="none" stroke="currentColor" strokeWidth="2.2" />
      <path d="M16 2v28" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="2.6" fill="var(--color-gold)" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-2", className)}>
      <Mark />
      <span className="font-display text-[22px] font-bold leading-none">pachanga</span>
    </span>
  );
}

/** Where the matchday stands, in one line. Colour = phase. */
export function PhaseChip({ className, ...rest }: { className?: string; "data-tour"?: string }) {
  const { state } = useStore();
  const now = useNow(30_000);
  if (!state) return null;
  const e = state.editable;
  const l = state.live;
  let what: React.ReactNode = "Sin jornada programada";
  let when: React.ReactNode = null;
  let dot = "bg-faint";
  const deadline = e?.phase === "cards" ? e.lockAt : e?.canEditTeam ? e.cardsOpenAt : null;
  // Last hour: the chip turns into the yellow card. Minutes matter now.
  const urgent = !!deadline && new Date(deadline).getTime() - now < 3_600_000 && new Date(deadline).getTime() > now;
  if (e?.phase === "cards" && e.lockAt) {
    what = "cartas abiertas";
    when = <>cierran en <Countdown to={e.lockAt} /></>;
    dot = "bg-info";
  } else if (e?.canEditTeam && e.cardsOpenAt) {
    what = "alineaciones abiertas";
    when = <>cierran en <Countdown to={e.cardsOpenAt} /></>;
    dot = "bg-gold";
  } else if (l) {
    what = "en juego";
    dot = "bg-good";
  }
  const n = e?.number ?? l?.number;
  // One matchday being played while the next one is already open: say both.
  if (l && e && l.number !== e.number) {
    return (
      <span {...rest} className={clsx("inline-flex items-center gap-2 text-[13px] leading-none whitespace-nowrap", className)}>
        <span className="size-2 rounded-full bg-good animate-pulse" />
        <span className="font-semibold">J{l.number}</span>
        <span className="text-muted">en juego</span>
        <span className="mx-0.5 h-3 w-px bg-line" />
        <span className={clsx("size-2 rounded-full", dot)} />
        <span className="font-semibold">J{e.number}</span>
        {when ? <span className={clsx("tabular", urgent ? "text-gold font-semibold" : "text-muted")}>{when}</span> : <span className="text-muted">{what}</span>}
      </span>
    );
  }
  return (
    <span {...rest} className={clsx("inline-flex items-center gap-2 text-[13px] leading-none", className)}>
      <span className={clsx("size-2 rounded-full", dot, urgent && "animate-pulse")} />
      {n && <span className="font-semibold">Jornada {n}</span>}
      <span className="text-muted">{what}</span>
      {when && <span className={clsx("tabular", urgent ? "text-gold font-semibold" : "text-muted")}>{when}</span>}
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
  const unread = useChatUnread();
  // Desktop has room for Jugadores in the column; on phones it lives in the top bar.
  const nav = [...NAV.slice(0, 2), { href: "/jugadores", label: "Jugadores", icon: IconShirt }, ...NAV.slice(2)];
  return (
    <div className="min-h-dvh">
      <Toasts />
      <Tour />
      {/* Desktop sidebar: a quiet column, not a floating card. */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-[232px] flex-col px-5 py-7 border-r border-line">
        <Link href="/" className="px-2"><Wordmark /></Link>
        <nav className="mt-10 flex flex-col gap-0.5">
          {nav.map((n) => {
            const on = active(path, n.href);
            return (
              <Link key={n.href} href={n.href} data-tour={n.href} className={clsx("relative flex items-center gap-3 h-10 pl-4 pr-2 text-[15px] transition-colors duration-200", on ? "text-fg font-semibold" : "text-muted hover:text-fg")}>
                {on && <motion.span layoutId="side-nav" transition={spring} className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent" />}
                <n.icon className="size-[18px]" />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <Link href="/ajustes" className={clsx("mt-auto flex items-center gap-3 px-2 py-2 rounded-xl transition-colors", path === "/ajustes" ? "bg-white/[0.07]" : "hover:bg-white/[0.05]")}>
          <span className="size-9 rounded-full bg-accent text-accent-ink grid place-items-center font-display text-lg font-bold">{me?.username?.[0]?.toUpperCase() ?? ""}</span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold truncate">{me?.username ?? ""}</span>
            <span className="block text-xs text-muted">Ajustes y avisos</span>
          </span>
        </Link>
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-30 px-4 pt-[max(12px,env(safe-area-inset-top))] pb-3 bg-gradient-to-b from-[#17191c] via-[#17191c]/85 to-transparent">
        <div className="flex items-center justify-between gap-2">
          <Link href="/"><Wordmark /></Link>
          <div className="flex items-center">
            <Link href="/jugadores" aria-label="Jugadores" className={clsx("size-10 grid place-items-center rounded-full transition-colors", path === "/jugadores" ? "text-fg bg-white/[0.08]" : "text-muted hover:text-fg")}><IconShirt className="size-[22px]" /></Link>
            <Link href="/chat" aria-label="Chat" data-tour="chat" className={clsx("relative size-10 grid place-items-center rounded-full transition-colors", path === "/chat" ? "text-fg bg-white/[0.08]" : "text-muted hover:text-fg")}><IconChat className="size-[22px]" />{unread && path !== "/chat" && <span className="absolute top-2 right-2 size-2.5 rounded-full bg-fg ring-2 ring-[#17191c]" aria-label="Mensajes nuevos" />}</Link>
            <Link href="/ajustes" aria-label="Ajustes" className={clsx("size-10 grid place-items-center rounded-full transition-colors", path === "/ajustes" ? "text-fg bg-white/[0.08]" : "text-muted hover:text-fg")}><IconSettings className="size-[22px]" /></Link>
          </div>
        </div>
        <PhaseChip className="mt-3" data-tour="phase" />
      </header>

      <div className="lg:pl-[232px] xl:pr-[340px]">
        <main className="mx-auto max-w-[820px] px-4 sm:px-6 lg:px-10 pt-3 lg:pt-9 pb-32 lg:pb-16">
          <div className="hidden lg:flex mb-8"><PhaseChip data-tour="phase" /></div>
          {children}
        </main>
      </div>

      {/* Desktop chat rail */}
      <aside data-tour="chat" className="hidden xl:flex fixed inset-y-0 right-0 w-[340px] flex-col border-l border-line bg-black/10">
        <ChatPanel />
      </aside>

      {/* Mobile tab bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))]">
        <div className="glass-strong rounded-[22px] grid grid-cols-5 px-1">
          {NAV.map((n) => {
            const on = active(path, n.href);
            return (
              <Link key={n.href} href={n.href} data-tour={n.href} className={clsx("relative flex flex-col items-center justify-center gap-1 h-[60px] text-[11px] transition-colors duration-200", on ? "text-fg font-semibold" : "text-faint")}>
                {on && <motion.span layoutId="tab-nav" transition={spring} className="absolute top-0 h-[3px] w-8 rounded-b-full bg-accent" />}
                <motion.span animate={{ y: on ? -1 : 0 }} transition={spring}><n.icon className="size-[22px]" /></motion.span>
                {n.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
