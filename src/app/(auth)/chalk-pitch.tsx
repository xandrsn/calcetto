"use client";

import { motion } from "motion/react";

const draw = (delay: number) => ({
  initial: { pathLength: 0, opacity: 0 },
  animate: { pathLength: 1, opacity: 1 },
  transition: { pathLength: { duration: 1.4, delay, ease: [0.65, 0, 0.35, 1] as const }, opacity: { duration: 0.2, delay } },
});

/** Half a pitch, seen from above, drawn in chalk once when the page opens. */
export function ChalkPitch({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid meet" className={className} aria-hidden>
      <g fill="none" stroke="var(--color-fg)" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke">
        <motion.path d="M20 290 V20 H380 V290" {...draw(0)} />
        <motion.path d="M20 290 H380" {...draw(0.15)} />
        <motion.path d="M245 290 A45 45 0 0 0 155 290" {...draw(0.6)} />
        <motion.path d="M110 20 V110 H290 V20" {...draw(0.45)} />
        <motion.path d="M160 20 V50 H240 V20" {...draw(0.7)} />
        <motion.path d="M170 110 A40 40 0 0 0 230 110" {...draw(0.9)} />
        <motion.path d="M20 32 A12 12 0 0 0 32 20 M368 20 A12 12 0 0 0 380 32" {...draw(1)} />
      </g>
      <motion.circle cx="200" cy="80" r="3" fill="var(--color-gold)" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.6, type: "spring", stiffness: 400, damping: 18 }} />
      <motion.circle cx="200" cy="290" r="3" fill="var(--color-fg)" fillOpacity="0.7" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.5, type: "spring", stiffness: 400, damping: 18 }} />
    </svg>
  );
}
