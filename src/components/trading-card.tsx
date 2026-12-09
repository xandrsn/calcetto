"use client";

import clsx from "clsx";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from "motion/react";
import { useRef, useState } from "react";
import { CARD_LIST, type CardDef, type CardRarity } from "@/lib/game/cards";
import { CardArt } from "./card-art";
import { Mark } from "./shell";

/**
 * Pachanga trading cards. Rarity is a material, not a hue:
 * common = matte slate, uncommon = brushed silver, rare = silver + holo art,
 * epic = pearl foil + full holo, legendary = gold foil.
 */

export const RARITY_LABEL: Record<CardRarity, string> = { common: "Común", uncommon: "Poco común", rare: "Rara", epic: "Épica", legendary: "Legendaria" };
export const CATEGORY: Record<string, string> = { attack: "Ataque", defense: "Defensa", boost: "Mejora", utility: "Utilidad" };
export const RARITY_RANK: Record<CardRarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };

const FRAME: Record<CardRarity, string> = {
  common: "linear-gradient(160deg, #44484e, #2b2e33 60%, #383b40)",
  uncommon: "linear-gradient(150deg, #eceded 0%, #8d9196 28%, #dcdee0 50%, #6c7075 74%, #d3d5d7 100%)",
  rare: "linear-gradient(150deg, #f4f5f6 0%, #9ea3a9 24%, #e6e8ea 46%, #7b8086 70%, #eef0f1 100%)",
  epic: "linear-gradient(135deg, #d9e2f2 0%, #f1dfe9 22%, #f5efd6 44%, #d6eee4 66%, #dcd9f2 88%, #d9e2f2 100%)",
  legendary: "linear-gradient(150deg, #fff3c2 0%, #d8a21c 26%, #fbe48c 48%, #a87a0c 72%, #f7dc7a 100%)",
};
const GEM: Record<CardRarity, string> = { common: "#8b8f94", uncommon: "#d9dbdd", rare: "#f3f1e7", epic: "#e7dcf0", legendary: "#f2c230" };
const NUMBER = new Map(CARD_LIST.map((c, i) => [c.id, i + 1]));

const pitch = "radial-gradient(120% 80% at 50% 0%, rgb(220 240 200 / 0.18), transparent 70%), linear-gradient(180deg, #2a6a3f, #1d5230 60%, #174528)";

