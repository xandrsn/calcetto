"use client";

import { AnimatePresence, motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/client/api";
import { Button, Glass, soft } from "@/components/ui";
import { Wordmark } from "../logo";

function EntrarInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [invite, setInvite] = useState("");
  const [needInvite, setNeedInvite] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(params.get("e") === "link" ? "El enlace ha caducado o ya se usó. Pide un código nuevo." : "");
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (step === "code") codeRef.current?.focus();
  }, [step]);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setErr("");
    try {
      await api("/api/auth/start", { body: { email, invite } });
      setStep("code");
      setCode("");
    } catch (x) {
      if (x instanceof ApiError && x.code === "invite_required") setNeedInvite(true);
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(value: string) {
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ needsUsername: boolean }>("/api/auth/verify", { body: { email, code: value } });
      router.replace(r.needsUsername ? "/bienvenida" : "/");
      router.refresh();
    } catch (x) {
      setErr((x as Error).message);
      setCode("");
      setBusy(false);
    }
  }

  return (
    <div>
      <Wordmark className="mb-8 justify-center" />
      <Glass className="glass-strong p-6 sm:p-7 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {step === "email" ? (
            <motion.form key="email" onSubmit={send} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={soft}>
              <h1 className="font-display text-[34px] leading-[0.95] font-semibold uppercase">Tu fantasy de LaLiga</h1>
              <p className="mt-2 text-sm text-muted">Entra con tu email. Te mandamos un código, sin contraseñas.</p>
              <label className="block mt-6 text-xs font-medium uppercase tracking-wider text-muted" htmlFor="email">Email</label>
              <input id="email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tu@email.com" className="mt-2 w-full h-12 rounded-2xl bg-white/[0.06] border border-white/10 px-4 text-[16px] outline-none focus:border-accent/60 focus:bg-white/[0.08] transition" />
              <AnimatePresence>
                {needInvite && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <label className="block mt-4 text-xs font-medium uppercase tracking-wider text-muted" htmlFor="invite">Código de invitación</label>
                    <input id="invite" value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="Te lo pasa quien organiza la liga" className="mt-2 w-full h-12 rounded-2xl bg-white/[0.06] border border-white/10 px-4 text-[16px] outline-none focus:border-accent/60" />
                  </motion.div>
                )}
              </AnimatePresence>
              {err && <p className="mt-3 text-sm text-bad">{err}</p>}
              <Button type="submit" size="lg" loading={busy} className="mt-6 w-full">Enviarme el código</Button>
            </motion.form>
          ) : (
            <motion.div key="code" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={soft}>
              <h1 className="font-display text-[34px] leading-[0.95] font-semibold uppercase">Revisa tu correo</h1>
              <p className="mt-2 text-sm text-muted">
                Hemos enviado un código a <span className="text-fg">{email}</span>. También puedes tocar el enlace del email.
              </p>
              <div className="relative mt-6" onClick={() => codeRef.current?.focus()}>
                <input
                  ref={codeRef}
                  value={code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  aria-label="Código de 6 cifras"
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                    setCode(v);
                    if (v.length === 6) verify(v);
                  }}
                  className="absolute inset-0 opacity-0"
                  disabled={busy}
                />
                <div className="grid grid-cols-6 gap-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className={`h-14 rounded-2xl grid place-items-center font-display text-3xl font-semibold border transition ${i === code.length && !busy ? "border-accent/70 bg-white/[0.08]" : "border-white/10 bg-white/[0.05]"}`}>
                      <AnimatePresence>
                        {code[i] && (
                          <motion.span initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}>
                            {code[i]}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                  ))}
                </div>
              </div>
              {err && <p className="mt-3 text-sm text-bad">{err}</p>}
              <div className="mt-6 flex items-center justify-between">
                <Button variant="quiet" size="sm" onClick={() => setStep("email")}>Cambiar email</Button>
                <Button variant="quiet" size="sm" onClick={() => send()} disabled={busy}>Reenviar código</Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Glass>
      <p className="mt-6 text-center text-xs text-faint">Liga privada entre amigos · Temporada 2026-27</p>
    </div>
  );
}

export default function Entrar() {
  return (
    <Suspense>
      <EntrarInner />
    </Suspense>
  );
}
