"use client";

import clsx from "clsx";
import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { CAPTAIN_MULT, QUINIELA_CORRECT, QUINIELA_PLENO } from "@/lib/game/rules";
import { PACK_SIZE } from "@/lib/game/cards";
import { Button, soft } from "./ui";
import { IconCalendar, IconCards, IconChat, IconPitch, IconTrophy } from "./icons";
import { Mark } from "./shell";

type Step = {
  /** Page shown behind the step. */
  href: string;
  /** `data-tour` anchor to light up: where this lives in the app. */
  spot?: string;
  icon?: React.ComponentType<{ className?: string }>;
  kicker: string;
  title: string;
  body: React.ReactNode;
};

const PHASES = ["Alineaciones", "Cartas", "Partidos", "Puntos"];

const STEPS: Step[] = [
  {
    href: "/",
    kicker: "Bienvenido a Pachanga",
    title: "Un fantasy de LaLiga con tus amigos.",
    body: (
      <>
        <p>Cada jornada tiene cuatro fases. Te lo enseñamos en un minuto.</p>
        <ol className="mt-4 grid grid-cols-4 gap-1.5 text-center text-[12px]">
          {PHASES.map((p, i) => (
            <li key={p} className="rounded-xl border border-line px-0.5 py-2.5 text-[11px] sm:text-[12px]">
              <span className="block font-display text-lg font-semibold text-fg tabular">{i + 1}</span>
              {p}
            </li>
          ))}
        </ol>
      </>
    ),
  },
  {
    href: "/plantilla",
    spot: "/plantilla",
    icon: IconPitch,
    kicker: "1 · Plantilla",
    title: "Ficha 16 jugadores y elige once.",
    body: (
      <p>
        2 porteros, 5 defensas, 5 medios y 4 delanteros. Elige formación, titulares y un capitán, que puntúa ×{CAPTAIN_MULT}. Cada jugador puntúa como en LaLiga Fantasy:
        goles, asistencias, portería a cero, paradas, tarjetas…
      </p>
    ),
  },
  {
    href: "/jornada",
    spot: "/jornada",
    icon: IconCalendar,
    kicker: "1 · Jornada",
    title: "Quiniela y apuestas.",
    body: (
      <p>
        Quiniela: {QUINIELA_CORRECT} puntos por acierto y {QUINIELA_PLENO} extra si haces pleno. Apuestas: preguntas sobre los cinco partidos gordos, y cada entrenador de la liga puede
        añadir la suya. Quien acierta se lleva los puntos de quien falla.
      </p>
    ),
  },
  {
    href: "/cartas",
    spot: "/cartas",
    icon: IconCards,
    kicker: "2 · Cartas",
    title: "Al cerrar las alineaciones, abres un sobre.",
    body: (
      <p>
        Te tocan {PACK_SIZE} cartas. Juégalas a tu favor o contra un rival antes de que empiece la jornada. Las que no uses caducan, y tu capitán te protege de algunas.
      </p>
    ),
  },
  {
    href: "/",
    spot: "phase",
    kicker: "3 · Partidos",
    title: "Arriba, siempre: qué toca y cuánto queda.",
    body: <p>Esta línea te dice la fase de la jornada y el tiempo que te queda. Mientras se juega, sigues los puntos de tu equipo en directo en Inicio.</p>,
  },
  {
    href: "/clasificacion",
    spot: "/clasificacion",
    icon: IconTrophy,
    kicker: "4 · Puntos",
    title: "Clasificación: quién va primero.",
    body: <p>Cuando acaban los partidos se reparten los puntos de equipo, quiniela, apuestas y cartas. Aquí está la clasificación, y desde aquí invitas a tus amigos.</p>,
  },
  {
    href: "/",
    spot: "chat",
    icon: IconChat,
    kicker: "Chat",
    title: "Y el chat, para picarse.",
    body: <p>Escribe @nombre para avisar a alguien. En Actividad verás qué cartas se juegan y quién gana cada jornada.</p>,
  },
];