/** Pointer-driven tilt + glare: sets --mx/--my for the foil and glare layers. */
function Tilt({ enabled = true, className, children }: { enabled?: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const rx = useSpring(useMotionValue(0), { stiffness: 220, damping: 20 });
  const ry = useSpring(useMotionValue(0), { stiffness: 220, damping: 20 });
  const reduce = useReducedMotion();
  const on = enabled && !reduce;
  function move(e: React.PointerEvent<HTMLDivElement>) {
    if (!on) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width;
    const py = (e.clientY - r.top) / r.height;
    rx.set((0.5 - py) * 16);
    ry.set((px - 0.5) * 20);
    el.style.setProperty("--mx", `${px * 100}%`);
    el.style.setProperty("--my", `${py * 100}%`);
    el.style.setProperty("--glare", "1");
  }
  function leave(e: React.PointerEvent<HTMLDivElement>) {
    rx.set(0);
    ry.set(0);
    e.currentTarget.style.setProperty("--glare", "0");
  }
  return (
    <motion.div ref={ref} style={on ? { rotateX: rx, rotateY: ry } : undefined} onPointerMove={move} onPointerLeave={leave} className={clsx("tcard [transform-style:preserve-3d]", className)}>
      {children}
    </motion.div>
  );
}

/** Each category has its "energy": a tint for the card body and a round type badge. */
const ENERGY: Record<string, { body: string; badge: string; ink: string; glyph: React.ReactNode }> = {
  attack: {
    body: "linear-gradient(170deg, #3a2221 0%, #241a1a 45%, #1b1a1c 100%)",
    badge: "radial-gradient(circle at 35% 30%, #ff8a7e, #d9362c 70%)",
    ink: "#ff968e",
    glyph: <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-5 1-9z" fill="currentColor" />,
  },
  defense: {
    body: "linear-gradient(170deg, #1e2a36 0%, #19212a 45%, #1a1c20 100%)",
    badge: "radial-gradient(circle at 35% 30%, #9cc8f0, #2f6da8 70%)",
    ink: "#a9cdf0",
    glyph: <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" fill="currentColor" />,
  },
  boost: {
    body: "linear-gradient(170deg, #2c2a1c 0%, #22211a 45%, #1b1c1d 100%)",
    badge: "radial-gradient(circle at 35% 30%, #ffe38a, #c9971a 70%)",
    ink: "#f2d47a",
    glyph: <path d="M13 2L5 14h6l-1 8 8-12h-6z" fill="currentColor" />,
  },
  utility: {
    body: "linear-gradient(170deg, #27223a 0%, #1f1c2a 45%, #1b1b1f 100%)",
    badge: "radial-gradient(circle at 35% 30%, #cdb8ff, #6c4fc4 70%)",
    ink: "#cbbaf5",
    glyph: <path d="M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z" fill="currentColor" />,
  },
};
const TARGET_LABEL: Record<string, string> = { none: "Tu equipo", own: "Uno de tus jugadores", rival: "Un entrenador rival", rivalPlayer: "Un jugador rival" };
/** Set symbol by rarity, bottom right like the real thing. */
const RARITY_MARK: Record<CardRarity, string> = { common: "●", uncommon: "◆", rare: "★", epic: "★★", legendary: "★★★" };

export type CardPhoto = { url: string; name: string; teamColor?: string | null; credit?: string | null };

function Badge({ category, size }: { category: string; size: number }) {
  const e = ENERGY[category] ?? ENERGY.boost;
  return (
    <span className="grid place-items-center rounded-full shrink-0 shadow-[inset_0_-2px_3px_rgb(0_0_0/0.35),0_1px_2px_rgb(0_0_0/0.5)] text-white/95" style={{ width: size, height: size, background: e.badge }}>
      <svg viewBox="0 0 24 24" style={{ width: size * 0.62, height: size * 0.62 }} aria-hidden>{e.glyph}</svg>
    </span>
  );
}

/**
 * A playing card in the Pokémon layout: name and power on top, the art in a
 * gilt window, a species-style strip, the effect box, then the set line.
 * `photo` swaps the chalk art for the real player the card is aimed at.
 */
export function TradingCard({ def, size = "sm", interactive = true, className, photo }: { def: CardDef; size?: "sm" | "lg"; interactive?: boolean; className?: string; photo?: CardPhoto | null }) {
  const sm = size === "sm";
  const attack = def.category === "attack";
  const holo = RARITY_RANK[def.rarity] >= 2;
  const full = RARITY_RANK[def.rarity] >= 3;
  const num = String(NUMBER.get(def.id) ?? 0).padStart(2, "0");
  const e = ENERGY[def.category] ?? ENERGY.boost;
  // Short powers sit up top like HP; long ones ("×3 si marca") are stamped on the art.
  const topPower = !sm && def.short.length <= 6;
  return (
    <div className={clsx("[perspective:900px]", className)}>
      <Tilt enabled={interactive} className={clsx("relative aspect-[5/7] w-full select-none", sm ? "rounded-[14px] p-[5px]" : "rounded-[20px] p-[8px]")}>
        {/* frame material = rarity */}
        <div className="absolute inset-0 rounded-[inherit] shadow-[0_18px_40px_-18px_rgb(0_0_0/0.8)]" style={{ background: FRAME[def.rarity] }} />
        {full && <div className="tcard-holo absolute inset-0 rounded-[inherit] opacity-60 mix-blend-soft-light" />}

        <div className={clsx("relative h-full flex flex-col overflow-hidden ring-1 ring-black/50", sm ? "rounded-[9px] px-2 pt-1.5 pb-2" : "rounded-[13px] px-3 pt-2.5 pb-2.5")} style={{ background: e.body }}>
          {/* name + power, like name + HP */}
          <div className="flex items-start gap-1.5">
            <div className="min-w-0 flex-1">
              {!sm && <p className="text-[10px] font-semibold uppercase tracking-[0.12em] leading-none mb-1" style={{ color: e.ink }}>{CATEGORY[def.category]}</p>}
              <p className={clsx("font-display font-bold leading-[1.02] tracking-[-0.02em]", sm ? "text-[14.5px] line-clamp-2 min-h-[2.04em]" : "text-[24px] line-clamp-2")}>{def.name}</p>
            </div>
            <div className={clsx("flex items-center gap-1 shrink-0", sm ? "pt-px" : "pt-3")}>
              {topPower && <span className="font-display font-bold tabular leading-none whitespace-nowrap text-[22px]" style={{ color: attack ? "#ff968e" : "#f3f1e7" }}>{def.short}</span>}
              <Badge category={def.category} size={sm ? 18 : 26} />
            </div>
          </div>

          {/* art window: gilt frame, chalk pitch or the real player */}
          <div className={clsx("relative mt-1.5 p-[2px] shadow-[0_3px_8px_rgb(0_0_0/0.45)]", sm ? "flex-1 min-h-0 rounded-[6px]" : "aspect-[10/7] rounded-[8px]")} style={{ background: "linear-gradient(135deg, #f6e7a8, #b98d22 40%, #f3dd8b 60%, #9c7414)" }}>
            <div className={clsx("relative h-full w-full overflow-hidden", sm ? "rounded-[4px]" : "rounded-[6px]")} style={{ background: photo ? `radial-gradient(90% 110% at 50% 0%, #${photo.teamColor ?? "3a3f45"}cc, #15171a 85%)` : pitch }}>
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo.url.replace(/width=\d+/, "width=480")} alt={photo.name} className="absolute inset-0 size-full object-cover object-[50%_18%]" loading="lazy" />
              ) : (
                <CardArt id={def.id} attack={attack} />
              )}
              {holo && <div className="tcard-holo tcard-holo-art absolute inset-0 mix-blend-color-dodge" />}
              {(sm || !topPower) && (
                <span className={clsx("absolute right-1 bottom-1 rounded-md font-display font-bold tabular leading-none shadow-[0_4px_10px_rgb(0_0_0/0.35)]", sm ? "text-[11.5px] px-1.5 py-1" : "text-[16px] px-2 py-1.5 right-2 bottom-2", attack ? "bg-bad text-white" : "bg-[#f3f1e7] text-[#17191c]")}>{def.short}</span>
              )}
              {photo && !sm && <span className="absolute left-1.5 bottom-1.5 rounded-md bg-black/55 backdrop-blur-sm px-1.5 py-0.5 text-[11px] font-semibold">{photo.name}</span>}
            </div>
          </div>

          {/* species strip */}
          <div className={clsx("mx-auto -mt-px rounded-b-[4px] text-center italic whitespace-nowrap shadow-[0_2px_4px_rgb(0_0_0/0.3)]", sm ? "px-1.5 py-[1px] text-[8.5px] w-[88%]" : "px-2 py-[2px] text-[10.5px] w-[86%]")} style={{ background: "linear-gradient(90deg, #a07a1a, #f0d98a 50%, #a07a1a)", color: "#2a2108" }}>
{TARGET_LABEL[def.target]}
          </div>

          {/* effect box */}
          {!sm && (
            <div className="mt-2.5 flex items-start gap-2">
              <Badge category={def.category} size={18} />
              <div className="min-w-0">
                <p className="text-[13px] font-bold leading-tight">{def.name}</p>
                <p className="mt-0.5 text-[13px] leading-snug text-[#f3f1e7]/80">{def.description}</p>
              </div>
            </div>
          )}

          {/* set line: target · rarity mark · number */}
          {sm ? (
            <div className="mt-auto pt-1.5 flex items-center gap-1 text-[10px] font-semibold leading-none">
              <span className="truncate" style={{ color: e.ink }}>{CATEGORY[def.category]}</span>
              <span className="ml-auto shrink-0 whitespace-nowrap" style={{ color: GEM[def.rarity] }}>{RARITY_MARK[def.rarity]} {RARITY_LABEL[def.rarity]}</span>
            </div>
          ) : (
            <div className="mt-auto pt-2 border-t border-white/10 grid grid-cols-[1fr_auto] gap-x-2 text-[10.5px] text-[#f3f1e7]/55">
              <span className="font-semibold" style={{ color: e.ink }}>Tipo: {CATEGORY[def.category]}</span>
              <span className="text-right font-semibold whitespace-nowrap" style={{ color: GEM[def.rarity] }}>{RARITY_MARK[def.rarity]} {RARITY_LABEL[def.rarity]}</span>
              <span>{photo?.credit ? `Foto: ${photo.credit.replace("Wikimedia Commons: ", "")}` : "Ilus. Pachanga"}</span>
              <span className="text-right tabular">{num}/{CARD_LIST.length}</span>
            </div>
          )}
        </div>

        {/* glare follows the pointer */}
        <div className="tcard-glare pointer-events-none absolute inset-0 rounded-[inherit]" />
      </Tilt>
    </div>
  );
}

