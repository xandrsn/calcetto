"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client/api";
import { Button, soft } from "@/components/ui";
import { InviteCode } from "@/components/invite";
import { Wordmark } from "../logo";

type Step = "join" | "create" | "created";

const input = "w-full h-12 rounded-xl bg-black/20 ring-1 ring-inset ring-white/10 px-4 text-[16px] outline-none focus-visible:outline-none placeholder:text-faint focus:ring-2 focus:ring-accent/70 transition";

export default function Liga() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("join");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [created, setCreated] = useState<{ name: string; code: string } | null>(null);

  const go = (s: Step) => {
    setErr("");
    setStep(s);
  };
  const enter = () => {
    router.replace("/plantilla");
    router.refresh();
  };

  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/api/league", { body: { action: "join", code } });
      enter();
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const lg = await api<{ name: string; code: string }>("/api/league", { body: { action: "create", name } });
      setCreated(lg);
      setStep("created");
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const slide = { initial: { opacity: 0, x: 14 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -14 }, transition: soft };

  return (
    <div>
      <Wordmark className="mb-12" />
      <AnimatePresence mode="wait" initial={false}>
        {step === "join" && (
          <motion.form key="join" onSubmit={join} {...slide}>
            <h1 className="font-display text-[34px] leading-[1.02] font-semibold">Únete a tu liga</h1>
            <p className="mt-2 text-sm text-muted">Pide el código a quien la creó. Son 6 caracteres.</p>
            <input
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              placeholder="ABC234"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              aria-label="Código de la liga"
              className={`${input} mt-8 h-14 text-center font-display text-2xl font-semibold tracking-[0.3em] placeholder:tracking-[0.3em]`}
            />
            {err && <p className="mt-3 text-sm text-bad">{err}</p>}
            <Button type="submit" size="lg" loading={busy} disabled={code.length !== 6} className="mt-6 w-full">Unirme</Button>
            <div className="mt-10 pt-6 border-t border-line">
              <p className="text-sm text-muted">¿Eres quien organiza?</p>
              <Button type="button" variant="ghost" className="mt-3 w-full" onClick={() => go("create")}>Crear una liga nueva</Button>
            </div>
          </motion.form>
        )}

        {step === "create" && (
          <motion.form key="create" onSubmit={create} {...slide}>
            <h1 className="font-display text-[34px] leading-[1.02] font-semibold">Crea tu liga</h1>
            <p className="mt-2 text-sm text-muted">Te daremos un código para invitar a los demás. Serás quien la administra.</p>
            <label htmlFor="lg-name" className="block mt-8 text-sm font-medium text-muted">Nombre de la liga</label>
            <input id="lg-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="La peña del domingo" className={`${input} mt-2`} />
            {err && <p className="mt-3 text-sm text-bad">{err}</p>}
            <Button type="submit" size="lg" loading={busy} disabled={name.trim().length < 2} className="mt-6 w-full">Crear liga</Button>
            <Button type="button" variant="quiet" className="mt-3 w-full" onClick={() => go("join")}>Tengo un código</Button>
          </motion.form>
        )}

        {step === "created" && created && (
          <motion.div key="created" {...slide}>
            <h1 className="font-display text-[34px] leading-[1.02] font-semibold">{created.name} ya existe</h1>
            <p className="mt-2 text-sm text-muted">Pasa este código a tus amigos. También lo tendréis todos dentro de la app, en Ajustes.</p>
            <InviteCode code={created.code} league={created.name} className="mt-8" />
            <Button size="lg" className="mt-6 w-full" onClick={enter}>Elegir mi plantilla</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
