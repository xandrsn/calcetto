"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { Player } from "@/lib/client/types";
import { FORMATIONS, POSITIONS, POSITION_LABEL, SQUAD_SHAPE, parseFormation, ownershipPct, CAPTAIN_MULT, type Position } from "@/lib/game/rules";
import { Button, Empty, Glass, Page, Pill, SectionTitle, Sheet, Skeleton, spring } from "@/components/ui";
import { Pitch, type Slot } from "@/components/pitch";
import { PlayerRow, SearchBar, avgPoints, usePlayerSearch } from "@/components/player-list";
import { Crest, PlayerAvatar } from "@/components/player";
import { IconLock, IconStar, IconSwap } from "@/components/icons";

export default function Plantilla() {
  const { state, players } = useStore();
  if (!state || !players.size) return <div className="flex flex-col gap-4"><Skeleton className="h-12" /><Skeleton className="aspect-[4/5] sm:aspect-square" /></div>;
  if (state.squad.length < 16) return <Draft />;
  return <Team />;
}

// ── Draft ───────────────────────────────────────────────────────────────────

function Draft() {
  const { state, playerList, players, refresh, toast } = useStore();
  // The draft survives reloads and tab switches: kept in localStorage until saved.
  const key = `pachanga:draft:${state!.me?.id}`;
  const stored = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? "null") as { picked: string[]; formation: string } | null;
    } catch {
      return null;
    }
  }, [key]);
  const [picked, setPicked] = useState<string[]>(() => (state!.squad.length ? state!.squad.map((s) => s.playerId) : (stored?.picked ?? []).filter((id) => players.has(id))));
  const [pos, setPos] = useState<Position>(() => POSITIONS.find((p) => picked.filter((id) => players.get(id)?.position === p).length < SQUAD_SHAPE[p]) ?? "GK");
  const [step, setStep] = useState<"pick" | "formation">("pick");
  const [formation, setFormation] = useState(stored?.formation ?? state!.me?.formation ?? "4-3-3");
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify({ picked, formation }));
  }, [key, picked, formation]);
  const [busy, setBusy] = useState(false);
  const pool = useMemo(() => playerList.filter((p) => p.position === pos), [playerList, pos]);
  const s = usePlayerSearch(pool);
  const count = (p: Position) => picked.filter((id) => players.get(id)?.position === p).length;
  const done = POSITIONS.every((p) => count(p) === SQUAD_SHAPE[p]);
  const locked = new Set(state!.lockedPlayers);
  const canEdit = !state!.live || state!.editable;

  function toggle(id: string) {
    setPicked((cur) => {
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      if (count(pos) >= SQUAD_SHAPE[pos]) return cur;
      const next = [...cur, id];
      // Auto-advance to the next position once this one is full.
      if (next.filter((x) => players.get(x)?.position === pos).length === SQUAD_SHAPE[pos]) {
        const nxt = POSITIONS.find((p) => p !== pos && next.filter((x) => players.get(x)?.position === p).length < SQUAD_SHAPE[p]);
        if (nxt) setTimeout(() => setPos(nxt), 220);
      }
      return next;
    });
  }

  async function save() {
    setBusy(true);
    try {
      await api("/api/squad/draft", { body: { playerIds: picked, formation } });
      localStorage.removeItem(key);
      toast("¡Plantilla lista! Ahora elige capitán.");
      await refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  if (!canEdit) return <Empty title="Equipo bloqueado">Podrás elegir plantilla cuando se abra la próxima jornada.</Empty>;

  return (
    <Page className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-muted">Paso {step === "pick" ? 1 : 2} de 2</p>
        <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">{step === "pick" ? "Arma tu plantilla" : "Elige formación"}</h1>
        <p className="text-sm text-muted mt-2 max-w-lg">
          {step === "pick"
            ? "16 jugadores: 2 porteros, 5 defensas, 5 medios y 4 delanteros. No hay presupuesto: cuanta menos gente tenga a un jugador, más puntos te llevas de él."
            : "Decide cuántos defensas, medios y delanteros salen de titulares. Podrás cambiarlo cada jornada."}
        </p>
      </div>

      <AnimatePresence mode="wait">
        {step === "pick" ? (
          <motion.div key="pick" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} className="flex flex-col gap-4">
            <div className="grid grid-cols-4 gap-2">
              {POSITIONS.map((p) => (
                <button key={p} onClick={() => setPos(p)} className={clsx("relative h-[58px] rounded-[14px] text-left px-3 transition-colors duration-200", p === pos ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-fg")}>
                  {p === pos && <motion.span layoutId="draft-pos" transition={spring} className="absolute inset-0 rounded-[14px] bg-accent" />}
                  <span className="relative block text-[11px] font-semibold opacity-75">{{ GK: "Porteros", DEF: "Defensas", MID: "Medios", FWD: "Delant." }[p]}</span>
                  <span className="relative block font-display text-2xl font-semibold tabular leading-tight">{count(p)}/{SQUAD_SHAPE[p]}</span>
                </button>
              ))}
            </div>
            <Glass className="p-3 sm:p-4">
              <SearchBar s={s} />
              <div className="mt-2 flex flex-col gap-0.5 -mx-1 px-1">
                {s.list.slice(0, 120).map((p) => {
                  const on = picked.includes(p.id);
                  return <PlayerRow key={p.id} p={p} selected={on} disabled={(!on && count(pos) >= SQUAD_SHAPE[pos]) || (locked.has(p.id) && !on)} onClick={() => toggle(p.id)} />;
                })}
              </div>
            </Glass>
          </motion.div>
        ) : (
          <motion.div key="form" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} className="flex flex-col gap-4">
            <FormationPicker value={formation} onChange={setFormation} />
            <Pitch rows={previewRows(picked.map((id) => players.get(id)!).filter(Boolean), formation)} layoutPrefix="draft" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sticky action bar */}
      <div className="sticky bottom-[96px] lg:bottom-4 z-20">
        <div className="glass-strong rounded-[20px] p-2.5 pl-4 flex items-center gap-3">
          <div className="flex -space-x-2 flex-1 min-w-0 overflow-hidden">
            <AnimatePresence initial={false}>
              {picked.slice(-8).map((id) => (
                <motion.span key={id} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={spring}>
                  <PlayerAvatar player={players.get(id)} size={30} className="ring-2 ring-[#212428]" />
                </motion.span>
              ))}
            </AnimatePresence>
            {!picked.length && <span className="text-sm text-muted self-center">Elige jugadores</span>}
          </div>
          <span className="font-display text-xl font-semibold tabular">{picked.length}/16</span>
          {step === "pick" ? (
            <Button disabled={!done} onClick={() => setStep("formation")}>Siguiente</Button>
          ) : (
            <>
              <Button variant="quiet" onClick={() => setStep("pick")}>Atrás</Button>
              <Button loading={busy} onClick={save}>Guardar</Button>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}

function previewRows(list: Player[], formation: string): Slot[][] {
  const shape = parseFormation(formation);
  return POSITIONS.map((p) => list.filter((x) => x.position === p).sort((a, b) => avgPoints(b) - avgPoints(a)).slice(0, shape[p]).map((player) => ({ player })));
}

function FormationPicker({ value, onChange, disabled }: { value: string; onChange: (f: string) => void; disabled?: boolean }) {
  return (
    <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
      {FORMATIONS.map((f) => (
        <button key={f} disabled={disabled} onClick={() => onChange(f)} className={clsx("relative shrink-0 h-10 px-4 rounded-2xl font-display text-lg font-semibold tabular transition-colors disabled:opacity-40", f === value ? "text-accent-ink" : "glass text-muted hover:text-fg")}>
          {f === value && <motion.span layoutId="formation" transition={spring} className="absolute inset-0 rounded-[14px] bg-accent" />}
          <span className="relative">{f}</span>
        </button>
      ))}
    </div>
  );
}

// ── Team (squad complete) ───────────────────────────────────────────────────

function Team() {
  const { state, players, teams, mutate, toast } = useStore();
  const st = state!;
  const e = st.editable;
  const canEdit = !!e?.canEditTeam;
  const [view, setView] = useState<"next" | "live">(st.live && st.liveLineup ? "live" : "next");
  const [sel, setSel] = useState<Player | null>(null);
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  const locked = new Set(st.lockedPlayers);
  const captain = e ? st.captains[e.number] : undefined;
  const starters = st.squad.filter((s) => s.starter).map((s) => players.get(s.playerId)!).filter(Boolean);
  const bench = st.squad.filter((s) => !s.starter).map((s) => players.get(s.playerId)!).filter(Boolean);
  const formation = st.me?.formation ?? "4-3-3";

  // Live view: the frozen lineup + this matchday's fantasy points.
  const livePoints = new Map(st.liveStats.map((r) => [r.playerId, r.pointsOverride ?? r.points]));
  const liveRows = useMemo(() => {
    if (!st.liveLineup) return [];
    const ps = st.liveLineup.starters.map((id) => players.get(id)).filter(Boolean) as Player[];
    return POSITIONS.map((p) =>
      ps.filter((x) => x.position === p).map((player) => {
        const r = livePoints.get(player.id);
        return {
          player,
          captain: player.id === st.liveLineup!.captain,
          badge: r != null ? <span className="rounded-md bg-accent text-accent-ink text-[11px] font-bold px-1.5 py-0.5 tabular">{r > 0 ? `+${r}` : r}</span> : undefined,
        };
      }),
    );
  }, [st.liveLineup, players, livePoints]);

  const rows: Slot[][] = POSITIONS.map((p) => starters.filter((x) => x.position === p).map((player) => ({ player, captain: player.id === captain, locked: locked.has(player.id) })));

  async function saveLineup(nextFormation: string, nextStarters: string[]) {
    await mutate(
      (s) => ({ ...s, me: s.me && { ...s.me, formation: nextFormation }, squad: s.squad.map((x) => ({ ...x, starter: nextStarters.includes(x.playerId) })) }),
      () => api("/api/squad/lineup", { body: { formation: nextFormation, starters: nextStarters } }),
    ).catch(() => {});
  }

  function changeFormation(f: string) {
    if (!canEdit) return;
    const shape = parseFormation(f);
    const all = st.squad.map((s) => players.get(s.playerId)!).filter(Boolean);
    const cur = new Set(starters.map((p) => p.id));
    const next: string[] = [];
    for (const p of POSITIONS) {
      const list = all.filter((x) => x.position === p).sort((a, b) => Number(cur.has(b.id)) - Number(cur.has(a.id)) || Number(locked.has(b.id) && cur.has(b.id)) - Number(locked.has(a.id) && cur.has(a.id)) || avgPoints(b) - avgPoints(a));
      next.push(...list.slice(0, shape[p]).map((x) => x.id));
    }
    saveLineup(f, next);
  }

  function swap(a: string, b: string) {
    const next = starters.map((p) => p.id).map((id) => (id === a ? b : id === b ? a : id));
    saveLineup(formation, next.includes(b) ? next : [...next.filter((x) => x !== a), b]);
    setSwapFrom(null);
    setSel(null);
  }

  async function makeCaptain(id: string) {
    if (!e) return;
    await mutate((s) => ({ ...s, captains: { ...s.captains, [e.number]: id } }), () => api("/api/squad/captain", { body: { playerId: id } }))
      .then(() => toast("Capitán elegido: puntúa ×3"))
      .catch(() => {});
    setSel(null);
  }

  function onPick(p: Player) {
    if (view === "live") return setSel(p);
    if (swapFrom && swapFrom !== p.id) {
      const a = players.get(swapFrom)!;
      const aStarts = starters.some((x) => x.id === a.id);
      const bStarts = starters.some((x) => x.id === p.id);
      if (aStarts !== bStarts && a.position === p.position) return swap(aStarts ? a.id : p.id, aStarts ? p.id : a.id);
      toast("Solo puedes cambiar un titular por un suplente de su posición", "error");
      return setSwapFrom(null);
    }
    setSel(p);
  }

  return (
    <Page className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{view === "live" && st.live ? `Jornada ${st.live.number} · en juego` : e ? `Jornada ${e.number}` : "Tu equipo"}</p>
          <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">Mi plantilla</h1>
        </div>
        <div className="flex items-center gap-2">
          {st.live && st.liveLineup && (
            <div className="glass inline-flex rounded-2xl p-1">
              {(["live", "next"] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={clsx("relative h-8 px-3 rounded-xl text-sm font-medium", view === v ? "text-accent-ink" : "text-muted")}>
                  {view === v && <motion.span layoutId="team-view" transition={spring} className="absolute inset-0 rounded-xl bg-accent" />}
                  <span className="relative">{v === "live" ? `J${st.live!.number}` : `J${e?.number ?? ""}`}</span>
                </button>
              ))}
            </div>
          )}
          <Pill tone={st.me?.freeTransfers ? "good" : (st.me?.signingCards ?? 0) > 0 ? "accent" : "neutral"}>
            {st.me?.freeTransfers ? "Cambios libres" : `${st.me?.signingCards ?? 0} fichajes`}
          </Pill>
        </div>
      </div>

      {view === "next" && !canEdit && (
        <Glass className="p-3.5 px-4 flex items-center gap-3 text-sm">
          <IconLock className="size-5 text-info shrink-0" />
          <span className="text-muted">{e?.phase === "cards" ? "Fase de cartas: tu alineación está cerrada hasta que empiece la jornada." : "Alineación bloqueada."}</span>
        </Glass>
      )}
      {view === "next" && canEdit && !captain && (
        <Glass className="p-3.5 px-4 flex items-center gap-3 text-sm border-gold/30">
          <IconStar className="size-5 text-gold shrink-0" />
          <span>Elige capitán: toca un titular. Sus puntos cuentan ×{CAPTAIN_MULT}.</span>
        </Glass>
      )}

      {view === "next" && <FormationPicker value={formation} onChange={changeFormation} disabled={!canEdit} />}

      <AnimatePresence mode="wait">
        <motion.div key={view} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.985 }} transition={{ duration: 0.25 }}>
          {view === "live" ? <Pitch rows={liveRows} onPick={onPick} layoutPrefix="live" /> : <Pitch rows={rows} onPick={onPick} selected={swapFrom} />}
        </motion.div>
      </AnimatePresence>

      {view === "next" && (
        <section>
          <SectionTitle>Banquillo</SectionTitle>
          <p className="text-sm text-muted -mt-2 mb-3">El banquillo también puntúa. La alineación decide quién puede ser capitán.</p>
          <div className="grid grid-cols-5 gap-2">
            {bench.map((p) => (
              <motion.button key={p.id} layoutId={`p-${p.id}`} transition={spring} onClick={() => onPick(p)} className={clsx("glass rounded-2xl p-2 flex flex-col items-center gap-1.5", swapFrom === p.id && "ring-1 ring-accent")}>
                <PlayerAvatar player={p} team={teams.get(p.teamId)} size={44} />
                <span className="text-[11px] font-semibold truncate max-w-full">{p.shortName.replace(/^[A-ZÁÉÍÓÚ]\.\s*/, "")}</span>
              </motion.button>
            ))}
          </div>
        </section>
      )}

      <AnimatePresence>
        {swapFrom && (
          <motion.div initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }} className="fixed z-40 left-1/2 -translate-x-1/2 bottom-[104px] lg:bottom-6">
            <Glass className="glass-strong px-4 py-2.5 flex items-center gap-3 text-sm">
              <IconSwap className="size-4 text-accent" /> Toca con quién cambiar a {players.get(swapFrom)?.shortName}
              <button className="text-muted hover:text-fg" onClick={() => setSwapFrom(null)}>Cancelar</button>
            </Glass>
          </motion.div>
        )}
      </AnimatePresence>

      <PlayerSheet
        player={sel}
        onClose={() => setSel(null)}
        isStarter={!!sel && starters.some((s) => s.id === sel.id)}
        isCaptain={sel?.id === captain}
        canEdit={canEdit && view === "next"}
        locked={!!sel && locked.has(sel.id)}
        onCaptain={() => sel && makeCaptain(sel.id)}
        onSwap={() => {
          if (sel) setSwapFrom(sel.id);
          setSel(null);
        }}
      />
    </Page>
  );
}

