"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { FeedBet, MatchdayFeed } from "@/lib/client/types";
import { fmtDay, fmtDayLong, fmtTime } from "@/lib/client/format";
import { BET_STAKE, QUINIELA_CORRECT, QUINIELA_PLENO } from "@/lib/game/rules";
import { tidyQuestion } from "@/lib/game/bets";
import { Button, Empty, Page, Pill, Segmented, Sheet, Skeleton, spring, useNow } from "@/components/ui";
import { Crest } from "@/components/player";
import { IconLock } from "@/components/icons";

type Fx = MatchdayFeed["fixtures"][number];

const CREATE_REASON: Record<string, string> = {
  custom_closed: "Esta jornada ya no admite preguntas nuevas.",
  custom_too_late: "Las preguntas se crean como mínimo 48 h antes de que empiece la jornada.",
  custom_one_each: "Ya has hecho tu pregunta de esta jornada.",
  custom_full: "La peña ya tiene el máximo de preguntas en esta jornada.",
};

function JornadaInner() {
  const params = useSearchParams();
  const { teams, refresh, toast } = useStore();
  const [tab, setTab] = useState<"quiniela" | "apuestas">(params.get("t") === "apuestas" ? "apuestas" : "quiniela");
  const [n, setN] = useState<number | null>(params.get("j") ? Number(params.get("j")) : null);
  const [feed, setFeed] = useState<MatchdayFeed | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(
    (num: number | null) =>
      api<MatchdayFeed>(`/api/matchday${num ? `?n=${num}` : ""}`)
        .then(setFeed)
        .catch(() => {}),
    [],
  );
  useEffect(() => {
    load(n);
  }, [n, load]);

  if (!feed) return <Skeleton className="h-[70dvh]" />;
  const md = feed;
  const view = n ?? md.number;
  if (!md.fixtures.length) return <Empty title="Sin partidos">Esta jornada no tiene partidos todavía.</Empty>;

  const days = groupByDay(md.fixtures);
  const picked = md.fixtures.filter((f) => md.quiniela[f.id]).length;
  const official = md.bets.filter((b) => b.official);
  const custom = md.bets.filter((b) => !b.official);
  const fxById = new Map(md.fixtures.map((f) => [f.id, f]));

  // Optimistic: show the pick now, then reload the counts.
  async function pick(f: Fx, sign: string) {
    setFeed((s) => s && { ...s, quiniela: { ...s.quiniela, [f.id]: sign } });
    try {
      await api("/api/quiniela", { body: { fixtureId: f.id, sign } });
      refresh().catch(() => {});
    } catch (e) {
      toast((e as Error).message, "error");
      load(view);
    }
  }
  async function bet(b: FeedBet, option: string) {
    setFeed((s) => s && { ...s, bets: s.bets.map((x) => (x.id === b.id ? { ...x, mine: option } : x)) });
    try {
      await api("/api/bets", { body: { betId: b.id, option } });
      load(view);
      refresh().catch(() => {});
    } catch (e) {
      toast((e as Error).message, "error");
      load(view);
    }
  }
  async function settle(b: FeedBet, answer: string | null) {
    try {
      await api("/api/bets", { body: { action: "answer", betId: b.id, answer } });
      toast(answer ? `Resuelta: ${answer}` : "Pregunta anulada");
      load(view);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const status = md.phase === "live" ? "En juego" : md.phase === "done" ? "Terminada" : md.current === md.number ? "Abierta" : md.number > (md.current ?? 0) ? "Próximamente" : "Cerrada";

  return (
    <Page className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-muted">{status}</p>
        <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">Jornada {md.number}</h1>
      </div>

      <MatchdayStrip list={md.matchdays} value={md.number} current={md.current} onChange={(v) => setN(v)} />

      <Segmented
        layoutId="jornada-tab"
        className="self-start"
        value={tab}
        onChange={setTab}
        options={[
          { value: "quiniela", label: `Quiniela ${picked}/${md.fixtures.length}` },
          { value: "apuestas", label: `Apuestas${md.bets.length ? ` ${md.bets.filter((b) => b.mine).length}/${md.bets.filter((b) => !b.void).length}` : ""}` },
        ]}
      />

      {tab === "quiniela" ? (
        <>
          <p className="text-sm text-muted -mt-1">
            {QUINIELA_CORRECT} puntos por acierto y {QUINIELA_PLENO} extra si aciertas todos (pleno). Se cierra al cerrar las alineaciones, o antes si el partido empieza antes.
          </p>
          {days.map(([day, list]) => (
            <section key={day}>
              <p className="text-sm font-semibold text-muted mb-2 first-letter:uppercase">{day}</p>
              <div className="ruled">
                {list.map((f) => (
                  <div key={f.id} className="py-4 border-t border-line first:border-0">
                    <FixtureHead f={f} teams={teams} />
                    <QuinielaRow f={f} mine={md.quiniela[f.id]} onPick={(s) => pick(f, s)} />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </>
      ) : (
        <>
          <p className="text-sm text-muted -mt-1">
            Cada respuesta pone {BET_STAKE} puntos en juego: quien acierta se reparte lo de quien falla. Si todos aciertan o todos fallan, nadie gana ni pierde. Cada pregunta se cierra al empezar su partido.
          </p>

          <section>
            <h2 className="font-display text-xl font-semibold">Los cinco partidos gordos</h2>
            <p className="text-sm text-muted mt-0.5 mb-2">Los que más puntos suman entre los dos equipos en la tabla de LaLiga.</p>
            {official.length ? (
              <div className="ruled">
                {official.map((b) => (
                  <BetRow key={b.id} b={b} f={fxById.get(b.fixtureId)} teams={teams} onPick={(o) => bet(b, o)} onSettle={(a) => settle(b, a)} />
                ))}
              </div>
            ) : (
              <p className="ruled py-4 text-sm text-muted">{md.current != null && md.number > md.current ? "Se publican cuando se abra la jornada, con la clasificación de ese momento." : "Esta jornada no tuvo preguntas oficiales."}</p>
            )}
          </section>

          <section>
            <div className="flex items-end justify-between gap-3 mb-2">
              <div>
                <h2 className="font-display text-xl font-semibold">De la peña</h2>
                <p className="text-sm text-muted mt-0.5">
                  {md.create.count} de {md.create.cap} preguntas · una por persona y jornada
                </p>
              </div>
              {!md.create.block && (
                <Button size="sm" onClick={() => setCreating(true)}>
                  Hacer pregunta
                </Button>
              )}
            </div>
            {md.create.block && md.current != null && md.number >= md.current && (
              <p className="text-sm text-muted mb-2">
                {CREATE_REASON[md.create.block]}
                {md.create.block === "custom_too_late" && md.matchdays.includes(md.number + 1) && (
                  <>
                    {" "}
                    <button className="underline underline-offset-2 text-fg" onClick={() => setN(md.number + 1)}>
                      Pregunta para la jornada {md.number + 1}
                    </button>
                  </>
                )}
              </p>
            )}
            {custom.length ? (
              <div className="ruled">
                {custom.map((b) => (
                  <BetRow key={b.id} b={b} f={fxById.get(b.fixtureId)} teams={teams} onPick={(o) => bet(b, o)} onSettle={(a) => settle(b, a)} />
                ))}
              </div>
            ) : (
              <p className="ruled py-4 text-sm text-muted">Nadie ha preguntado nada todavía.</p>
            )}
          </section>
        </>
      )}

      <CreateSheet
        open={creating}
        onClose={() => setCreating(false)}
        md={md}
        teams={teams}
        onDone={() => {
          setCreating(false);
          load(view);
        }}
      />
    </Page>
  );
}

/** Every matchday of the season, scrolled to the one on screen. */
function MatchdayStrip({ list, value, current, onChange }: { list: number[]; value: number; current: number | null; onChange: (n: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>(`[data-md="${value}"]`)?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [value]);
  return (
    <div ref={ref} className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-1.5 overflow-x-auto no-scrollbar" role="tablist" aria-label="Jornadas">
      {list.map((m) => {
        const on = m === value;
        return (
          <button
            key={m}
            data-md={m}
            role="tab"
            aria-selected={on}
            onClick={() => onChange(m)}
            className={clsx(
              "relative shrink-0 h-10 min-w-11 px-3 rounded-[10px] text-sm font-semibold tabular transition-colors duration-200",
              on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg",
            )}
          >
            {on && <motion.span layoutId="md-strip" transition={spring} className="absolute inset-0 rounded-[10px] bg-accent" />}
            <span className="relative">J{m}</span>
            {m === current && !on && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-gold" aria-label="Jornada actual" />}
          </button>
        );
      })}
    </div>
  );
}

type TeamMap = ReturnType<typeof useStore>["teams"];

function FixtureHead({ f, teams, compact }: { f?: Fx; teams: TeamMap; compact?: boolean }) {
  if (!f) return null;
  const h = teams.get(f.homeId), a = teams.get(f.awayId);
  if (compact) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted">
        <Crest team={h} size={14} />
        {h?.short}
        {f.homeScore != null ? <span className="tabular text-fg font-semibold">{f.homeScore}–{f.awayScore}</span> : "–"}
        {a?.short}
        <Crest team={a} size={14} />
        <span className="ml-1">{f.status === "scheduled" ? `${fmtDay(f.kickoff)} · ${fmtTime(f.kickoff)}` : f.status === "live" ? "En directo" : f.status === "postponed" ? "Aplazado" : "Final"}</span>
      </span>
    );
  }
  return (
    <div className="flex items-center gap-3">
      <div className="flex-1 min-w-0 grid gap-1.5">
        {[h, a].map((t, k) => (
          <div key={k} className="flex items-center gap-2.5 min-w-0">
            <Crest team={t} size={20} />
            <span className="font-medium truncate">{t?.name}</span>
            {f.homeScore != null && <span className="ml-auto font-display text-xl font-semibold tabular">{k ? f.awayScore : f.homeScore}</span>}
          </div>
        ))}
      </div>
      <div className="text-right text-xs text-muted shrink-0 w-[76px]">
        {f.status === "postponed" ? <Pill tone="bad">Aplazado</Pill> : f.status === "live" ? <Pill tone="good">Directo</Pill> : f.status === "finished" ? <Pill>Final</Pill> : <span className="font-display text-lg font-semibold text-fg">{fmtTime(f.kickoff)}</span>}
        {!f.pickOpen && f.status === "scheduled" && (
          <span className="mt-1 flex items-center justify-end gap-1">
            <IconLock className="size-3" />
            Cerrado
          </span>
        )}
      </div>
    </div>
  );
}

function QuinielaRow({ f, mine, onPick }: { f: Fx; mine?: string; onPick: (s: string) => void }) {
  const result = f.homeScore != null && f.awayScore != null ? (f.homeScore > f.awayScore ? "1" : f.homeScore < f.awayScore ? "2" : "X") : null;
  return (
    <div className="mt-3 grid grid-cols-3 gap-2">
      {(["1", "X", "2"] as const).map((s) => {
        const on = mine === s;
        const right = result && on && result === s;
        const wrong = result && on && result !== s;
        return (
          <button
            key={s}
            disabled={!f.pickOpen}
            onClick={() => onPick(s)}
            className={clsx(
              "relative h-11 rounded-[10px] font-display text-lg font-semibold transition-colors duration-200 disabled:cursor-not-allowed",
              on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg hover:bg-white/[0.06]",
              !on && !f.pickOpen && "opacity-50",
            )}
          >
            {on && <motion.span layoutId={`q-${f.id}`} transition={spring} className={clsx("absolute inset-0 rounded-[10px]", right ? "bg-good" : wrong ? "bg-bad" : "bg-accent")} />}
            <span className="relative">{s}</span>
            {result === s && !on && <span className="absolute top-1 right-1.5 size-1.5 rounded-full bg-good" />}
          </button>
        );
      })}
    </div>
  );
}

function BetRow({ b, f, teams, onPick, onSettle }: { b: FeedBet; f?: Fx; teams: TeamMap; onPick: (o: string) => void; onSettle: (a: string | null) => void }) {
  const total = Object.values(b.counts).reduce((x, y) => x + y, 0);
  // What this question paid me: winners split the losers' stakes (see betPayouts).
  const winners = b.answer ? (b.counts[b.answer] ?? 0) : 0;
  const payout = !b.answer || !b.mine || b.void ? null : !winners || winners === total ? 0 : b.mine === b.answer ? Math.round(((total - winners) * BET_STAKE * 10) / winners) / 10 : -BET_STAKE;
  return (
    <div className={clsx("py-4 border-t border-line first:border-0", b.void && "opacity-55")}>
      <FixtureHead f={f} teams={teams} compact />
      <p className="mt-1.5 font-medium text-[15px]">
        {b.question}
        {b.void && <span className="ml-2 text-xs text-muted font-normal">Anulada</span>}
      </p>
      {b.author && <p className="text-xs text-muted mt-0.5">Pregunta de {b.mineAuthor ? "ti" : b.author}</p>}
      <div className="mt-2.5 flex flex-wrap gap-2">
        {b.options.map((o) => {
          const on = b.mine === o;
          const n = b.counts[o] ?? 0;
          const won = b.answer === o;
          return (
            <button
              key={o}
              disabled={!b.pickOpen}
              onClick={() => onPick(o)}
              className={clsx(
                "relative h-10 min-w-14 px-3.5 rounded-[10px] text-sm font-semibold transition-colors duration-200 overflow-hidden disabled:cursor-not-allowed",
                on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg",
                won && !on && "ring-1 ring-good text-good",
                !on && !b.pickOpen && !won && "opacity-60",
              )}
            >
              {on && <motion.span layoutId={`b-${b.id}`} transition={spring} className={clsx("absolute inset-0", b.answer ? (won ? "bg-good" : "bg-bad") : "bg-accent")} />}
              <span className="relative">{o}</span>
              {total > 0 && <span className="relative ml-1.5 text-[11px] opacity-70 tabular">{n}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-3 text-xs text-muted">
        <span className="flex-1">
          {total} {total === 1 ? "respuesta" : "respuestas"}
          {b.answer ? ` · Resultado: ${b.answer}` : !b.pickOpen && !b.void ? " · Cerrada" : ""}
          {payout != null && <span className={clsx("ml-1.5 font-semibold tabular", payout > 0 ? "text-good" : payout < 0 ? "text-bad" : "text-muted")}>{payout > 0 ? `+${payout}` : payout < 0 ? `−${-payout}` : "±0"}</span>}
        </span>
        {b.canSettle && (
          <button onClick={() => onSettle(null)} className="h-8 px-2 -mr-2 rounded-lg hover:text-fg hover:bg-white/[0.06]">
            Anular
          </button>
        )}
      </div>
      {b.canAnswer && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted">¿Cómo acabó?</span>
          {b.options.map((o) => (
            <Button key={o} size="sm" variant="ghost" onClick={() => onSettle(o)}>
              {o}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateSheet({ open, onClose, md, teams, onDone }: { open: boolean; onClose: () => void; md: MatchdayFeed; teams: TeamMap; onDone: () => void }) {
  const { toast } = useStore();
  const now = useNow(60_000);
  const options = md.fixtures.filter((f) => f.status === "scheduled" && (!f.kickoff || new Date(f.kickoff).getTime() > now));
  const [fixtureId, setFixtureId] = useState<string>("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fid = fixtureId || options[0]?.id || "";
  const f = options.find((x) => x.id === fid);
  const preview = tidyQuestion(text);
  const ok = !!f && preview.length >= 12 && preview.length <= 120;

  async function publish() {
    setBusy(true);
    try {
      await api("/api/bets", { body: { action: "create", fixtureId: fid, question: text } });
      toast("Pregunta publicada");
      setText("");
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={`Pregunta · J${md.number}`}>
      <p className="text-sm text-muted -mt-1">Sí o no, sobre un partido de la jornada, y que se pueda comprobar al acabar. Tienes una por jornada.</p>
      <label className="block mt-4 text-sm font-medium" htmlFor="q-fx">
        Partido
      </label>
      <select id="q-fx" value={fid} onChange={(e) => setFixtureId(e.target.value)} className="mt-1.5 w-full h-11 rounded-xl bg-black/25 ring-1 ring-inset ring-white/10 px-3 text-[16px]">
        {options.map((x) => (
          <option key={x.id} value={x.id}>
            {teams.get(x.homeId)?.name} – {teams.get(x.awayId)?.name} · {fmtDay(x.kickoff)}
          </option>
        ))}
      </select>
      <label className="block mt-4 text-sm font-medium" htmlFor="q-text">
        Pregunta
      </label>
      <textarea
        id="q-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={118}
        rows={2}
        placeholder="¿Verá Vinícius una amarilla?"
        className="mt-1.5 w-full rounded-xl bg-black/25 ring-1 ring-inset ring-white/10 px-3 py-2.5 text-[16px] resize-none placeholder:text-faint"
      />
      <div className="mt-4 rounded-xl border border-gold/40 bg-gold/[0.06] p-3.5 text-sm">
        <p className="font-semibold text-gold">No se puede deshacer</p>
        <p className="text-muted mt-1">Una vez publicada no podrás cambiarla ni borrarla. Tu respuesta sí, hasta que empiece el partido.</p>
        {ok && f && (
          <p className="mt-2.5 text-fg">
            <span className="text-muted">
              {teams.get(f.homeId)?.short}–{teams.get(f.awayId)?.short}, {fmtDayLong(f.kickoff)}:
            </span>{" "}
            {preview} <span className="text-muted">Sí / No</span>
          </p>
        )}
      </div>
      <div className="mt-4 mb-2 flex gap-2">
        <Button variant="quiet" onClick={onClose}>
          Cancelar
        </Button>
        <Button className="flex-1" disabled={!ok} loading={busy} onClick={publish}>
          Publicar pregunta
        </Button>
      </div>
    </Sheet>
  );
}

function groupByDay(fx: Fx[]) {
  const m = new Map<string, Fx[]>();
  for (const f of fx) {
    const k = f.status === "postponed" || !f.kickoff ? "Aplazados" : fmtDay(f.kickoff);
    m.set(k, [...(m.get(k) ?? []), f]);
  }
  return [...m.entries()];
}

export default function Jornada() {
  return (
    <Suspense>
      <JornadaInner />
    </Suspense>
  );
}
