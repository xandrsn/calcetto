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

type Overlay = { id: number; apply: (s: AppState) => AppState; settled?: number };

/**
 * State shown = latest server snapshot + every local change not yet confirmed
 * by a snapshot fetched after it was saved. So a tap shows instantly, rapid
 * taps never undo each other, and a slow or stale response can't revert a pick.
 */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [server, setServer] = useState<AppState | null>(null);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [catalog, setCatalog] = useState<{ players: Player[]; teams: Team[] }>({ players: [], teams: [] });
  const [toasts, setToasts] = useState<Ctx["toasts"]>([]);
  const seq = useRef(0);
  const clock = useRef(0); // monotonic order of "request started" / "change saved"
  const lastApplied = useRef(0);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve()); // writes reach the server in tap order

  const refresh = useCallback(async () => {
    const started = ++clock.current;
    const s = await api<AppState>("/api/state");
    if (started < lastApplied.current) return; // an even newer snapshot already landed
    lastApplied.current = started;
    setServer(s);
    // Changes saved before this request started are now part of the snapshot.
    setOverlays((o) => o.filter((x) => !(x.settled !== undefined && x.settled < started)));
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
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
      const id = ++seq.current;
      setOverlays((o) => [...o, { id, apply: local }]);
      const job = queue.current.catch(() => {}).then(run);
      queue.current = job;
      try {
        await job;
        const settled = ++clock.current;
        setOverlays((o) => o.map((x) => (x.id === id ? { ...x, settled } : x)));
        // One quiet re-sync after a burst of taps, not one per tap.
        if (syncTimer.current) clearTimeout(syncTimer.current);
        syncTimer.current = setTimeout(() => refresh().catch(() => {}), 1200);
      } catch (e) {
        setOverlays((o) => o.filter((x) => x.id !== id));
        toast((e as Error).message, "error");
        throw e;
      }
    },
    [refresh, toast],
  );

  const state = useMemo(() => (server ? overlays.reduce((s, o) => o.apply(s), server) : null), [server, overlays]);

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
