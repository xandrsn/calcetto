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

const RARITY_LABEL: Record<CardRarity, string> = { common: "Común", uncommon: "Poco común", rare: "Rara", epic: "Épica", legendary: "Legendaria" };
const CATEGORY: Record<string, string> = { attack: "Ataque", defense: "Defensa", boost: "Mejora", utility: "Utilidad" };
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

export function TradingCard({ def, size = "sm", interactive = true, className }: { def: CardDef; size?: "sm" | "lg"; interactive?: boolean; className?: string }) {
  const sm = size === "sm";
  const attack = def.category === "attack";
  const holo = RARITY_RANK[def.rarity] >= 2;
  const full = RARITY_RANK[def.rarity] >= 3;
  const num = String(NUMBER.get(def.id) ?? 0).padStart(2, "0");
  return (
    <div className={clsx("[perspective:900px]", className)}>
      <Tilt enabled={interactive} className={clsx("relative aspect-[5/7] w-full select-none", sm ? "rounded-[14px] p-[4px]" : "rounded-[20px] p-[6px]")}>
        {/* frame material */}
        <div className="absolute inset-0 rounded-[inherit] shadow-[0_18px_40px_-18px_rgb(0_0_0/0.8)]" style={{ background: FRAME[def.rarity] }} />
        {full && <div className="tcard-holo absolute inset-0 rounded-[inherit] opacity-60 mix-blend-soft-light" />}

        <div className={clsx("relative h-full flex flex-col overflow-hidden bg-[#1b1e22] ring-1 ring-black/40", sm ? "rounded-[10px] p-2" : "rounded-[15px] p-3")}>
          <p className={clsx("font-display font-semibold leading-[1.02] line-clamp-2", sm ? "text-[16px] min-h-[2.04em]" : "text-[26px]")}>{def.name}</p>

          <div className={clsx("relative mt-2 overflow-hidden ring-1 ring-black/50", sm ? "flex-1 min-h-0 rounded-[6px]" : "aspect-[10/7] rounded-[9px]")} style={{ background: pitch }}>
            <CardArt id={def.id} attack={attack} />
            {holo && <div className="tcard-holo tcard-holo-art absolute inset-0 mix-blend-color-dodge" />}
            {/* the card's power, stamped on the art */}
            <span className={clsx("absolute right-1.5 bottom-1.5 rounded-md font-display font-bold tabular leading-none shadow-[0_4px_10px_rgb(0_0_0/0.35)]", attack ? "bg-bad text-white" : "bg-[#f3f1e7] text-[#17191c]", sm ? "text-[12px] px-1.5 py-1" : "text-[16px] px-2 py-1.5")}>{def.short}</span>
          </div>

          <div className={clsx("flex items-center gap-1.5 font-semibold whitespace-nowrap", sm ? "mt-2 mb-0.5 text-[11px]" : "mt-3 text-[12px]")}>
            <span className="size-2 rotate-45 rounded-[2px]" style={{ background: GEM[def.rarity] }} />
            <span className={attack ? "text-[#ff968e]" : "text-[#f3f1e7]/80"}>{CATEGORY[def.category]}</span>
            {!sm && <span className="text-[#f3f1e7]/50">·</span>}
            {!sm && <span className="text-[#f3f1e7]/70">{RARITY_LABEL[def.rarity]}</span>}
            {sm && <span className="ml-auto text-[#f3f1e7]/50 tabular font-normal">{num}</span>}
          </div>

          {!sm && <p className="mt-2 text-[14px] leading-snug text-[#f3f1e7]/75">{def.description}</p>}

          {!sm && (
            <div className="mt-auto pt-2 border-t border-white/10 flex items-center justify-between text-[#f3f1e7]/50 tabular text-[11px]">
              <span>Pachanga 25/26</span>
              <span>{num}/{CARD_LIST.length}</span>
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
