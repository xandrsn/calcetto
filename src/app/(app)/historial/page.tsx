"use client";

import clsx from "clsx";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { History, Player } from "@/lib/client/types";
import { fmtPts, signed } from "@/lib/client/format";
import { CARDS } from "@/lib/game/cards";
import { Empty, Glass, Page, SectionTitle, Skeleton } from "@/components/ui";
import { Crest, PlayerAvatar } from "@/components/player";
import { MatchdayStrip } from "@/components/matchday-strip";
import { IconStar } from "@/components/icons";

type MD = NonNullable<History["matchday"]>;
type Line = NonNullable<MD["lineup"]>["starters"][number];

const OUTCOME: Record<string, string> = {
  applied: "Hizo efecto",
  "blocked:captain": "Parada: era el capitán",
  "blocked:limit": "Parada: límite de ataques",
  "blocked:shield": "Parada por un escudo",
};

/** Season at a glance: one bar per matchday, a tick for the league average. */
function SeasonBars({ series, value, onPick }: { series: History["series"]; value: number | null; onPick: (n: number) => void }) {
  const max = Math.max(1, ...series.map((s) => Math.max(s.total, s.avg)));
  const best = Math.max(...series.map((s) => s.total));
  return (
    <div>
      <div className="flex items-end gap-[3px] h-24" role="list" aria-label="Puntos por jornada">
        {series.map((s) => (
          <button
            key={s.matchday}
            role="listitem"
            onClick={() => onPick(s.matchday)}
            aria-label={`J${s.matchday}: ${fmtPts(s.total)} puntos, media ${fmtPts(s.avg)}`}
            className="group relative flex-1 h-full flex items-end"
          >
            <span
              className={clsx(
                "w-full rounded-t-[3px] transition-colors duration-200",
                s.matchday === value ? "bg-accent" : s.total === best ? "bg-gold/70 group-hover:bg-gold" : "bg-white/20 group-hover:bg-white/35",
              )}
              style={{ height: `${Math.max(3, (Math.max(0, s.total) / max) * 100)}%` }}
            />
            <span className="absolute inset-x-0 h-[2px] bg-fg/50" style={{ bottom: `${(s.avg / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <p className="mt-2 flex items-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-gold/70" />Mejor jornada</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-[2px] bg-fg/50" />Media de la liga</span>
      </p>
    </div>
  );
}

function PlayerLine({ l, captain, players, teams }: { l: Line; captain: boolean; players: Map<string, Player>; teams: ReturnType<typeof useStore>["teams"] }) {
  const p = players.get(l.playerId);
  const facts = [
    l.goals && `${l.goals > 1 ? `${l.goals} goles` : "Gol"}`,
    l.assists && `${l.assists > 1 ? `${l.assists} asist.` : "Asist."}`,
    l.yellow && "Amarilla",
    l.red && "Roja",
  ].filter(Boolean);
  return (
    <div className={clsx("flex items-center gap-3 py-2.5 border-t border-line first:border-0", !l.played && "opacity-55")}>
      <PlayerAvatar player={p} team={p ? teams.get(p.teamId) : null} size={36} ring={captain ? "gold" : null} />
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-1.5 font-semibold truncate">
          {p?.shortName ?? "—"}
          {captain && <IconStar className="size-3.5 text-gold shrink-0" aria-label="Capitán" />}
        </span>
        <span className="block text-xs text-muted truncate">
          {l.played ? `${l.minutes}′${facts.length ? ` · ${facts.join(" · ")}` : ""}` : l.points == null ? "Sin partido" : "No jugó"}
        </span>
      </span>
      <span className="text-right">
        <span className={clsx("block font-display text-lg font-semibold tabular leading-none", (l.contribution ?? 0) < 0 && "text-bad")}>
          {l.contribution == null ? "–" : fmtPts(l.contribution)}
        </span>
        {l.points != null && l.contribution != null && Math.round(l.points) !== Math.round(l.contribution) && (
          <span className="block text-[11px] text-faint tabular mt-0.5">{fmtPts(l.points)} base</span>
        )}
      </span>
    </div>
  );
}

function HistorialInner() {
  const params = useSearchParams();
  const { players, teams, state } = useStore();
  const [u, setU] = useState<string | null>(params.get("u"));
  const [n, setN] = useState<number | null>(params.get("j") ? Number(params.get("j")) : null);
  const [h, setH] = useState<History | null>(null);

  useEffect(() => {
    const q = new URLSearchParams();
    if (u) q.set("u", u);
    if (n) q.set("j", String(n));
    window.history.replaceState(null, "", `/historial${q.size ? `?${q}` : ""}`);
    q.delete("j");
    if (n) q.set("n", String(n));
    api<History>(`/api/history?${q}`).then(setH).catch(() => {});
  }, [u, n]);

  if (!h || !players.size) return <Skeleton className="h-[70dvh]" />;
  const names = new Map(h.members.map((m) => [m.id, m.username ?? "—"]));
  const meId = state?.me?.id;
  const md = h.matchday;
  const who = h.user === meId ? "Tu" : `${names.get(h.user)}:`;
  const fxById = new Map(md?.fixtures.map((f) => [f.id, f]) ?? []);
  const short = (id: string) => teams.get(id)?.short ?? id;

  return (
    <Page className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-muted">Historial</p>
        <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold mt-1">{h.user === meId ? "Tu temporada" : names.get(h.user)}</h1>
      </div>

      {h.members.length > 1 && (
        <div className="-mx-4 sm:mx-0 px-4 sm:px-0 flex gap-1.5 overflow-x-auto no-scrollbar" aria-label="Entrenador">
          {h.members.map((m) => (
            <button
              key={m.id}
              onClick={() => setU(m.id === meId ? null : m.id)}
              aria-pressed={m.id === h.user}
              className={clsx(
                "shrink-0 h-9 px-3.5 rounded-full text-sm font-semibold transition-colors duration-200",
                m.id === h.user ? "bg-accent text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg",
              )}
            >
              {m.id === meId ? "Yo" : m.username}
            </button>
          ))}
        </div>
      )}

      {!md ? (
        <Empty title="Aún no hay jornadas puntuadas">Cuando acabe la primera jornada verás aquí sus puntos, la alineación y los resultados.</Empty>
      ) : (
        <>
          <Glass className="p-4">
            <SeasonBars series={h.series} value={md.number} onPick={setN} />
          </Glass>

          <MatchdayStrip list={h.matchdays} dates={h.dates} value={md.number} current={null} onChange={setN} layoutId="hist-strip" />

          <Glass className="p-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-sm text-muted">{who === "Tu" ? "Tus puntos" : `Puntos de ${names.get(h.user)}`} · J{md.number}</p>
                <p className="font-display text-[52px] leading-none font-semibold tabular mt-1.5">{md.score ? fmtPts(md.score.total) : "–"}</p>
              </div>
              <div className="text-right text-sm">
                {md.rank && (
                  <p>
                    <span className="font-semibold">{md.rank}º</span> <span className="text-muted">de {md.week.length} esta jornada</span>
                  </p>
                )}
                <p className="mt-0.5">
                  <span className="font-semibold">{md.standing}º</span> <span className="text-muted">en la general</span>
                </p>
              </div>
            </div>
            {md.score && (
              <dl className="mt-5 grid grid-cols-4 gap-2 text-center">
                {[
                  ["Equipo", md.score.squad],
                  ["Quiniela", md.score.quiniela],
                  ["Apuestas", md.score.bets],
                  ["Cartas", md.score.cards + md.score.ffp],
                ].map(([k, v]) => (
                  <div key={k as string} className="rounded-xl bg-black/20 py-2.5">
                    <dt className="text-[11px] text-muted">{k}</dt>
                    <dd className={clsx("font-display text-xl font-semibold tabular mt-0.5", (v as number) < 0 && "text-bad")}>{fmtPts(v as number)}</dd>
                  </div>
                ))}
              </dl>
            )}
            {md.score?.notes.length ? <p className="mt-3 text-xs text-muted">{md.score.notes.join(" · ")}</p> : null}
          </Glass>

          <section>
            <SectionTitle>Alineación</SectionTitle>
            {md.lineup ? (
              <Glass className="px-4 py-1.5">
                {md.lineup.starters
                  .slice()
                  .sort((a, b) => (b.contribution ?? -99) - (a.contribution ?? -99))
                  .map((l) => (
                    <PlayerLine key={l.playerId} l={l} captain={l.playerId === md.lineup!.captain} players={players} teams={teams} />
                  ))}
                {md.lineup.bench.length > 0 && (
                  <p className="py-3 border-t border-line text-xs text-muted">
                    Banquillo: {md.lineup.bench.map((b) => `${players.get(b.playerId)?.shortName ?? "—"}${b.points != null ? ` (${fmtPts(b.points)})` : ""}`).join(" · ")}
                  </p>
                )}
              </Glass>
            ) : (
              <Glass className="p-5 text-sm text-muted">No tenía alineación en esta jornada.</Glass>
            )}
          </section>

          <section>
            <SectionTitle>Resultados y quiniela</SectionTitle>
            <Glass className="px-4 py-1.5">
              {md.fixtures.map((f) => {
                const done = f.homeScore != null && f.awayScore != null;
                return (
                  <div key={f.id} className="flex items-center gap-2 py-2.5 border-t border-line first:border-0 text-sm">
                    <span className="flex-1 flex items-center justify-end gap-2 min-w-0">
                      <span className="truncate">{teams.get(f.homeId)?.name}</span>
                      <Crest team={teams.get(f.homeId)} size={18} />
                    </span>
                    <span className="w-14 text-center font-display text-lg font-semibold tabular">{done ? `${f.homeScore}–${f.awayScore}` : f.status === "postponed" ? "Apl." : "–"}</span>
                    <span className="flex-1 flex items-center gap-2 min-w-0">
                      <Crest team={teams.get(f.awayId)} size={18} />
                      <span className="truncate">{teams.get(f.awayId)?.name}</span>
                    </span>
                    <span
                      className={clsx(
                        "w-8 h-7 grid place-items-center rounded-md text-xs font-bold tabular",
                        f.hit === true ? "bg-good/20 text-good" : f.hit === false ? "bg-bad/15 text-bad" : "text-faint",
                      )}
                      aria-label={f.pick ? `Tu signo: ${f.pick}${f.hit === true ? ", acierto" : f.hit === false ? ", fallo" : ""}` : "Sin signo"}
                    >
                      {f.pick ?? "·"}
                    </span>
                  </div>
                );
              })}
            </Glass>
          </section>

          {md.bets.length > 0 && (
            <section>
              <SectionTitle>Apuestas</SectionTitle>
              <Glass className="px-4 py-1.5">
                {md.bets.map((b) => {
                  const f = fxById.get(b.fixtureId);
                  return (
                    <div key={b.id} className="flex items-center gap-3 py-3 border-t border-line first:border-0">
                      <span className="flex-1 min-w-0">
                        <span className="block text-xs text-muted">{f ? `${short(f.homeId)}–${short(f.awayId)}` : ""}{b.official ? "" : " · De la liga"}</span>
                        <span className="block text-sm font-medium mt-0.5">{b.question}</span>
                        <span className="block text-xs text-muted mt-0.5">
                          Dijo <span className="text-fg font-semibold">{b.pick}</span>
                          {b.answer ? <> · Fue <span className="text-fg font-semibold">{b.answer}</span></> : " · Pendiente"}
                        </span>
                      </span>
                      <span className={clsx("font-display text-lg font-semibold tabular", (b.payout ?? 0) > 0 ? "text-good" : (b.payout ?? 0) < 0 ? "text-bad" : "text-muted")}>
                        {b.payout == null ? "–" : b.payout === 0 ? "±0" : signed(b.payout)}
                      </span>
                    </div>
                  );
                })}
              </Glass>
            </section>
          )}

          {md.cards.length > 0 && (
            <section>
              <SectionTitle>Cartas</SectionTitle>
              <Glass className="px-4 py-1.5">
                {md.cards.map((c) => {
                  const mine = c.by === h.user;
                  const target = c.targetPlayer ? players.get(c.targetPlayer)?.shortName : null;
                  return (
                    <div key={c.id} className="flex items-center gap-3 py-3 border-t border-line first:border-0 text-sm">
                      <span className={clsx("size-2 rounded-full shrink-0", mine ? "bg-accent" : "bg-bad")} />
                      <span className="flex-1 min-w-0">
                        <span className="block font-medium">
                          {CARDS[c.type]?.name ?? c.type}
                          {mine ? (c.target && c.target !== h.user ? ` → ${names.get(c.target)}` : "") : ` de ${names.get(c.by)}`}
                          {target ? ` (${target})` : ""}
                        </span>
                        {c.outcome && <span className="block text-xs text-muted">{OUTCOME[c.outcome] ?? c.outcome}</span>}
                      </span>
                    </div>
                  );
                })}
              </Glass>
            </section>
          )}

          <section>
            <SectionTitle>Clasificación de la jornada</SectionTitle>
            <Glass className="px-4 py-1.5">
              {md.week.map((w, i) => (
                <button
                  key={w.userId}
                  onClick={() => setU(w.userId === meId ? null : w.userId)}
                  className={clsx("w-full flex items-center gap-3 py-2.5 border-t border-line first:border-0 text-left", w.userId === h.user && "font-semibold")}
                >
                  <span className="w-6 text-muted tabular">{i + 1}</span>
                  <span className="flex-1 truncate">{names.get(w.userId)}</span>
                  <span className="font-display text-lg font-semibold tabular">{fmtPts(w.total)}</span>
                </button>
              ))}
            </Glass>
          </section>

          <p className="text-center text-sm">
            <Link href="/clasificacion" className="text-muted hover:text-fg transition-colors">Ver la clasificación</Link>
          </p>
        </>
      )}
    </Page>
  );
}

export default function Historial() {
  return (
    <Suspense>
      <HistorialInner />
    </Suspense>
  );
}