export function CardBack({ className, small }: { className?: string; small?: boolean }) {
  return (
    <div className={clsx("relative aspect-[5/7] w-full overflow-hidden p-[5px]", small ? "rounded-[14px]" : "rounded-[20px]", className)} style={{ background: FRAME.common }}>
      <div className="relative h-full rounded-[inherit] bg-[#1b1e22] grid place-items-center overflow-hidden" style={{ borderRadius: small ? 10 : 15 }}>
        <svg viewBox="0 0 100 140" className="absolute inset-0 size-full" aria-hidden>
          <g fill="none" stroke="#f3f1e7" strokeOpacity="0.14" strokeWidth="0.8">
            <rect x="8" y="8" width="84" height="124" rx="4" />
            <path d="M8 70h84" />
            <circle cx="50" cy="70" r="18" />
            <path d="M30 8v18h40V8M30 132v-18h40v18" />
          </g>
        </svg>
        <Mark className={small ? "size-10" : "size-16"} />
      </div>
    </div>
  );
}

/** The matchday's sealed pack, then a one-by-one reveal. Rarest card last. */
export function PackOpening({ cards, matchday, onDone }: { cards: CardDef[]; matchday?: number; onDone: () => void }) {
  const order = [...cards].sort((a, b) => RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity]);
  const [stage, setStage] = useState<"sealed" | "open">("sealed");
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const reduce = useReducedMotion();
  const cur = order[i];
  const done = i >= order.length;

  function tap() {
    if (stage === "sealed") return setStage("open");
    if (done) return;
    if (!flipped) return setFlipped(true);
    setFlipped(false);
    setI(i + 1);
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[70] bg-[#121417]/95 backdrop-blur-md flex flex-col items-center justify-center px-6" onClick={tap}>
      <div className="relative w-[min(72vw,300px)]">
        <AnimatePresence>
          {stage === "sealed" && <SealedPack key="pack" matchday={matchday} count={cards.length} />}
        </AnimatePresence>

        {stage === "open" && !done && cur && (
          <AnimatePresence mode="popLayout">
            <motion.div
              key={i}
              initial={reduce ? { opacity: 0 } : { y: 120, opacity: 0, scale: 0.9 }}
              animate={{ y: 0, opacity: 1, scale: 1, transition: { type: "spring", stiffness: 260, damping: 24, delay: i === 0 ? 0.25 : 0 } }}
              exit={reduce ? { opacity: 0 } : { y: 260, x: (i - 2) * 30, scale: 0.3, opacity: 0, transition: { duration: 0.35, ease: [0.4, 0, 1, 1] } }}
              className="relative [perspective:1200px]"
            >
              {flipped && RARITY_RANK[cur.rarity] >= 2 && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1.25 }}
                  transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute inset-[-20%] rounded-full blur-2xl"
                  style={{ background: `radial-gradient(closest-side, ${cur.rarity === "legendary" ? "rgb(242 194 48 / 0.45)" : cur.rarity === "epic" ? "rgb(220 210 240 / 0.35)" : "rgb(243 241 231 / 0.22)"}, transparent)` }}
                />
              )}
              <motion.div
                className="relative [transform-style:preserve-3d]"
                initial={false}
                animate={{ rotateY: flipped ? 0 : 180 }}
                transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 160, damping: 18 }}
              >
                <div className="[backface-visibility:hidden]">
                  <TradingCard def={cur} size="lg" />
                </div>
                <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                  <CardBack />
                </div>
              </motion.div>
            </motion.div>
          </AnimatePresence>
        )}

        {stage === "open" && done && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-center">
            <p className="font-display text-[30px] font-semibold leading-tight">Sobre abierto</p>
            <p className="text-muted mt-2">Tus {cards.length} cartas ya están en la mano.</p>
          </motion.div>
        )}
      </div>

      {/* revealed so far */}
      {stage === "open" && (
        <div className="mt-8 flex gap-2 h-[78px]">
          {order.slice(0, i).map((c, k) => (
            <motion.div key={k} initial={{ opacity: 0, y: -20, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 24 }} className="w-[56px]">
              <MiniCard def={c} />
            </motion.div>
          ))}
        </div>
      )}

      <div className="mt-6 h-12 flex items-center">
        {stage === "sealed" && <p className="text-muted">Toca el sobre para abrirlo</p>}
        {stage === "open" && !done && <p className="text-muted tabular">{flipped ? "Toca para la siguiente" : "Toca para darle la vuelta"} · {i + 1} de {order.length}</p>}
        {stage === "open" && done && (
          <button onClick={(e) => { e.stopPropagation(); onDone(); }} className="h-12 px-6 rounded-xl bg-accent text-accent-ink font-semibold">
            Ver mi mano
          </button>
        )}
      </div>
      {!done && (
        <button onClick={(e) => { e.stopPropagation(); onDone(); }} className="absolute top-[max(16px,env(safe-area-inset-top))] right-4 h-11 px-4 rounded-xl text-sm text-muted hover:text-fg">
          Saltar
        </button>
      )}
    </motion.div>
  );
}

