"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Card, Player } from "@/lib/client/types";
import { CARDS, type CardDef } from "@/lib/game/cards";
import { fmtTime } from "@/lib/client/format";
import { Button, Countdown, Empty, Glass, Page, Pill, SectionTitle, Sheet, Skeleton, spring } from "@/components/ui";
import { PlayerAvatar } from "@/components/player";
import { IconStar } from "@/components/icons";

const RARITY: Record<string, { label: string; tint: string; text: string }> = {
  common: { label: "Común", tint: "from-[#8b978f]/25", text: "text-[#c3ccc6]" },
  uncommon: { label: "Poco común", tint: "from-[#5be4c4]/25", text: "text-[#7ef0d2]" },
  rare: { label: "Rara", tint: "from-[#7cc4ff]/30", text: "text-[#9fd3ff]" },
  epic: { label: "Épica", tint: "from-[#c69bff]/30", text: "text-[#d8bcff]" },
  legendary: { label: "Legendaria", tint: "from-[#f3c969]/35", text: "text-gold" },
};
const CATEGORY: Record<string, string> = { attack: "Ataque", defense: "Defensa", boost: "Mejora", utility: "Utilidad" };

export function CardFace({ def, small, className }: { def: CardDef; small?: boolean; className?: string }) {
  const r = RARITY[def.rarity];
  return (
    <div className={clsx("relative overflow-hidden rounded-[22px] border bg-gradient-to-b to-transparent glass", def.category === "attack" ? "border-bad/45" : "border-white/12", r.tint, small ? "p-3" : "p-4", className)}>
      <div className="flex items-center justify-between">
        <span className={clsx("text-[10px] font-bold", r.text)}>{r.label}</span>
        <span className={clsx("text-[10px] font-semibold", def.category === "attack" ? "rounded-[4px] bg-bad px-1.5 py-0.5 text-white" : "text-muted")}>{CATEGORY[def.category]}</span>
      </div>
      <p className={clsx("font-display font-semibold leading-[1] mt-3", small ? "text-[22px]" : "text-[30px]")}>{def.name}</p>
      <p className={clsx("font-display font-bold tabular mt-2", r.text, small ? "text-3xl" : "text-5xl")}>{def.short}</p>
      {!small && <p className="text-sm text-muted mt-3 leading-snug">{def.description}</p>}
      <div className="pointer-events-none absolute -right-8 -bottom-10 size-32 rounded-full bg-white/[0.04]" />
    </div>
  );
}