function PlayerSheet({ player, onClose, isStarter, isCaptain, canEdit, locked, onCaptain, onSwap }: { player: Player | null; onClose: () => void; isStarter: boolean; isCaptain: boolean; canEdit: boolean; locked: boolean; onCaptain: () => void; onSwap: () => void }) {
  const { teams, state, players, refresh, toast } = useStore();
  const [replacing, setReplacing] = useState(false);
  const [incoming, setIncoming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const p = player;
  const t = p ? teams.get(p.teamId) : null;
  const owners = p ? (state?.ownership.counts[p.id] ?? 0) : 0;
  const share = ownershipPct(Math.max(1, owners), Math.max(1, state?.ownership.users ?? 1));
  const mine = new Set(state?.squad.map((s) => s.playerId));
  const pool = useMemo(() => [...players.values()].filter((x) => p && x.position === p.position && !mine.has(x.id)), [players, p, mine]);
  const s = usePlayerSearch(pool);
  const canTransfer = canEdit && !locked && (state?.me?.freeTransfers || (state?.me?.signingCards ?? 0) > 0);

  async function doTransfer(inId: string) {
    setBusy(true);
    try {
      await api("/api/squad/transfer", { body: { out: p!.id, in: inId } });
      toast(`Fichado: ${players.get(inId)?.name}`);
      await refresh();
      setReplacing(false);
      setIncoming(null);
      onClose();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  const back = () => {
    setReplacing(false);
    setIncoming(null);
  };

  return (
    <Sheet open={!!p} onClose={() => { back(); onClose(); }} wide={replacing}>
      {p && !replacing && (
        <div className="pt-2">
          <div className="relative -mx-5 -mt-2 h-44 overflow-hidden" style={{ background: `radial-gradient(90% 120% at 30% 0%, #${t?.color ?? "333"}66, transparent 70%)` }}>
            {p.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.photoUrl.replace(/width=\d+/, "width=640")} alt="" className="absolute right-0 bottom-0 h-full w-2/3 object-cover object-[50%_15%] [mask-image:linear-gradient(to_left,black_55%,transparent)]" />
            ) : null}
            <div className="absolute left-5 bottom-4">
              <Crest team={t} size={30} />
              <h3 className="mt-2 font-display text-[34px] leading-[1] font-semibold max-w-[60%]">{p.name}</h3>
              <p className="text-sm text-muted mt-1">{t?.name} · {POSITION_LABEL[p.position as Position]}{p.age ? ` · ${p.age} años` : ""}</p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2 mt-4">
            {[
              ["Media", p.appearances ? avgPoints(p).toFixed(1) : "–"],
              ["Partidos", p.appearances],
              ["Goles", p.goals],
              ["Asist.", p.assists],
            ].map(([k, v]) => (
              <div key={k as string} className="rounded-2xl bg-white/[0.05] p-3 text-center">
                <p className="font-display text-2xl font-semibold tabular">{v}</p>
                <p className="text-[11px] text-muted">{k}</p>
              </div>
            ))}
          </div>
          <p className="text-sm text-muted mt-3">
            Lo tienen {owners} mánager{owners === 1 ? "" : "s"}: te llevas el <span className="text-fg font-semibold">{Math.round(share * 100)}%</span> de sus puntos.
            {locked && " Su equipo ya ha jugado en esta jornada: no se puede mover."}
          </p>
          <div className="mt-5 flex flex-col gap-2">
            {canEdit && isStarter && !locked && (
              <Button variant={isCaptain ? "ghost" : "primary"} disabled={isCaptain} onClick={onCaptain}>
                <IconStar className="size-4" /> {isCaptain ? "Es tu capitán" : `Hacer capitán (×${CAPTAIN_MULT})`}
              </Button>
            )}
            {canEdit && !locked && (
              <Button variant="ghost" onClick={onSwap}><IconSwap className="size-4" /> {isStarter ? "Mandar al banquillo" : "Meter de titular"}</Button>
            )}
            {canTransfer && (
              <Button variant="ghost" onClick={() => setReplacing(true)}>
                Fichar sustituto {state?.me?.freeTransfers ? "(gratis)" : "(gasta 1 fichaje)"}
              </Button>
            )}
            {p.photoCredit && <p className="text-[11px] text-faint mt-2">Foto: {p.photoCredit.replace("Wikimedia Commons: ", "Wikimedia Commons · ")}</p>}
          </div>
        </div>
      )}
      {p && replacing && (
        <div className="pt-2">
          <h3 className="font-display text-2xl font-semibold">Sustituir a {p.shortName}</h3>
          <p className="text-sm text-muted mb-3">Solo {POSITION_LABEL[p.position as Position].toLowerCase()}s. {state?.me?.freeTransfers ? "Gratis hasta que juegues tu primera jornada." : "Gasta 1 fichaje."}</p>
          <SearchBar s={s} />
          <div className="mt-2 flex flex-col gap-0.5 max-h-[50dvh] overflow-y-auto no-scrollbar">
            {s.list.slice(0, 80).map((x) => <PlayerRow key={x.id} p={x} selected={incoming === x.id} disabled={state?.lockedPlayers.includes(x.id)} onClick={() => setIncoming(incoming === x.id ? null : x.id)} />)}
          </div>
          {/* Two steps: pick, then confirm. A stray tap while scrolling must not spend a fichaje. */}
          <div className="mt-3 flex gap-2">
            <Button variant="quiet" onClick={back}>Volver</Button>
            <Button className="flex-1" disabled={!incoming} loading={busy} onClick={() => incoming && doTransfer(incoming)}>
              {incoming ? `Fichar a ${players.get(incoming)?.shortName}${state?.me?.freeTransfers ? "" : " · 1 fichaje"}` : "Elige a quién fichar"}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