/** Rect of the visible element carrying the step's anchor, if any. */
function useSpot(spot: string | undefined, path: string) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    let raf = 0;
    const measure = () => {
      const el = !spot ? undefined : [...document.querySelectorAll<HTMLElement>(`[data-tour="${spot}"]`)].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const r = el?.getBoundingClientRect() ?? null;
      setRect((old) => (old && r && old.x === r.x && old.y === r.y && old.width === r.width && old.height === r.height ? old : r));
      raf = requestAnimationFrame(measure);
    };
    raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [spot, path]);
  return rect;
}

/**
 * First-run tour. Walks through the app page by page, lighting up where each
 * thing lives in the navigation. Shown until finished or skipped; Ajustes can
 * bring it back.
 */
export function Tour() {
  const { state, refresh } = useStore();
  const router = useRouter();
  const path = usePathname();
  const [i, setI] = useState(0);
  const [closed, setClosed] = useState(false);
  const open = !!state?.me?.tutorial && !closed;
  const step = STEPS[i];
  const rect = useSpot(open ? step.spot : undefined, path);

  useEffect(() => {
    if (open && path !== step.href) router.push(step.href);
  }, [open, step.href, path, router]);

  const finish = useCallback(
    (to?: string) => {
      setClosed(true);
      api("/api/me", { method: "PATCH", body: { tutorial: "done" } })
        .then(() => refresh())
        .catch(() => {});
      if (to) router.push(to);
    },
    [refresh, router],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setI((n) => Math.min(n + 1, STEPS.length - 1));
      if (e.key === "ArrowLeft") setI((n) => Math.max(n - 1, 0));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, finish]);

  const last = i === STEPS.length - 1;
  const needsSquad = (state?.squad.length ?? 0) < 16;
  const pad = 6;

  return (
    <AnimatePresence>
      {open && (
        <motion.div key="tour" className="fixed inset-0 z-[70]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-modal aria-label="Cómo funciona Pachanga">
          {/* The dim, with a chalk-ringed hole over where this step lives. */}
          {rect ? (
            <motion.div
              className="absolute rounded-2xl ring-2 ring-fg/90 pointer-events-none"
              style={{ boxShadow: "0 0 0 200vmax rgb(10 11 13 / 0.72)" }}
              initial={false}
              animate={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
              transition={soft}
            />
          ) : (
            <div className="absolute inset-0 bg-[rgb(10_11_13/0.72)]" />
          )}

          <div className="absolute inset-x-0 bottom-[calc(max(10px,env(safe-area-inset-bottom))+76px)] lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 lg:left-[232px] xl:right-[340px] px-3 flex justify-center">
            <motion.div layout transition={soft} className="glass-strong w-full max-w-[420px] rounded-[24px] p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[13px] text-muted">
                  {step.icon ? <step.icon className="size-[18px] text-fg" /> : <Mark className="size-[18px]" />}
                  {step.kicker}
                </span>
                {!last && (
                  <button onClick={() => finish()} className="h-9 -mr-2 px-3 rounded-full text-[13px] text-muted hover:text-fg hover:bg-white/[0.06]">
                    Saltar tutorial
                  </button>
                )}
              </div>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={i} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
                  <h2 className="mt-3 font-display text-[26px] leading-[1.08] font-semibold text-balance">{step.title}</h2>
                  <div className="mt-2.5 text-[15px] leading-relaxed text-muted">{step.body}</div>
                </motion.div>
              </AnimatePresence>
              <div className="mt-5 flex items-center justify-between gap-3">
                <span className="flex gap-1.5" aria-label={`Paso ${i + 1} de ${STEPS.length}`}>
                  {STEPS.map((_, k) => (
                    <span key={k} className={clsx("h-1.5 rounded-full transition-all duration-300", k === i ? "w-5 bg-fg" : "w-1.5 bg-fg/25")} />
                  ))}
                </span>
                <span className="flex gap-2">
                  {i > 0 && (
                    <Button size="sm" variant="ghost" onClick={() => setI(i - 1)}>
                      Atrás
                    </Button>
                  )}
                  {last ? (
                    <Button size="sm" onClick={() => finish(needsSquad ? "/plantilla" : "/")}>
                      {needsSquad ? "Hacer mi plantilla" : "A jugar"}
                    </Button>
                  ) : (
                    <Button size="sm" onClick={() => setI(i + 1)}>
                      Siguiente
                    </Button>
                  )}
                </span>
              </div>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
