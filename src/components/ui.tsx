"use client";

import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { useEffect, useState } from "react";
import { countdown } from "@/lib/client/format";

export const spring = { type: "spring", stiffness: 420, damping: 34, mass: 0.8 } as const;
export const soft = { type: "spring", stiffness: 260, damping: 30 } as const;

export function Glass({ className, children, as: As = "div", ...rest }: React.HTMLAttributes<HTMLDivElement> & { as?: "div" | "section" | "article" }) {
  return (
    <As className={clsx("glass rounded-[20px]", className)} {...rest}>
      {children}
    </As>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  loading,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "quiet" | "danger" | "red"; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      transition={spring}
      className={clsx(
        "relative inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-[background-color,color,box-shadow] duration-200 disabled:opacity-40 disabled:pointer-events-none select-none",
        size === "sm" && "h-9 px-3.5 text-sm",
        size === "md" && "h-11 px-5 text-[15px]",
        size === "lg" && "h-[52px] px-6 text-base",
        variant === "primary" && "bg-accent text-accent-ink hover:bg-white shadow-[inset_0_-2px_0_rgb(15_38_25/0.12)]",
        variant === "ghost" && "bg-white/[0.06] text-fg ring-1 ring-inset ring-white/10 hover:bg-white/[0.1]",
        variant === "quiet" && "text-muted hover:text-fg hover:bg-white/[0.06]",
        variant === "danger" && "bg-bad/15 text-[#ff968e] border border-bad/30 hover:bg-bad/20",
        variant === "red" && "bg-bad text-white hover:bg-[#f0554c] shadow-[inset_0_-2px_0_rgb(0_0_0/0.15)]",
        className,
      )}
      {...(rest as React.ComponentProps<typeof motion.button>)}
    >
      <span className={clsx("inline-flex items-center gap-2", loading && "opacity-0")}>{children}</span>
      {loading && <Spinner className="absolute" />}
    </motion.button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx("size-4 rounded-full border-2 border-current border-r-transparent animate-spin", className)} />;
}

export function Segmented<T extends string>({ value, onChange, options, className, layoutId }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; className?: string; layoutId: string }) {
  return (
    <div className={clsx("inline-flex rounded-[14px] p-1 gap-0.5 bg-black/20 ring-1 ring-inset ring-white/[0.07]", className)} role="tablist">
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} onClick={() => onChange(o.value)} className={clsx("relative h-10 px-3.5 rounded-[10px] text-sm font-medium transition-colors duration-200", o.value === value ? "text-accent-ink" : "text-muted hover:text-fg")}>
          {o.value === value && <motion.span layoutId={layoutId} transition={spring} className="absolute inset-0 rounded-[10px] bg-accent" />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Bottom sheet on phones, centered panel on wider screens. */
export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={onClose} />
          <motion.div
            role="dialog"
            aria-modal
            className={clsx("glass-strong relative w-full max-h-[88dvh] overflow-hidden rounded-t-[24px] sm:rounded-[24px] flex flex-col", wide ? "sm:max-w-2xl" : "sm:max-w-md")}
            initial={{ y: 60, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 50, opacity: 0, scale: 0.98 }}
            transition={soft}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, i) => i.offset.y > 110 && onClose()}
          >
            <div className="sm:hidden mx-auto mt-2.5 h-1 w-10 rounded-full bg-white/20" />
            {title && (
              <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
                <h2 className="font-display text-2xl font-semibold">{title}</h2>
                <button onClick={onClose} aria-label="Cerrar" className="size-9 grid place-items-center rounded-full text-muted hover:text-fg hover:bg-white/10">
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </button>
              </div>
            )}
            <div className="overflow-y-auto overscroll-contain px-5 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function Countdown({ to, className }: { to: string; className?: string }) {
  const now = useNow();
  return <span className={clsx("tabular", className)} suppressHydrationWarning>{countdown(to, now)}</span>;
}

export function Pill({ children, tone = "neutral", className }: { children: React.ReactNode; tone?: "neutral" | "accent" | "gold" | "good" | "bad" | "info"; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full text-xs font-medium whitespace-nowrap",
        tone === "neutral" && "bg-white/[0.07] text-muted",
        tone === "accent" && "bg-accent text-accent-ink",
        tone === "gold" && "bg-gold/15 text-gold",
        tone === "good" && "bg-good/15 text-good",
        tone === "bad" && "bg-bad/15 text-bad",
        tone === "info" && "bg-info/15 text-info",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SectionTitle({ children, action, className }: { children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={clsx("flex items-end justify-between gap-3 mb-3", className)}>
      <h2 className="font-display text-xl leading-tight font-semibold">{children}</h2>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("rounded-[20px] bg-white/[0.045] animate-pulse", className)} />;
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Glass className="p-6 text-center">
      <p className="font-display text-xl font-semibold">{title}</p>
      {children && <p className="mt-1.5 text-sm text-muted max-w-sm mx-auto">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </Glass>
  );
}

/** Page enter animation, applied by each page's root. */
export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className={className}>
      {children}
    </motion.div>
  );
}

/** In-app confirmation, instead of the browser's confirm(). */
export function ConfirmSheet({ open, title, children, label, danger, onConfirm, onClose }: { open: boolean; title: string; children?: React.ReactNode; label: string; danger?: boolean; onConfirm: () => void | Promise<unknown>; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {children && <p className="text-sm text-muted -mt-1">{children}</p>}
      <div className="mt-5 mb-2 flex gap-2">
        <Button variant="quiet" onClick={onClose}>Cancelar</Button>
        <Button
          variant={danger ? "red" : "primary"}
          className="flex-1"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm();
            } finally {
              setBusy(false);
            }
          }}
        >
          {label}
        </Button>
      </div>
    </Sheet>
  );
}
