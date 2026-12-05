"use client";

import clsx from "clsx";
import { useState } from "react";
import { initials } from "@/lib/client/format";
import type { Player, Team } from "@/lib/client/types";

const hex = (c?: string) => `#${(c ?? "6b7a71").replace("#", "")}`;

/** Real photo (Wikimedia Commons) cropped to the face; club-coloured initials when there is none. */
export function PlayerAvatar({ player, team, size = 48, className, ring }: { player?: Player | null; team?: Team | null; size?: number; className?: string; ring?: "gold" | "accent" | "bad" | null }) {
  const [broken, setBroken] = useState(false);
  const c1 = hex(team?.color);
  const showPhoto = player?.photoUrl && !broken;
  return (
    <span
      className={clsx(
        "relative inline-grid place-items-center shrink-0 overflow-hidden rounded-full",
        ring === "gold" && "ring-2 ring-gold ring-offset-2 ring-offset-ink",
        ring === "accent" && "ring-2 ring-accent ring-offset-2 ring-offset-ink",
        ring === "bad" && "ring-2 ring-bad ring-offset-2 ring-offset-ink",
        className,
      )}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(120% 120% at 30% 20%, ${c1}cc, ${c1}55 55%, #0f1411 100%)`,
      }}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={player!.photoUrl!} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="absolute inset-0 size-full object-cover object-[50%_18%] scale-110" />
      ) : (
        <span className="font-display font-semibold text-white/95" style={{ fontSize: size * 0.36 }}>
          {player ? initials(player.shortName.replace(/^[A-Z]\.\s*/, "") || player.name) : "?"}
        </span>
      )}
      <span className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_0_1px_rgb(255_255_255/0.14)]" />
    </span>
  );
}

export function Crest({ team, size = 20, className }: { team?: Team | null; size?: number; className?: string }) {
  if (!team?.logo) return <span className={clsx("inline-block rounded-full bg-white/10", className)} style={{ width: size, height: size }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={team.logo} alt={team.name} width={size} height={size} loading="lazy" className={clsx("inline-block object-contain shrink-0", className)} />;
}

export const POS_TONE: Record<string, string> = {
  // One chalk tone: yellow and red are the referee's, not the positions'.
  GK: "text-fg/80",
  DEF: "text-fg/80",
  MID: "text-fg/80",
  FWD: "text-fg/80",
};
