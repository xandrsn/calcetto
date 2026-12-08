"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { fmtTime } from "@/lib/client/format";
import { Segmented } from "./ui";
import { IconSend } from "./icons";

type Msg = { id: number; userId: string; text: string; createdAt: string };
type Act = { id: number; kind: string; message: string; createdAt: string; userId: string | null };

// ── Unread ──────────────────────────────────────────────────────────────────
// The chat panel (always mounted: rail on desktop, hidden on phones) reports
// the newest message from someone else; it marks it read only when visible.
const SEEN = "pachanga:chat-seen";
let latestOther = 0;
const emit = () => window.dispatchEvent(new Event("chat:change"));
function subscribe(cb: () => void) {
  window.addEventListener("chat:change", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("chat:change", cb);
    window.removeEventListener("storage", cb);
  };
}
function unreadSnapshot() {
  const raw = localStorage.getItem(SEEN);
  if (raw === null) return false; // first visit: nothing is "new"
  return latestOther > Number(raw);
}
export function useChatUnread() {
  return useSyncExternalStore(subscribe, unreadSnapshot, () => false);
}

const KIND_DOT: Record<string, string> = { card: "bg-bad", resolved: "bg-accent", late: "bg-gold", schedule: "bg-info", transfer: "bg-good", join: "bg-good", locked: "bg-white/50", cards_open: "bg-info" };

