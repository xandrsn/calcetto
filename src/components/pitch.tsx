"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useStore } from "@/lib/client/store";
import type { Player } from "@/lib/client/types";
import { PlayerAvatar } from "./player";
import { spring } from "./ui";
import { IconLock, IconStar } from "./icons";

export type Slot = { player: Player; captain?: boolean; locked?: boolean; badge?: React.ReactNode; dim?: boolean };

/** Formation rows bottom→top: GK, DEF, MID, FWD. Shared-layout ids make swaps glide. */
export function Pitch({ rows, onPick, selected, layoutPrefix = "p" }: { rows: Slot[][]; onPick?: (p: Player) => void; selected?: string | null; layoutPrefix?: string }) {
  return (
    <div className="pitch relative rounded-[26px] overflow-hidden border border-white/10 shadow-[inset_0_1px_0_rgb(255_255_255/0.08)] aspect-[4/5] sm:aspect-[5/5] lg:aspect-[16/13]">
      <PitchLines />
      <div className="absolute inset-0 flex flex-col-reverse justify-around py-[4%]">
        {rows.map((row, r) => (
          <div key={r} className="flex justify-evenly items-start px-[2%]">
            {row.map((s) => (
              <PitchPlayer key={s.player.id} slot={s} onPick={onPick} selected={selected === s.player.id} layoutId={`${layoutPrefix}-${s.player.id}`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function PitchPlayer({ slot, onPick, selected, layoutId }: { slot: Slot; onPick?: (p: Player) => void; selected: boolean; layoutId: string }) {
  const { teams } = useStore();
  const p = slot.player;
  return (
    <motion.button
      layoutId={layoutId}
      transition={spring}
      whileTap={{ scale: 0.94 }}
      onClick={() => onPick?.(p)}
      className={clsx("relative flex flex-col items-center gap-1 w-[19%] max-w-[96px] outline-none", slot.dim && "opacity-45")}
    >
      <span className="relative">
        <PlayerAvatar player={p} team={teams.get(p.teamId)} size={58} className="!size-[clamp(40px,12vw,64px)] shadow-[0_10px_24px_-8px_rgb(0_0_0/0.7)]" ring={selected ? "accent" : slot.captain ? "gold" : null} />
        {slot.captain && (
          <span className="absolute -top-1 -right-1 size-5 rounded-full bg-gold text-ink grid place-items-center shadow"><IconStar className="size-3" /></span>
        )}
        {slot.locked && (
          <span className="absolute -bottom-0.5 -right-1 size-5 rounded-full bg-ink/90 text-muted grid place-items-center border border-white/15"><IconLock className="size-3" /></span>
        )}
        {slot.badge && <span className="absolute -bottom-1 -left-2">{slot.badge}</span>}
      </span>
      <span className="max-w-full truncate rounded-md bg-black/45 backdrop-blur px-1.5 py-0.5 text-[11px] sm:text-xs font-semibold leading-tight">
        {p.shortName.replace(/^[A-ZÁÉÍÓÚ]\.\s*/, "")}
      </span>
    </motion.button>
  );
}

function PitchLines() {
  return (
    <svg viewBox="0 0 100 125" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
      <g fill="none" stroke="rgb(255 255 255 / 0.16)" strokeWidth="0.35">
        <rect x="4" y="4" width="92" height="117" rx="1" />
        <path d="M4 62.5h92" />
        <circle cx="50" cy="62.5" r="10" />
        <rect x="26" y="4" width="48" height="17" />
        <rect x="38" y="4" width="24" height="6" />
        <rect x="26" y="104" width="48" height="17" />
        <rect x="38" y="115" width="24" height="6" />
        <path d="M41 21a10 10 0 0 0 18 0M41 104a10 10 0 0 1 18 0" />
      </g>
    </svg>
  );
}
