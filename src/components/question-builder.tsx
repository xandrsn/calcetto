"use client";

import clsx from "clsx";
import { motion } from "motion/react";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import type { MatchdayFeed } from "@/lib/client/types";
import { fmtDay, fmtDayLong } from "@/lib/client/format";
import { QUESTIONS, questionText, type QSpec } from "@/lib/game/bets";
import { Button, Segmented, Sheet, spring, useNow } from "./ui";
import { Crest, PlayerAvatar } from "./player";

type About = "player" | "team" | "match";
const when = (d?: string | null) =>
  d ? new Date(d).toLocaleString("es-ES", { weekday: "short", hour: "2-digit", minute: "2-digit" }).replace(".", "").replace(",", "") : "Sin hora";
type T = QSpec["t"];
const KINDS = (about: About) => (Object.keys(QUESTIONS) as T[]).filter((t) => QUESTIONS[t].about === about);

function Chip({ on, children, onClick, disabled }: { on: boolean; children: React.ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        "h-10 px-3.5 rounded-[10px] text-sm font-semibold transition-colors duration-200 disabled:opacity-35",
        on ? "bg-accent text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg",
      )}
    >
      {children}
    </button>
  );
}

/**
 * A community question, built from pieces the box score can answer: a player,
 * a team or the whole game, and what happens. Nothing typed, so nothing
 * ambiguous and nothing for an admin to settle.
 */
