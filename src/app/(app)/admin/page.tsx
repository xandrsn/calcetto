"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { fmtDay, fmtTime } from "@/lib/client/format";
import { Button, Glass, Page, Pill, SectionTitle, Sheet, Empty } from "@/components/ui";

type Md = { number: number; cardsOpenAt: string | null; lockAt: string | null; lockedAt: string | null; resolvedAt: string | null; closedAt: string | null; manualWindow: boolean };
type U = { id: string; email: string; username: string | null; isAdmin: boolean; signingCards: number; lastSeenAt: string | null };
type Fx = { id: string; matchday: number; homeId: string; awayId: string; kickoff: string | null; status: string; homeScore: number | null; awayScore: number | null; pinned: boolean };

export default function Admin() {
  const { state, teams, toast, refresh } = useStore();
  const [data, setData] = useState<{ matchdays: Md[]; users: U[] } | null>(null);
  const [md, setMd] = useState<number | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState(1);
  const [fx, setFx] = useState<Fx[]>([]);
  const [busy, setBusy] = useState(false);

  const load = () => api<{ matchdays: Md[]; users: U[] }>("/api/admin").then(setData).catch(() => {});
  useEffect(() => { load(); }, []);
  const cur = md ?? state?.editable?.number ?? null;
  useEffect(() => {
    if (cur) api<{ fixtures: Fx[] }>(`/api/fixtures?md=${cur}`).then((r) => setFx(r.fixtures.sort((a, b) => (a.kickoff ?? "9").localeCompare(b.kickoff ?? "9"))));
  }, [cur]);

  if (!state?.me?.isAdmin) return <Empty title="Solo admin" />;

  // Local testing tools (the server refuses them on Vercel).
  const dev = process.env.NODE_ENV !== "production";
  async function devAct(what: "deal" | "openCards" | "realSchedule", msg: string) {
    const r = (await act({ action: "dev", what }, msg)) as { matchday?: number } | undefined;
    if (what === "deal" && r?.matchday) localStorage.removeItem(`calcetto:pack:${r.matchday}`);
  }

  async function act(body: object, msg = "Hecho") {
    setBusy(true);
    try {
      const r = await api("/api/admin", { body });
      toast(msg);
      await Promise.all([load(), refresh()]);
      if (cur) api<{ fixtures: Fx[] }>(`/api/fixtures?md=${cur}`).then((x) => setFx(x.fixtures));
      return r;
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page className="flex flex-col gap-5">
      {dev && (
        <Glass className="p-5 border-dashed">
          <SectionTitle>Pruebas (solo en local)</SectionTitle>
          <p className="text-sm text-muted -mt-1 mb-4">Para probar las cartas sin esperar al cierre. No existe en producción.</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy} onClick={() => devAct("deal", "Sobre nuevo repartido. Ve a Cartas.")}>Repartirme un sobre nuevo</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => devAct("openCards", "Fase de cartas abierta")}>Abrir fase de cartas ya</Button>
            <Button size="sm" variant="quiet" disabled={busy} onClick={() => devAct("realSchedule", "Horario real restaurado")}>Volver al horario real</Button>
          </div>
        </Glass>
      )}
      <h1 className="font-display text-[36px] sm:text-[42px] leading-[1.02] font-semibold">Admin</h1>
      <Glass className="p-5 flex flex-wrap gap-2 items-center">
        <span className="flex-1 text-sm text-muted min-w-[200px]">El cron sincroniza calendario, resultados y puntos cada 15 min. Puedes forzarlo:</span>
        <Button size="sm" loading={busy} onClick={() => act({ action: "tick" }, "Sincronizado")}>Sincronizar ahora</Button>
        <Button size="sm" variant="ghost" loading={busy} onClick={() => act({ action: "tick", full: true }, "Sincronización completa hecha")}>Sincronización completa</Button>
      </Glass>

      <section>
        <SectionTitle>Jornadas</SectionTitle>
        <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {data?.matchdays.map((m) => (
            <button key={m.number} onClick={() => setMd(m.number)} className={`shrink-0 h-10 px-3 rounded-xl text-sm font-semibold ${cur === m.number ? "bg-accent text-accent-ink" : m.closedAt ? "bg-white/[0.04] text-faint" : "glass"}`}>J{m.number}</button>
          ))}
        </div>
        {cur && (() => {
          const m = data?.matchdays.find((x) => x.number === cur);
          return m && (
            <p className="mt-2 text-sm text-muted">
              Cartas: {fmtDay(m.cardsOpenAt)} {fmtTime(m.cardsOpenAt)} · Cierre: {fmtDay(m.lockAt)} {fmtTime(m.lockAt)} · {m.closedAt ? "Cerrada" : m.resolvedAt ? "Resuelta (pendientes)" : m.lockedAt ? "En juego" : "Abierta"}{m.manualWindow ? " · horario manual" : ""}
            </p>
          );
        })()}
      </section>

      <Glass className="p-2">
        {fx.map((f) => (
          <div key={f.id} className="flex flex-wrap items-center gap-2 p-2.5 border-b border-line last:border-0 text-sm">
            <span className="flex-1 min-w-[180px]">{teams.get(f.homeId)?.short} – {teams.get(f.awayId)?.short} {f.homeScore != null && <b className="ml-1">{f.homeScore}-{f.awayScore}</b>}</span>
            <span className="text-muted">{f.kickoff ? `${fmtDay(f.kickoff)} ${fmtTime(f.kickoff)}` : "sin fecha"}</span>
            <Pill tone={f.status === "postponed" ? "bad" : f.status === "finished" ? "good" : "neutral"}>{({ scheduled: "Programado", live: "En juego", finished: "Final", postponed: "Aplazado", canceled: "Cancelado" } as Record<string, string>)[f.status] ?? f.status}</Pill>
            {f.pinned && <Pill tone="gold">fijado</Pill>}
            <Button size="sm" variant="quiet" onClick={() => { setMoving(f.id); setMoveTo(f.matchday); }}>Jornada</Button>
            <Button size="sm" variant="quiet" onClick={() => act({ action: "fixture", id: f.id, status: f.status === "postponed" ? "scheduled" : "postponed" })}>{f.status === "postponed" ? "Reactivar" : "Aplazar"}</Button>
            {f.pinned && <Button size="sm" variant="quiet" onClick={() => act({ action: "fixture", id: f.id, pinned: false })}>Soltar</Button>}
          </div>
        ))}
      </Glass>

      <section>
        <SectionTitle>Apuestas por contestar</SectionTitle>
        <Glass className="p-2">
          {state.bets.filter((b) => !b.resolvedAt && b.kind === "custom").map((b) => (
            <div key={b.id} className="flex flex-wrap items-center gap-2 p-2.5 border-b border-line last:border-0 text-sm">
              <span className="flex-1 min-w-[200px]">{teams.get(state.fixtures.find((f) => f.id === b.fixtureId)?.homeId ?? "")?.short}: {b.question}</span>
              {b.options.map((o) => <Button key={o} size="sm" variant={b.answer === o ? "primary" : "ghost"} onClick={() => act({ action: "betAnswer", betId: b.id, answer: o })}>{o}</Button>)}
              <Button size="sm" variant="quiet" onClick={() => act({ action: "betAnswer", betId: b.id, answer: null, void: true })}>Anular</Button>
            </div>
          ))}
          {!state.bets.some((b) => !b.resolvedAt && b.kind === "custom") && <p className="p-2.5 text-sm text-muted">Nada que contestar. Las apuestas de cada partido se resuelven solas con el resultado.</p>}
        </Glass>
      </section>

      <section>
        <SectionTitle>Mánagers</SectionTitle>
        <Glass className="p-2">
          {data?.users.map((u) => (
            <div key={u.id} className="flex items-center gap-2 p-2.5 border-b border-line last:border-0 text-sm">
              <span className="flex-1 min-w-0 truncate">{u.username ?? "—"} <span className="text-muted">· {u.email}</span></span>
              <span className="text-muted tabular">{u.signingCards} fichajes</span>
              <Button size="sm" variant="quiet" onClick={() => act({ action: "signingCards", userId: u.id, delta: 1 })}>+1</Button>
            </div>
          ))}
        </Glass>
      </section>
      <Sheet open={!!moving} onClose={() => setMoving(null)} title="Mover a otra jornada">
        <div className="flex items-center justify-center gap-4 py-4">
          <Button variant="ghost" aria-label="Jornada anterior" onClick={() => setMoveTo((n) => Math.max(1, n - 1))}>−</Button>
          <span className="w-24 text-center font-display text-4xl font-semibold tabular">J{moveTo}</span>
          <Button variant="ghost" aria-label="Jornada siguiente" onClick={() => setMoveTo((n) => Math.min(38, n + 1))}>+</Button>
        </div>
        <Button className="w-full mb-2" onClick={async () => { if (moving) await act({ action: "fixture", id: moving, matchday: moveTo }); setMoving(null); }}>Mover a la jornada {moveTo}</Button>
      </Sheet>
    </Page>
  );
}
