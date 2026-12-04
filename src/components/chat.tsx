"use client";

import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { useStore } from "@/lib/client/store";
import { fmtTime } from "@/lib/client/format";
import { Segmented } from "./ui";
import { IconSend } from "./icons";

type Msg = { id: number; userId: string; text: string; createdAt: string };
type Act = { id: number; kind: string; message: string; createdAt: string; userId: string | null };

const KIND_DOT: Record<string, string> = { card: "bg-bad", resolved: "bg-accent", late: "bg-gold", schedule: "bg-info", transfer: "bg-good", join: "bg-good", locked: "bg-white/50", cards_open: "bg-info" };

export function ChatPanel({ full }: { full?: boolean }) {
  const { state } = useStore();
  const [tab, setTab] = useState<"chat" | "feed">("chat");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [acts, setActs] = useState<Act[]>([]);
  const [text, setText] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const last = useRef(0);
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
  }, [msgs.length, tab]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    const m = await api<Msg>("/api/chat", { body: { text: t } }).catch(() => null);
    if (m) {
      last.current = Math.max(last.current, m.id);
      setMsgs((x) => [...x, m]);
    }
  }

  const highlight = (t: string) =>
    t.split(/(@[\p{L}\p{N}_.-]{2,20})/gu).map((part, i) => (part.startsWith("@") ? <span key={i} className="text-accent font-medium">{part}</span> : part));

  return (
    <div className={clsx("flex flex-col min-h-0", full ? "h-[calc(100dvh-220px)]" : "h-full")}>
      <div className="flex items-center justify-between gap-2 p-3 pb-2">
        <h2 className="font-display text-xl uppercase font-semibold pl-1">La peña</h2>
        <Segmented layoutId={full ? "chat-tab-m" : "chat-tab"} value={tab} onChange={setTab} options={[{ value: "chat", label: "Chat" }, { value: "feed", label: "Actividad" }]} />
      </div>
      <div className="flex-1 overflow-y-auto no-scrollbar px-3">
        {tab === "chat" ? (
          <ul className="flex flex-col gap-1.5 py-2">
            <AnimatePresence initial={false}>
              {msgs.map((m, i) => {
                const mine = m.userId === meId;
                const first = i === 0 || msgs[i - 1].userId !== m.userId;
                return (
                  <motion.li key={m.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={clsx("flex flex-col max-w-[85%]", mine ? "self-end items-end" : "self-start items-start")}>
                    {first && !mine && <span className="text-[11px] text-muted px-2 mt-2 mb-0.5">{names.get(m.userId)}</span>}
                    <span className={clsx("px-3.5 py-2 rounded-[18px] text-[14.5px] leading-snug break-words", mine ? "bg-accent text-accent-ink rounded-br-md" : "bg-white/[0.07] rounded-bl-md")}>
                      {mine ? m.text : highlight(m.text)}
                    </span>
                    <span className="text-[10px] text-faint px-2 mt-0.5">{fmtTime(m.createdAt)}</span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
            {!msgs.length && <li className="text-sm text-muted text-center py-10">Aún no hay mensajes. Rompe el hielo.</li>}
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
        <form onSubmit={send} className="p-3 pt-2">
          <div className="flex items-center gap-2 rounded-2xl bg-white/[0.06] border border-white/10 pl-4 pr-1.5 focus-within:border-accent/50 transition">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Escribe… usa @nombre para avisar" className="flex-1 h-11 bg-transparent outline-none text-[15px] min-w-0" />
            <button type="submit" disabled={!text.trim()} aria-label="Enviar" className="size-9 grid place-items-center rounded-xl bg-accent text-accent-ink disabled:opacity-30 transition">
              <IconSend className="size-[18px]" />
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