export default function Cartas() {
  const { state, players, mutate, toast } = useStore();
  const [sel, setSel] = useState<Card | null>(null);
  if (!state) return <Skeleton className="h-[60dvh]" />;
  const e = state.editable;
  const md = e?.number;
  const hand = state.cards.filter((c) => c.matchday === md && c.status === "hand");
  const played = state.cards.filter((c) => c.status === "played").sort((a, b) => (b.playedAt ?? "").localeCompare(a.playedAt ?? ""));
  const open = !!e?.canPlayCards;
  const names = new Map(state.users.map((u) => [u.id, u.username ?? "?"]));

  async function play(card: Card, target: { userId?: string; playerId?: string }) {
    await mutate(
      (s) => ({ ...s, cards: s.cards.map((c) => (c.id === card.id ? { ...c, status: "played", playedAt: new Date().toISOString(), targetUserId: target.userId ?? null, targetPlayerId: target.playerId ?? null } : c)) }),
      () => api("/api/cards/play", { body: { cardId: card.id, targetUserId: target.userId, targetPlayerId: target.playerId } }),
    ).then(() => toast(`${CARDS[card.type].name} jugada`)).catch(() => {});
    setSel(null);
  }

  return (
    <Page className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{md ? `Jornada ${md}` : "Cartas"}</p>
          <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">Tus cartas</h1>
        </div>
        {open && e?.lockAt ? (
          <Pill tone="info">Cierran en <Countdown to={e.lockAt} /></Pill>
        ) : e?.cardsOpenAt ? (
          <Pill>Se abren {new Date(e.cardsOpenAt).toLocaleDateString("es-ES", { weekday: "short", day: "numeric" })} {fmtTime(e.cardsOpenAt)}</Pill>
        ) : null}
      </div>

      {!open && !hand.length && (
        <Empty title="Aún no hay sobre">
          Cada jornada recibes 5 cartas cuando se cierran las alineaciones. Tendrás unas horas para jugarlas antes del primer partido. Las de ataque se revelan al empezar la jornada.
        </Empty>
      )}

      {hand.length > 0 && (
        <section>
          <SectionTitle>En la mano</SectionTitle>
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex sm:grid sm:grid-cols-3 lg:grid-cols-5 gap-3 overflow-x-auto no-scrollbar snap-x pb-2">
            <AnimatePresence>
              {hand.map((c, i) => (
                <motion.button
                  key={c.id}
                  layoutId={`card-${c.id}`}
                  initial={{ opacity: 0, y: 30, rotate: (i - 2) * 3 }}
                  animate={{ opacity: 1, y: 0, rotate: 0, transition: { ...spring, delay: i * 0.06 } }}
                  exit={{ opacity: 0, scale: 0.8, y: -40 }}
                  whileHover={{ y: -6 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => (open ? setSel(c) : toast("La fase de cartas aún no está abierta", "error"))}
                  className="snap-start shrink-0 w-[180px] sm:w-auto text-left"
                >
                  <CardFace def={CARDS[c.type]} small className="h-[230px]" />
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        </section>
      )}

      {state.incoming.length > 0 && (
        <section>
          <SectionTitle>Contra ti</SectionTitle>
          <div className="flex flex-col gap-2">
            {state.incoming.map((c) => (
              <Glass key={c.id} className="p-3.5 flex items-center gap-3">
                <span className="flex-1"><b>{names.get(c.userId)}</b> te jugó <b>{CARDS[c.type]?.name}</b>{c.targetPlayerId && ` sobre ${players.get(c.targetPlayerId)?.shortName}`}</span>
                <Outcome outcome={c.outcome} />
              </Glass>
            ))}
          </div>
        </section>
      )}

      {played.length > 0 && (
        <section>
          <SectionTitle>Jugadas</SectionTitle>
          <div className="flex flex-col gap-2">
            {played.map((c) => (
              <Glass key={c.id} className="p-3.5 flex items-center gap-3">
                <span className="font-display text-lg font-semibold">{CARDS[c.type]?.name}</span>
                <span className="text-sm text-muted flex-1 truncate">
                  {c.targetUserId && `→ ${names.get(c.targetUserId)}`} {c.targetPlayerId && `· ${players.get(c.targetPlayerId)?.shortName ?? ""}`}
                </span>
                <Outcome outcome={c.outcome} />
              </Glass>
            ))}
          </div>
        </section>
      )}

      <PlaySheet card={sel} onClose={() => setSel(null)} onPlay={play} />
    </Page>
  );
}

function Outcome({ outcome }: { outcome: string | null }) {
  if (!outcome) return <Pill>Oculta hasta el cierre</Pill>;
  if (outcome === "applied") return <Pill tone="good">Aplicada</Pill>;
  return <Pill tone="bad">{outcome === "blocked:captain" ? "Capitán inmune" : outcome === "blocked:shield" ? "Escudo" : "Límite de ataques"}</Pill>;
}

function PlaySheet({ card, onClose, onPlay }: { card: Card | null; onClose: () => void; onPlay: (c: Card, t: { userId?: string; playerId?: string }) => void }) {
  const { state, players } = useStore();
  const [rival, setRival] = useState<string | null>(null);
  const [rivalSquad, setRivalSquad] = useState<{ ids: string[]; captain: string | null } | null>(null);
  // Picking a target never plays the card: one last look first.
  const [pending, setPending] = useState<{ userId?: string; playerId?: string } | null>(null);
  const def = card ? CARDS[card.type] : null;

  useEffect(() => {
    if (!rival || def?.target !== "rivalPlayer") return;
    let alive = true;
    api<{ squad: { playerId: string; starter: boolean }[]; liveCaptain: string | null }>(`/api/users/${rival}`).then((r) => {
      if (alive) setRivalSquad({ ids: r.squad.sort((a, b) => Number(b.starter) - Number(a.starter)).map((s) => s.playerId), captain: r.liveCaptain });
    });
    return () => {
      alive = false;
    };
  }, [rival, def?.target]);

  const close = () => {
    setPending(null);
    setRival(null);
    setRivalSquad(null);
    onClose();
  };
  const mine = (state?.squad ?? []).map((s) => players.get(s.playerId)).filter(Boolean) as Player[];
  const rivals = (state?.users ?? []).filter((u) => u.id !== state?.me?.id);

  return (
    <Sheet open={!!card} onClose={close}>
      {card && def && (
        <div className="pt-3 flex flex-col gap-4">
          <motion.div layoutId={`card-${card.id}`}><CardFace def={def} /></motion.div>
          {def.target === "none" && <Button size="lg" onClick={() => onPlay(card, {})}>Jugar carta</Button>}
          {pending && (
            <Confirm
              card={def}
              userName={pending.userId ? rivals.find((r) => r.id === pending.userId)?.username ?? undefined : undefined}
              player={pending.playerId ? players.get(pending.playerId) : undefined}
              onBack={() => setPending(null)}
              onPlay={() => {
                onPlay(card, pending);
                setPending(null);
                setRival(null);
                setRivalSquad(null);
              }}
            />
          )}
          {!pending && def.target === "own" && (
            <TargetList title="Elige uno de tus jugadores" players={mine} onPick={(p) => setPending({ playerId: p.id })} />
          )}
          {!pending && (def.target === "rival" || def.target === "rivalPlayer") && !rival && (
            <div>
              <p className="text-sm font-semibold mb-2">Elige rival</p>
              <div className="grid grid-cols-2 gap-2">
                {rivals.map((u) => (
                  <Button key={u.id} variant="ghost" onClick={() => (def.target === "rival" ? setPending({ userId: u.id }) : setRival(u.id))}>{u.username}</Button>
                ))}
              </div>
            </div>
          )}
          {!pending && def.target === "rivalPlayer" && rival && (
            rivalSquad ? (
              <TargetList
                title={`Jugador de ${rivals.find((r) => r.id === rival)?.username}`}
                players={rivalSquad.ids.map((id) => players.get(id)).filter(Boolean) as Player[]}
                captain={rivalSquad.captain}
                blockCaptain
                onPick={(p) => setPending({ userId: rival, playerId: p.id })}
                onBack={() => { setRival(null); setRivalSquad(null); }}
              />
            ) : <Skeleton className="h-40" />
          )}
        </div>
      )}
    </Sheet>
  );
}

function Confirm({ card, userName, player, onBack, onPlay }: { card: CardDef; userName?: string; player?: Player; onBack: () => void; onPlay: () => void }) {
  const { teams } = useStore();
  const attack = card.category === "attack";
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
      <div className="flex items-center gap-3 rounded-2xl bg-black/20 ring-1 ring-inset ring-white/10 p-3">
        {player ? <PlayerAvatar player={player} team={teams.get(player.teamId)} size={44} /> : <span className="size-11 rounded-full bg-white/[0.08] grid place-items-center font-display text-lg font-semibold">{userName?.[0]?.toUpperCase()}</span>}
        <div className="min-w-0">
          <p className="font-semibold truncate">{player ? player.name : userName}</p>
          {player && userName && <p className="text-sm text-muted">de {userName}</p>}
          {player && !userName && <p className="text-sm text-muted">tu jugador</p>}
        </div>
      </div>
      <p className="text-sm text-muted mt-3">{attack ? "Nadie lo sabrá hasta que empiece la jornada." : "Se aplica al cerrar la jornada."}</p>
      <div className="mt-4 flex gap-2">
        <Button variant="quiet" onClick={onBack}>Atrás</Button>
        <Button size="lg" variant={attack ? "red" : "primary"} className="flex-1" onClick={onPlay}>Jugar {card.name}</Button>
      </div>
    </motion.div>
  );
}

function TargetList({ title, players, onPick, captain, blockCaptain, onBack }: { title: string; players: Player[]; onPick: (p: Player) => void; captain?: string | null; blockCaptain?: boolean; onBack?: () => void }) {
  const { teams } = useStore();
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-sm font-semibold">{title}</p>
        {onBack && <button onClick={onBack} className="text-sm text-muted hover:text-fg">Cambiar rival</button>}
      </div>
      <div className="flex flex-col gap-1 max-h-[42dvh] overflow-y-auto no-scrollbar">
        {players.map((p) => {
          const isCap = p.id === captain;
          return (
            <button key={p.id} disabled={blockCaptain && isCap} onClick={() => onPick(p)} className="flex items-center gap-3 p-2 rounded-2xl hover:bg-white/[0.06] disabled:opacity-40 text-left">
              <PlayerAvatar player={p} team={teams.get(p.teamId)} size={38} ring={isCap ? "gold" : null} />
              <span className="flex-1 font-medium">{p.name}</span>
              {isCap && <span className="flex items-center gap-1 text-xs text-gold"><IconStar className="size-3.5" />Inmune</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
