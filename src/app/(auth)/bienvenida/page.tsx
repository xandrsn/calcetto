"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { Button, Glass, Page } from "@/components/ui";
import { Wordmark } from "../logo";

export default function Bienvenida() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/api/me", { method: "PATCH", body: { username: name } });
      router.replace("/plantilla");
      router.refresh();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  }

  return (
    <Page>
      <Wordmark className="mb-8 justify-center" />
      <Glass className="glass-strong p-6 sm:p-7">
        <form onSubmit={save}>
          <h1 className="font-display text-[34px] leading-[0.95] font-semibold uppercase">¿Cómo te llamamos?</h1>
          <p className="mt-2 text-sm text-muted">Es el nombre que verán los demás en la clasificación y el chat.</p>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="Tu nombre de mánager" className="mt-6 w-full h-12 rounded-2xl bg-white/[0.06] border border-white/10 px-4 text-[16px] outline-none focus:border-accent/60" />
          {err && <p className="mt-3 text-sm text-bad">{err}</p>}
          <Button type="submit" size="lg" loading={busy} disabled={name.trim().length < 2} className="mt-6 w-full">Empezar: elegir mi plantilla</Button>
        </form>
      </Glass>
    </Page>
  );
}
