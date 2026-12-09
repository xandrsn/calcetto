"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { CATEGORY, MiniCard, PackOpening, RARITY_RANK, TradingCard, type CardPhoto } from "@/components/trading-card";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Card, Player } from "@/lib/client/types";
import { CARDS, CARD_LIST, drawPack, type CardDef } from "@/lib/game/cards";
import { fmtTime } from "@/lib/client/format";
import { Button, Countdown, Empty, Glass, Page, Pill, SectionTitle, Sheet, Skeleton, spring } from "@/components/ui";
import { PlayerAvatar } from "@/components/player";
import { IconStar } from "@/components/icons";
import { Mark } from "@/components/shell";

const DEV = process.env.NODE_ENV !== "production";
const seenKey = (md?: number) => `pachanga:pack:${md ?? 0}`;

export default function Cartas() {
  const { state, players, teams, mutate, toast } = useStore();
  const [sel, setSel] = useState<Card | null>(null);
  const [opening, setOpening] = useState<CardDef[] | null>(null);
  const [seenTick, setSeenTick] = useState(0);
  const params = useSearchParams();
  const gallery = params.has("galeria");
  const seen = useSyncExternalStore(
    () => () => {},
    () => localStorage.getItem(seenKey(state?.editable?.number)) ?? "",
    () => "server",
  );
  if (!state) return <Skeleton className="h-[60dvh]" />;
  if (gallery) return <Gallery />;
  const e = state.editable;
  const md = e?.number;
  const hand = state.cards.filter((c) => c.matchday === md && c.status === "hand");
  const played = state.cards.filter((c) => c.status === "played").sort((a, b) => (b.playedAt ?? "").localeCompare(a.playedAt ?? ""));
  const open = !!e?.canPlayCards;
  const names = new Map(state.users.map((u) => [u.id, u.username ?? "?"]));
  // A new hand arrives as a sealed pack until you open it (once per matchday).
  const sealed = hand.length > 0 && seen !== "server" && seen !== "1" && seenTick >= 0;
  const markSeen = () => {
    localStorage.setItem(seenKey(md), "1");
    setSeenTick((n) => n + 1);
    setOpening(null);
  };

  async function play(card: Card, target: { userId?: string; playerId?: string }) {
    await mutate(
      (s) => ({ ...s, cards: s.cards.map((c) => (c.id === card.id ? { ...c, status: "played", playedAt: new Date().toISOString(), targetUserId: target.userId ?? null, targetPlayerId: target.playerId ?? null } : c)) }),
      () => api("/api/cards/play", { body: { cardId: card.id, targetUserId: target.userId, targetPlayerId: target.playerId } }),
    ).then(() => toast(`${CARDS[card.type].name} jugada`)).catch(() => {});
    setSel(null);
  }

  async function unplay(card: Card) {
    await mutate(
      (s) => ({ ...s, cards: s.cards.map((c) => (c.id === card.id ? { ...c, status: "hand", playedAt: null, targetUserId: null, targetPlayerId: null } : c)) }),
      () => api("/api/cards/unplay", { body: { cardId: card.id } }),
    ).then(() => toast(`${CARDS[card.type].name} vuelve a tu mano`)).catch(() => {});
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

      {sealed && (
        <button onClick={() => setOpening(hand.map((c) => CARDS[c.type]))} className="group glass rounded-[20px] p-4 flex items-center gap-4 text-left">
          <span className="relative w-[64px] shrink-0 aspect-[5/7.4] rounded-[6px] bg-[linear-gradient(160deg,#2b2f35,#1a1d21)] ring-1 ring-white/15 grid place-items-center overflow-hidden transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105">
            <span className="tcard-holo absolute inset-0 opacity-30 mix-blend-color-dodge" />
            <Mark className="size-7" />
          </span>
          <span className="flex-1">
            <span className="block font-display text-xl font-semibold">Tienes un sobre nuevo</span>
            <span className="block text-sm text-muted mt-0.5">{hand.length} cartas para la jornada {md}. Ábrelo.</span>
          </span>
        </button>
      )}

      {hand.length > 0 && !sealed && (
        <section>
          <SectionTitle>En la mano</SectionTitle>
          <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex sm:grid sm:grid-cols-3 lg:grid-cols-4 gap-3 overflow-x-auto no-scrollbar snap-x pb-3 pt-1">
            <AnimatePresence>
              {hand.map((c, i) => (
                <motion.button
                  key={c.id}
                  layoutId={`card-${c.id}`}
                  initial={{ opacity: 0, y: 30, rotate: (i - 2) * 3 }}
                  animate={{ opacity: 1, y: 0, rotate: 0, transition: { ...spring, delay: i * 0.06 } }}
                  exit={{ opacity: 0, scale: 0.8, y: -40 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => (open ? setSel(c) : toast("La fase de cartas aún no está abierta", "error"))}
                  className="snap-start shrink-0 w-[172px] sm:w-auto text-left"
                >
                  <TradingCard def={CARDS[c.type]} />
                </motion.button>
              ))}
            </AnimatePresence>
          </div>
        </section>
      )}

      {state.intel.length > 0 && (
        <section>
          <SectionTitle>Lo que sabes</SectionTitle>
          <div className="flex flex-col gap-2">
            {state.intel.map((x) => (
              <Glass key={x.cardId} className="p-3.5">
                <p className="text-sm text-muted">{CARDS[x.type]?.name} · {names.get(x.userId)}</p>
                {x.type === "filtracion" ? (
                  x.captain && players.get(x.captain) ? (
                    <p className="mt-2 flex items-center gap-2.5 font-semibold">
                      <PlayerAvatar player={players.get(x.captain)!} team={teams.get(players.get(x.captain)!.teamId)} size={32} ring="gold" />
                      Su capitán es {players.get(x.captain)!.shortName}
                    </p>
                  ) : (
                    <p className="mt-1">Todavía no ha elegido capitán.</p>
                  )
                ) : x.cards.length ? (
                  <ul className="mt-1.5 flex flex-col gap-1">
                    {x.cards.map((k, i) => (
                      <li key={i} className="text-[15px]">
                        <b>{CARDS[k.type]?.name ?? k.type}</b>
                        <span className="text-muted">
                          {k.targetUserId ? ` → ${k.targetUserId === state.me?.id ? "a ti" : names.get(k.targetUserId)}` : ""}
                          {k.targetPlayerId ? ` · ${players.get(k.targetPlayerId)?.shortName ?? ""}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1">No ha jugado ninguna carta todavía.</p>
                )}
              </Glass>
            ))}
          </div>
        </section>
      )}

      <div className="flex gap-4 text-sm text-muted">
        <a className="hover:text-fg transition-colors" href="/cartas?galeria">Ver todas las cartas</a>
        {DEV && <button className="hover:text-fg" onClick={() => setOpening(drawPack().map((id) => CARDS[id]))}>Abrir sobre de prueba</button>}
      </div>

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
              <Glass key={c.id} className="p-3 flex items-center gap-3">
                <span className="w-9 shrink-0">{CARDS[c.type] && <MiniCard def={CARDS[c.type]} />}</span>
                {c.targetPlayerId && players.get(c.targetPlayerId) && <PlayerAvatar player={players.get(c.targetPlayerId)!} team={teams.get(players.get(c.targetPlayerId)!.teamId)} size={36} />}
                <span className="flex-1 min-w-0">
                  <span className="block font-display text-lg font-semibold leading-tight">{CARDS[c.type]?.name}</span>
                  <span className="block text-sm text-muted truncate">
                    {c.targetUserId && `→ ${names.get(c.targetUserId)}`} {c.targetPlayerId && `· ${players.get(c.targetPlayerId)?.shortName ?? ""}`}
                  </span>
                </span>
                {open && !c.outcome && c.matchday === md ? (
                  <Button size="sm" variant="ghost" onClick={() => unplay(c)}>Retirar</Button>
                ) : (
                  <Outcome outcome={c.outcome} />
                )}
              </Glass>
            ))}
          </div>
        </section>
      )}

      <PlaySheet card={sel} onClose={() => setSel(null)} onPlay={play} />
      <AnimatePresence>
        {opening && <PackOpening key="pack" cards={opening} matchday={md} onDone={markSeen} />}
      </AnimatePresence>
    </Page>
  );
}

/** The real player a card is aimed at, for the card's art window. */
function cardPhoto(p: Player | undefined, teams: Map<string, { color?: string | null }>): CardPhoto | null {
  if (!p?.photoUrl) return null;
  return { url: p.photoUrl, name: p.shortName, teamColor: teams.get(p.teamId)?.color ?? null, credit: p.photoCredit };
}

function Outcome({ outcome }: { outcome: string | null }) {
  if (!outcome) return <Pill>Oculta hasta el cierre</Pill>;
  if (outcome === "applied") return <Pill tone="good">Aplicada</Pill>;
  return <Pill tone="bad">{outcome === "blocked:captain" ? "Capitán inmune" : outcome === "blocked:shield" ? "Escudo" : outcome === "blocked:appeal" ? "Recurso al TAD" : "Límite de ataques"}</Pill>;
}

function PlaySheet({ card, onClose, onPlay }: { card: Card | null; onClose: () => void; onPlay: (c: Card, t: { userId?: string; playerId?: string }) => void }) {
  const { state, players, teams } = useStore();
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
          <motion.div layoutId={`card-${card.id}`} className="mx-auto w-full max-w-[300px]"><TradingCard def={def} size="lg" photo={cardPhoto(pending?.playerId ? players.get(pending.playerId) : undefined, teams)} /></motion.div>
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
      <p className="text-sm text-muted mt-3">{attack ? "Nadie lo sabrá hasta que empiece la jornada." : "Se aplica al cerrar la jornada."} Puedes retirarla hasta el cierre.</p>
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

const CATEGORY_HINT: Record<string, string> = {
  attack: "Quitan puntos de equipo a un rival o a uno de sus jugadores. Máximo 3 por rival y jornada; su capitán es inmune.",
  defense: "Protegen o refuerzan a tus defensas y porteros.",
  boost: "Suben los puntos de tu equipo, de una línea o de un jugador.",
  utility: "No dan puntos: fichajes, información sobre rivales y protección en los despachos.",
};

function Gallery() {
  const [opening, setOpening] = useState<CardDef[] | null>(null);
  return (
    <Page className="flex flex-col gap-5">
      <div>
        <a href="/cartas" className="text-sm text-muted hover:text-fg transition-colors">← Mis cartas</a>
        <h1 className="font-display text-[36px] font-semibold leading-none mt-2">Todas las cartas</h1>
      </div>
      <p className="text-muted -mt-2">{CARD_LIST.length} cartas en cuatro tipos. Toca una para verla en grande.</p>
      {(["attack", "defense", "boost", "utility"] as const).map((cat) => {
        const list = CARD_LIST.filter((d) => d.category === cat).sort((a, b) => RARITY_RANK[a.rarity] - RARITY_RANK[b.rarity]);
        return (
          <section key={cat}>
            <SectionTitle>
              {CATEGORY[cat]} <span className="text-muted font-normal text-base">· {list.length}</span>
            </SectionTitle>
            <p className="text-sm text-muted -mt-2 mb-3">{CATEGORY_HINT[cat]}</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {list.map((d) => (
                <button key={d.id} onClick={() => setOpening([d])} className="text-left"><TradingCard def={d} /></button>
              ))}
            </div>
          </section>
        );
      })}
      <AnimatePresence>{opening && <PackOpening key="p" cards={opening} onDone={() => setOpening(null)} />}</AnimatePresence>
    </Page>
  );
}
