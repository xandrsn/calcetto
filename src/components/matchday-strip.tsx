"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useEffect, useRef } from "react";
import { spring } from "./ui";

/** Horizontal strip of matchdays; the chosen one scrolls into view. */
export function MatchdayStrip({ list, value, current, onChange, layoutId = "md-strip" }: { list: number[]; value: number; current: number | null; onChange: (n: number) => void; layoutId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-md="${value}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [value]);
  return (
    <div ref={ref} className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Jornadas">
      {list.map((m) => {
        const on = m === value;
        return (
          <button
            key={m}
            data-md={m}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(m)}
            className={clsx(
              "relative shrink-0 h-10 min-w-11 px-3 rounded-[10px] text-sm font-semibold tabular transition-colors duration-200",
              on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg",
            )}
          >
            {on && <motion.span layoutId={layoutId} transition={spring} className="absolute inset-0 rounded-[10px] bg-accent" />}
            <span className="relative">J{m}</span>
            {m === current && !on && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-gold" aria-label="Jornada actual" />}
          </button>
        );
      })}
    </div>
  );
}