export function ChatPanel({ full }: { full?: boolean }) {
  const { state } = useStore();
  const [tab, setTab] = useState<"chat" | "feed">("chat");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [acts, setActs] = useState<Act[]>([]);
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [mentionClosed, setMentionClosed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  // Optimistic: the bubble shows at once; on failure it stays, marked, with a retry.
  const [outbox, setOutbox] = useState<{ key: number; text: string; failed?: boolean }[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const last = useRef(0);
  const seq = useRef(0);
  const names = new Map((state?.users ?? []).map((u) => [u.id, u.username ?? "?"]));
  const meId = state?.me?.id;

  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const r = await api<{ messages: Msg[]; activity: Act[] }>(`/api/chat${last.current ? `?after=${last.current}` : ""}`);
        if (!alive) return;
        if (r.messages.length) {
          last.current = r.messages[r.messages.length - 1].id;
          setMsgs((m) => [...m, ...r.messages.filter((x) => !m.some((y) => y.id === x.id))].slice(-200));
        }
        setActs(r.activity);
        setReady(true);
      } catch {}
    };
    pull();
    const t = setInterval(() => document.visibilityState === "visible" && pull(), 5000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length, outbox.length, tab]);

  useEffect(() => {
    if (!ready) return;
    const newest = msgs.filter((m) => m.userId !== meId).at(-1)?.id ?? 0;
    latestOther = Math.max(latestOther, newest);
    const visible = !!rootRef.current?.offsetParent && tab === "chat";
    const seen = localStorage.getItem(SEEN);
    if (visible || seen === null) localStorage.setItem(SEEN, String(Math.max(Number(seen ?? 0), latestOther)));
    emit();
  }, [ready, msgs, meId, tab]);

  async function deliver(key: number, t: string) {
    setOutbox((o) => o.map((x) => (x.key === key ? { ...x, failed: false } : x)));
    try {
      const m = await api<Msg>("/api/chat", { body: { text: t } });
      last.current = Math.max(last.current, m.id);
      setMsgs((x) => (x.some((y) => y.id === m.id) ? x : [...x, m]));
      setOutbox((o) => o.filter((x) => x.key !== key));
    } catch {
      setOutbox((o) => o.map((x) => (x.key === key ? { ...x, failed: true } : x)));
    }
  }
  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    const key = ++seq.current;
    setOutbox((o) => [...o, { key, text: t }]);
    deliver(key, t);
  }

  // Known names first (they can have spaces), longest first; else a bare @word.
  const known = [...names.values()].filter((n) => n.length > 1).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const mentionRe = new RegExp(`(@(?:${[...known, "[\\p{L}\\p{N}_.-]{2,20}"].join("|")}))`, "giu");
  const highlight = (t: string) =>
    t.split(mentionRe).map((part, i) => (i % 2 ? <span key={i} className="font-semibold underline decoration-fg/40 underline-offset-2">{part}</span> : part));

  // @ autocomplete: the word being typed right before the caret.
  const fold = (x: string) => x.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const at = /(?:^|\s)@([^\s@]{0,20})$/u.exec(text.slice(0, caret));
  const suggestions = at
    ? (state?.users ?? []).filter((u) => u.id !== meId && u.username && fold(u.username).startsWith(fold(at[1]))).slice(0, 6)
    : [];
  const open = suggestions.length > 0 && !mentionClosed;
  function mention(username: string) {
    const start = caret - (at?.[1].length ?? 0);
    const next = `${text.slice(0, start)}${username} ${text.slice(caret)}`;
    setText(next);
    const pos = start + username.length + 1;
    setCaret(pos);
    setActive(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.setSelectionRange(pos, pos);
    });
  }
  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : suggestions.length - 1)) % suggestions.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      mention(suggestions[Math.min(active, suggestions.length - 1)].username!);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setMentionClosed(true);
    }
  }

  return (
    <div ref={rootRef} className={clsx("flex flex-col min-h-0", full ? "h-[calc(100dvh-220px)]" : "h-full")}>
      <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-2">
        <h2 className="font-display text-xl font-semibold pl-1 truncate min-w-0">{state?.league?.name ?? "Tu liga"}</h2>
        <Segmented layoutId={full ? "chat-tab-m" : "chat-tab"} value={tab} onChange={setTab} options={[{ value: "chat", label: "Chat" }, { value: "feed", label: "Actividad" }]} />
      </div>
      <div className="flex-1 overflow-y-auto no-scrollbar px-3">
        {tab === "chat" ? (
          <ul className="flex flex-col gap-1.5 py-2">
            <AnimatePresence initial={false}>
              {msgs.map((m, i) => {
                const mine = m.userId === meId;
                const first = i === 0 || msgs[i - 1].userId !== m.userId;
                const next = msgs[i + 1];
                // One time per run of messages, not under every bubble.
                const stamp = !next || next.userId !== m.userId || new Date(next.createdAt).getTime() - new Date(m.createdAt).getTime() > 10 * 60_000;
                return (
                  <motion.li key={m.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={clsx("flex flex-col max-w-[85%]", mine ? "self-end items-end" : "self-start items-start")}>
                    {first && !mine && <span className="text-[11px] text-muted px-2 mt-2 mb-0.5">{names.get(m.userId)}</span>}
                    <span className={clsx("px-3.5 py-2 rounded-[18px] text-[14.5px] leading-snug break-words", mine ? "bg-accent text-accent-ink rounded-br-md" : "bg-white/[0.07] rounded-bl-md")}>
                      {mine ? m.text : highlight(m.text)}
                    </span>
                    {stamp && <span className="text-[11px] text-muted px-2 mt-0.5 mb-1">{fmtTime(m.createdAt)}</span>}
                  </motion.li>
                );
              })}
              {outbox.map((o) => (
                <motion.li key={`o${o.key}`} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col max-w-[85%] self-end items-end">
                  <span className={clsx("px-3.5 py-2 rounded-[18px] rounded-br-md text-[14.5px] leading-snug break-words bg-accent text-accent-ink transition-opacity", !o.failed && "opacity-60")}>{o.text}</span>
                  {o.failed ? (
                    <button onClick={() => deliver(o.key, o.text)} className="text-[12px] text-[#ff968e] px-2 py-1">No enviado · Reintentar</button>
                  ) : (
                    <span className="text-[11px] text-muted px-2 mt-0.5 mb-1">Enviando…</span>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
            {!msgs.length && !outbox.length && <li className="text-sm text-muted text-center py-10">Aún no hay mensajes. Rompe el hielo.</li>}
            <div ref={endRef} />
          </ul>
        ) : (
          <ul className="py-2">
            {acts.map((a) => (
              <li key={a.id} className="flex gap-3 py-2.5 border-b border-line last:border-0">
                <span className={clsx("mt-1.5 size-2 shrink-0 rounded-full", KIND_DOT[a.kind] ?? "bg-white/40")} />
                <span className="min-w-0">
                  <span className="block text-[13.5px] leading-snug">{a.message}</span>
                  <span className="block text-[11px] text-faint mt-0.5">{new Date(a.createdAt).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                </span>
              </li>
            ))}
            {!acts.length && <li className="text-sm text-muted text-center py-10">Sin actividad todavía.</li>}
          </ul>
        )}
      </div>
      {tab === "chat" && (
        <form onSubmit={send} className="relative p-3 pt-2">
          <AnimatePresence>
            {open && (
              <motion.ul
                id={listId}
                role="listbox"
                aria-label="Mencionar a"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 6, transition: { duration: 0.12 } }}
                transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
                className="absolute left-3 right-3 bottom-full mb-1 rounded-2xl bg-[#1d2120] border border-white/10 shadow-[0_12px_32px_rgb(0_0_0/0.45)] p-1.5 z-10"
              >
                {suggestions.map((u, i) => (
                  <li key={u.id} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => mention(u.username!)}
                      onMouseEnter={() => setActive(i)}
                      className={clsx("w-full flex items-center gap-2.5 h-10 px-2.5 rounded-xl text-left text-sm transition-colors duration-150", i === active ? "bg-white/[0.08]" : "")}
                    >
                      <span className="size-7 grid place-items-center rounded-full bg-white/10 text-xs font-semibold">{u.username!.slice(0, 1).toUpperCase()}</span>
                      <span className="font-semibold">{u.username}</span>
                    </button>
                  </li>
                ))}
              </motion.ul>
            )}
          </AnimatePresence>
          <div className="flex items-center gap-2 rounded-2xl bg-white/[0.06] border border-white/10 pl-4 pr-1.5 focus-within:border-accent/50 transition">
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setCaret(e.target.selectionStart ?? e.target.value.length);
                setMentionClosed(false);
                setActive(0);
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart ?? 0)}
              onKeyDown={onKey}
              onBlur={() => setMentionClosed(true)}
              onFocus={() => setMentionClosed(false)}
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              maxLength={500} placeholder="Mensaje… @ para avisar a alguien" className="flex-1 h-11 bg-transparent outline-none text-[16px] min-w-0" />
            <button type="submit" disabled={!text.trim()} aria-label="Enviar" className="size-10 grid place-items-center rounded-xl bg-accent text-accent-ink disabled:opacity-30 transition">
              <IconSend className="size-[18px]" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