export function QuestionBuilder({ open, onClose, md, onDone }: { open: boolean; onClose: () => void; md: MatchdayFeed; onDone: () => void }) {
  const { teams, players, toast } = useStore();
  const now = useNow(60_000);
  const games = md.fixtures.filter((f) => f.status === "scheduled" && (!f.kickoff || new Date(f.kickoff).getTime() > now));
  const [fixtureId, setFixtureId] = useState("");
  const [about, setAbout] = useState<About>("player");
  const [playerId, setPlayerId] = useState("");
  const [team, setTeam] = useState("");
  const [t, setT] = useState<T | "">("");
  const [n, setN] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);

  const f = games.find((x) => x.id === fixtureId) ?? games[0];
  const fold = (x: string) => x.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const needle = fold(q.trim());
  const roster = !f
    ? []
    : [...players.values()]
        .filter((p) => p.active && (p.teamId === f.homeId || p.teamId === f.awayId) && (!needle || fold(p.name).includes(needle)))
        .sort((a, b) => b.appearances - a.appearances || a.name.localeCompare(b.name));
  const player = players.get(playerId);
  const def = t ? QUESTIONS[t] : null;
  const num = def?.n ? (n ?? def.n.def) : undefined;

  const spec: QSpec | null = !f || !t || !def || def.about !== about
    ? null
    : about === "player"
      ? player && (player.teamId === f.homeId || player.teamId === f.awayId) && (!def.gkOnly || player.position === "GK") ? ({ t, player: player.id } as QSpec) : null
      : about === "team"
        ? team === f.homeId || team === f.awayId ? ((num != null ? { t, team, n: num } : { t, team }) as QSpec) : null
        : ((num != null ? { t, n: num } : { t }) as QSpec);
  const preview = spec ? questionText(spec, { player: player?.shortName, team: teams.get(team)?.name }) : null;

  function reset(next: Partial<{ about: About; fixture: string }>) {
    if (next.fixture !== undefined) setFixtureId(next.fixture);
    if (next.about) setAbout(next.about);
    setT("");
    setN(null);
    setPlayerId("");
    setTeam("");
    setQ("");
  }

  async function publish() {
    if (!spec || !f) return;
    setBusy(true);
    try {
      await api("/api/bets", { body: { action: "create", fixtureId: f.id, spec } });
      toast("Pregunta publicada");
      reset({});
      onDone();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={`Pregunta · J${md.number}`} wide>
      <p className="text-sm text-muted -mt-1">Sí o no, sobre un partido de la jornada. Se resuelve sola con los datos del partido. Tienes una por jornada.</p>

      <p className="mt-4 text-sm font-medium" id="q-fx-label">
        Partido
      </p>
      {games.length <= 12 ? (
        <div className="mt-1.5 grid grid-cols-3 sm:grid-cols-4 gap-1.5" role="radiogroup" aria-labelledby="q-fx-label">
          {games.map((x) => {
            const on = x.id === f?.id;
            const h = teams.get(x.homeId), a = teams.get(x.awayId);
            return (
              <button
                key={x.id}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${h?.name} – ${a?.name}`}
                onClick={() => reset({ fixture: x.id })}
                className={clsx(
                  "relative h-[64px] rounded-xl flex flex-col items-center justify-center gap-1 transition-colors duration-200",
                  on ? "text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg hover:bg-white/[0.04]",
                )}
              >
                {on && <motion.span layoutId="q-fx-pill" transition={spring} className="absolute inset-0 rounded-xl bg-accent" />}
                <span className="relative flex items-center gap-1.5">
                  <Crest team={h} size={22} />
                  <span className={clsx("text-[11px]", on ? "text-accent-ink/60" : "text-faint")}>–</span>
                  <Crest team={a} size={22} />
                </span>
                <span className="relative text-[11px] font-semibold tabular leading-none">
                  {h?.short} · {a?.short}
                </span>
                <span className={clsx("relative text-[10px] tabular leading-none", on ? "text-accent-ink/70" : "text-faint")}>{when(x.kickoff)}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <select
          aria-labelledby="q-fx-label"
          value={f?.id ?? ""}
          onChange={(e) => reset({ fixture: e.target.value })}
          className="mt-1.5 w-full h-11 rounded-xl bg-black/25 ring-1 ring-inset ring-white/10 px-3 text-[16px]"
        >
          {games.map((x) => (
            <option key={x.id} value={x.id}>
              {teams.get(x.homeId)?.name} – {teams.get(x.awayId)?.name} · {fmtDay(x.kickoff)}
            </option>
          ))}
        </select>
      )}

      <p className="mt-4 text-sm font-medium">Sobre</p>
      <Segmented
        layoutId="q-about"
        className="mt-1.5"
        value={about}
        onChange={(v) => reset({ about: v })}
        options={[
          { value: "player", label: "Un jugador" },
          { value: "team", label: "Un equipo" },
          { value: "match", label: "El partido" },
        ]}
      />

      {f && about === "player" && (
        <div className="mt-3">
          {player ? (
            <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] p-2.5">
              <PlayerAvatar player={player} team={teams.get(player.teamId)} size={36} />
              <span className="flex-1 font-semibold">{player.name}</span>
              <Button size="sm" variant="quiet" onClick={() => { setPlayerId(""); setT(""); }}>
                Cambiar
              </Button>
            </div>
          ) : (
            <>
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Busca en ${teams.get(f.homeId)?.short} o ${teams.get(f.awayId)?.short}`}
                className="w-full h-11 rounded-xl bg-black/25 ring-1 ring-inset ring-white/10 px-3 text-[16px] placeholder:text-faint"
              />
              <div className="mt-2 max-h-[30dvh] overflow-y-auto overscroll-contain no-scrollbar flex flex-col gap-0.5">
                {roster.slice(0, 60).map((p) => (
                  <button key={p.id} onClick={() => setPlayerId(p.id)} className="flex items-center gap-3 p-2 rounded-xl text-left hover:bg-white/[0.05]">
                    <PlayerAvatar player={p} team={teams.get(p.teamId)} size={32} />
                    <span className="flex-1 min-w-0 truncate font-medium">{p.name}</span>
                    <Crest team={teams.get(p.teamId)} size={16} />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {f && about === "team" && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[f.homeId, f.awayId].map((id) => (
            <button
              key={id}
              onClick={() => setTeam(id)}
              className={clsx("h-12 rounded-xl flex items-center gap-2.5 px-3 font-semibold transition-colors", team === id ? "bg-accent text-accent-ink" : "bg-black/15 ring-1 ring-inset ring-white/[0.07] text-muted hover:text-fg")}
            >
              <Crest team={teams.get(id)} size={22} />
              <span className="truncate">{teams.get(id)?.name}</span>
            </button>
          ))}
        </div>
      )}

      {f && (about === "match" || (about === "team" && team) || (about === "player" && player)) && (
        <>
          <p className="mt-4 text-sm font-medium">Qué pasa</p>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {KINDS(about).filter((k) => !QUESTIONS[k].gkOnly || player?.position === "GK").map((k) => (
              <Chip key={k} on={t === k} onClick={() => { setT(k); setN(null); }}>
                {QUESTIONS[k].label.replace("X", String(QUESTIONS[k].n ? (t === k ? num : QUESTIONS[k].n!.def) : ""))}
              </Chip>
            ))}
          </div>
          {def?.n && num != null && (
            <div className="mt-3 flex items-center gap-3">
              <span className="text-sm text-muted">Número</span>
              <Button size="sm" variant="ghost" aria-label="Menos" disabled={num <= def.n.min} onClick={() => setN(num - 1)}>
                −
              </Button>
              <span className="w-6 text-center font-display text-xl font-semibold tabular">{num}</span>
              <Button size="sm" variant="ghost" aria-label="Más" disabled={num >= def.n.max} onClick={() => setN(num + 1)}>
                +
              </Button>
            </div>
          )}
        </>
      )}

      <div className="mt-5 rounded-xl border border-gold/40 bg-gold/[0.06] p-3.5 text-sm">
        {preview && f && (
          <p className="mb-2.5 text-fg">
            <span className="text-muted">
              {teams.get(f.homeId)?.short}–{teams.get(f.awayId)?.short}, {fmtDayLong(f.kickoff)}:
            </span>{" "}
            <span className="font-semibold">{preview}</span> <span className="text-muted">Sí / No</span>
          </p>
        )}
        <p className="font-semibold text-gold">No se puede deshacer</p>
        <p className="text-muted mt-1">Una vez publicada no podrás cambiarla ni borrarla. Tu respuesta sí, hasta que empiece el partido.</p>
      </div>
      <div className="mt-4 mb-2 flex gap-2">
        <Button variant="quiet" onClick={onClose}>
          Cancelar
        </Button>
        <Button className="flex-1" disabled={!spec} loading={busy} onClick={publish}>
          Publicar pregunta
        </Button>
      </div>
    </Sheet>
  );
}
