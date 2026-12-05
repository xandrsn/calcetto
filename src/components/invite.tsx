"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import clsx from "clsx";
import { Button } from "./ui";

/** "ABC234" → "ABC 234": easier to read out loud. */
export const fmtCode = (c: string) => `${c.slice(0, 3)} ${c.slice(3)}`;

/** The league code, big, with copy and share. Used on creation and inside the app. */
export function InviteCode({ code, league, className }: { code: string; league: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const text = `Únete a mi liga «${league}» en Calcetto: entra en ${typeof window !== "undefined" ? window.location.origin : ""} y usa el código ${code}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  }
  async function share() {
    try {
      await navigator.share({ title: `Liga ${league}`, text });
    } catch {}
  }
  const canShare = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <div className={className}>
      <button onClick={copy} className="group w-full rounded-[16px] bg-black/20 ring-1 ring-inset ring-white/10 hover:ring-white/20 transition py-5 text-center" aria-label={`Copiar código ${code}`}>
        <span className="block font-display text-[40px] leading-none font-semibold tracking-[0.12em] tabular">{fmtCode(code)}</span>
        <span className="relative block h-5 mt-2 text-sm text-muted overflow-hidden">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={copied ? "y" : "n"} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={{ duration: 0.18 }} className={clsx("absolute inset-x-0", copied && "text-good")}>
              {copied ? "Código copiado" : "Toca para copiar"}
            </motion.span>
          </AnimatePresence>
        </span>
      </button>
      {canShare && (
        <Button variant="ghost" className="mt-3 w-full" onClick={share}>
          Compartir invitación
        </Button>
      )}
    </div>
  );
}
