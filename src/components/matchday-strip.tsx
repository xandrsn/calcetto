"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { spring } from "./ui";

const AROUND = 2;
const day = (d?: string | null) => (d ? new Date(d).toLocaleDateString("es-ES", { day: "numeric", month: "short" }).replace(".", "") : "");

/**
 * The chosen matchday with a couple either side, in the order they're played
 * (a rearranged round can come before a lower number). Arrows step one at a time.
 */
export function MatchdayStrip({
  list,
  value,
  current,
  onChange,
  dates,
  layoutId = "md-strip",
}: {
  list: number[];
  value: number;
  current: number | null;
  onChange: (n: number) => void;
  dates?: Record<string, string | null>;
  layoutId?: string;
}) {
  const i = Math.max(0, list.indexOf(value));
  const from = Math.max(0, Math.min(i - AROUND, list.length - (AROUND * 2 + 1)));
  const shown = list.slice(from, from + AROUND * 2 + 1);
  const step = (d: number) => list[i + d] != null && onChange(list[i + d]);
  const arrow = "shrink-0 size-11 grid place-items-center rounded-[10px] text-muted hover:text-fg hover:bg-white/[0.05] disabled:opacity-25 disabled:pointer-events-none transition-colors duration-200";

  return (
    <div className="flex items-center gap-1" aria-label="Jornadas">
      <button type="button" className={arrow} onClick={() => step(-1)} disabled={i <= 0} aria-label="Jornada anterior">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
      </button>
      <div className="flex-1 grid gap-1" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }} role="tablist">
        <AnimatePresence initial={false} mode="popLayout">
        {shown.map((m) => {
          const on = m === value;
          return (
            <motion.button
              key={m}
              layout="position"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ type: "spring", duration: 0.32, bounce: 0 }}
              role="tab"
              aria-selected={on}
              onClick={() => onChange(m)}
              className={clsx(
                "relative h-12 rounded-[10px] flex flex-col items-center justify-center leading-none transition-colors duration-200",
                on ? "text-accent-ink" : "text-muted hover:text-fg hover:bg-white/[0.04]",
              )}
            >
              {on && <motion.span layoutId={layoutId} transition={spring} className="absolute inset-0 rounded-[10px] bg-accent" />}
              <span className="relative text-sm font-semibold tabular">J{m}</span>
              {dates && <span className={clsx("relative mt-1 text-[10.5px] tabular", on ? "text-accent-ink/70" : "text-faint")}>{day(dates[m])}</span>}
              {m === current && !on && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-gold" aria-label="Jornada actual" />}
            </motion.button>
          );
        })}
        </AnimatePresence>
      </div>
      <button type="button" className={arrow} onClick={() => step(1)} disabled={i >= list.length - 1} aria-label="Jornada siguiente">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
      </button>
    </div>
  );
}
