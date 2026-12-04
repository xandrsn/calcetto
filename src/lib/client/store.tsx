"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import type { AppState, Player, Team } from "./types";

type Ctx = {
  state: AppState | null;
  players: Map<string, Player>;
  teams: Map<string, Team>;
  playerList: Player[];
  refresh: () => Promise<void>;
  /** Apply a local change immediately, run the request, then re-sync (rolls back on error). */
  mutate: (local: (s: AppState) => AppState, run: () => Promise<unknown>) => Promise<void>;
  toast: (msg: string, tone?: "ok" | "error") => void;
  toasts: { id: number; msg: string; tone: "ok" | "error" }[];
};

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [catalog, setCatalog] = useState<{ players: Player[]; teams: Team[] }>({ players: [], teams: [] });
  const [toasts, setToasts] = useState<Ctx["toasts"]>([]);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const s = await api<AppState>("/api/state");
    setState(s);
  }, []);

  useEffect(() => {
    api<AppState>("/api/state").then(setState).catch(() => {});
    api<{ players: Player[]; teams: Team[] }>("/api/players").then(setCatalog).catch(() => {});
    const t = setInterval(() => document.visibilityState === "visible" && refresh().catch(() => {}), 45_000);
    const onFocus = () => refresh().catch(() => {});
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const toast = useCallback((msg: string, tone: "ok" | "error" = "ok") => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, msg, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3400);
  }, []);

  const mutate = useCallback<Ctx["mutate"]>(
    async (local, run) => {
      const prev = state;
      if (prev) setState(local(prev));
      try {
        await run();
      } catch (e) {
        if (prev) setState(prev);
        toast((e as Error).message, "error");
        throw e;
      } finally {
        refresh().catch(() => {});
      }
    },
    [state, refresh, toast],
  );

  const value = useMemo<Ctx>(
    () => ({
      state,
      players: new Map(catalog.players.map((p) => [p.id, p])),
      teams: new Map(catalog.teams.map((t) => [t.id, t])),
      playerList: catalog.players,
      refresh,
      mutate,
      toast,
      toasts,
    }),
    [state, catalog, refresh, mutate, toast, toasts],
  );
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside provider");
  return c;
}
