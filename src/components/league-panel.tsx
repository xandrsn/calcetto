"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { Button, ConfirmSheet, Glass, SectionTitle, Sheet, Skeleton } from "./ui";
import { InviteCode } from "./invite";

type Member = { id: string; username: string; admin: boolean; signingCards: number; lastSeenAt: string | null };
type League = { id: string; name: string; code: string; createdBy: string | null; members: Member[] };

/** Your league in Ajustes: code for everyone, management for league admins. */
export function LeaguePanel() {
  const { state, toast, refresh } = useStore();
  const [lg, setLg] = useState<League | null>(null);
  const [sel, setSel] = useState<Member | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState("");
  const [ask, setAsk] = useState<null | { kind: "newCode" } | { kind: "remove"; id: string; username: string }>(null);
  const admin = !!state?.me?.leagueAdmin;

  useEffect(() => {
    api<League>("/api/league").then(setLg).catch(() => {});
  }, []);

  async function act(body: object, ok?: string) {
    try {
      const next = await api<League>("/api/league", { method: "PATCH", body });
      setLg(next);
      if (ok) toast(ok);
      refresh().catch(() => {});
      return true;
    } catch (e) {
      toast((e as Error).message, "error");
      return false;
    }
  }

  if (!lg) return <Skeleton className="h-64" />;
  const meId = state?.me?.id;
  const current = sel && lg.members.find((m) => m.id === sel.id);

  return (
    <Glass className="p-5">
      <SectionTitle action={admin && <button className="text-sm text-muted hover:text-fg transition-colors" onClick={() => { setName(lg.name); setRenaming(true); }}>Cambiar nombre</button>}>
        {lg.name}
      </SectionTitle>
      <p className="text-sm text-muted -mt-1 mb-4">Código para invitar. Cualquiera de la liga puede pasarlo.</p>
      <InviteCode code={lg.code} league={lg.name} />
      {admin && (
        <button className="mt-3 text-sm text-muted hover:text-fg transition-colors" onClick={() => setAsk({ kind: "newCode" })}>
          Crear un código nuevo
        </button>
      )}

      <p className="mt-6 mb-1 text-sm font-semibold">{lg.members.length} {lg.members.length === 1 ? "entrenador" : "entrenadores"}</p>
      <ul>
        {lg.members.map((m) => (
          <li key={m.id} className="border-t border-line first:border-0">
            <button disabled={!admin} onClick={() => setSel(m)} className={clsx("w-full flex items-center gap-3 py-2.5 text-left", admin && "hover:text-fg")}>
              <span className="size-8 rounded-full bg-white/[0.08] grid place-items-center font-display font-semibold">{m.username[0]?.toUpperCase()}</span>
              <span className="flex-1 truncate">
                {m.username}
                {m.id === meId && <span className="ml-2 text-xs text-muted">tú</span>}
              </span>
              {m.admin && <span className="text-xs text-muted">Admin</span>}
              {admin && <span className="text-xs text-faint tabular">{m.signingCards} fichajes</span>}
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={renaming} onClose={() => setRenaming(false)} title="Nombre de la liga">
        <form onSubmit={async (e) => { e.preventDefault(); if (await act({ action: "rename", name }, "Nombre cambiado")) setRenaming(false); }} className="pt-2 pb-2">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="w-full h-12 rounded-xl bg-black/20 ring-1 ring-inset ring-white/10 px-4 text-[16px] outline-none focus:ring-2 focus:ring-accent/70" />
          <Button type="submit" className="mt-4 w-full" disabled={name.trim().length < 2}>Guardar nombre</Button>
        </form>
      </Sheet>

      <Sheet open={!!current} onClose={() => setSel(null)} title={current?.username}>
        {current && (
          <div className="pt-1 pb-2 flex flex-col gap-2">
            <div className="flex items-center justify-between py-2">
              <span>Fichajes disponibles</span>
              <span className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => act({ action: "signingCards", userId: current.id, delta: -1 })} disabled={current.signingCards === 0} aria-label="Quitar un fichaje">−</Button>
                <span className="w-6 text-center font-semibold tabular">{current.signingCards}</span>
                <Button size="sm" variant="ghost" onClick={() => act({ action: "signingCards", userId: current.id, delta: 1 })} aria-label="Dar un fichaje">+</Button>
              </span>
            </div>
            {current.id !== meId && (
              <Button variant="ghost" onClick={() => act({ action: "admin", userId: current.id, value: !current.admin }, current.admin ? "Ya no es admin" : "Ahora es admin")}>
                {current.admin ? "Quitar admin" : "Hacer admin de la liga"}
              </Button>
            )}
            {current.id !== meId && (
              <Button variant="danger" onClick={() => { setAsk({ kind: "remove", id: current.id, username: current.username }); setSel(null); }}>
                Sacar de la liga
              </Button>
            )}
          </div>
        )}
      </Sheet>
      <ConfirmSheet
        open={!!ask}
        onClose={() => setAsk(null)}
        title={ask?.kind === "remove" ? `¿Sacar a ${ask.username}?` : "¿Crear un código nuevo?"}
        label={ask?.kind === "remove" ? "Sacar de la liga" : "Crear código nuevo"}
        danger={ask?.kind === "remove"}
        onConfirm={async () => {
          if (!ask) return;
          const ok = ask.kind === "remove" ? await act({ action: "remove", userId: ask.id }, "Fuera de la liga") : await act({ action: "newCode" }, "Código nuevo creado");
          if (ok) setAsk(null);
        }}
      >
        {ask?.kind === "remove" ? "Deja de ver la liga y su equipo sale de la clasificación. Puede volver a entrar con el código." : "El código actual dejará de funcionar. Quien ya está dentro no se ve afectado."}
      </ConfirmSheet>
    </Glass>
  );
}