/** Thumbnail: frame material and art only. */
export function MiniCard({ def }: { def: CardDef }) {
  return (
    <div className="relative aspect-[5/7] rounded-[8px] p-[2px]" style={{ background: FRAME[def.rarity] }}>
      <div className="relative h-full rounded-[6px] overflow-hidden bg-[#1b1e22]">
        <div className="absolute inset-x-[3px] top-[3px] aspect-[10/7] rounded-[3px] overflow-hidden" style={{ background: pitch }}>
          <CardArt id={def.id} attack={def.category === "attack"} />
        </div>
      </div>
    </div>
  );
}

function SealedPack({ matchday, count }: { matchday?: number; count: number }) {
  const reduce = useReducedMotion();
  // Crimped foil edges top and bottom.
  const teeth = Array.from({ length: 26 }, (_, k) => k * 4);
  const crimp = `polygon(${teeth.map((x, k) => `${x}% ${k % 2 ? 0 : 3}%`).join(", ")}, 100% 97%, ${teeth.map((x, k) => `${100 - x}% ${k % 2 ? 97 : 100}%`).join(", ")})`;
  const stripClip = `polygon(${teeth.map((x, k) => `${x}% ${k % 2 ? 0 : 23}%`).join(", ")}, 100% 100%, 0 100%)`;
  return (
    <motion.div
      initial={{ y: 30, opacity: 0, scale: 0.94 }}
      animate={reduce ? { y: 0, opacity: 1, scale: 1 } : { y: [0, -6, 0], opacity: 1, scale: 1, transition: { y: { duration: 3.2, repeat: Infinity, ease: "easeInOut" }, default: { type: "spring", stiffness: 200, damping: 22 } } }}
      exit={{ opacity: 0, transition: { duration: 0.2, delay: 0.25 } }}
      className="[perspective:900px] cursor-pointer"
    >
      <Tilt className="relative aspect-[5/7.4]">
        {/* the strip that tears off */}
        <motion.div exit={reduce ? { opacity: 0 } : { y: -90, x: 40, rotate: 18, opacity: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } }} className="absolute inset-x-0 top-0 h-[13%] z-10" style={{ clipPath: stripClip, background: "linear-gradient(90deg, #8d9196, #e6e8ea 45%, #7b8086)" }}>
          <div className="absolute inset-x-0 bottom-0 border-b border-dashed border-black/40" />
        </motion.div>
        <div className="absolute inset-0" style={{ clipPath: crimp, background: "linear-gradient(160deg, #2b2f35 0%, #1a1d21 55%, #262a2f 100%)" }}>
          <div className="tcard-holo absolute inset-0 opacity-25 mix-blend-color-dodge" />
          <div className="absolute inset-x-0 top-[13%] h-px bg-white/10" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
            <Mark className="size-20" />
            <div>
              <p className="font-display text-[30px] font-semibold leading-none lowercase">pachanga</p>
              <p className="mt-2 text-sm text-muted">Sobre de la jornada {matchday ?? ""}</p>
            </div>
            <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-muted">{count} cartas</span>
          </div>
        </div>
        <div className="tcard-glare pointer-events-none absolute inset-0" style={{ clipPath: crimp }} />
      </Tilt>
    </motion.div>
  );
}
