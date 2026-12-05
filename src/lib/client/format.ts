const TZ = "Europe/Madrid";

export const fmtTime = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("es-ES", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(d)) : "—";
export const fmtDay = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("es-ES", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(new Date(d)) : "Sin fecha";
export const fmtDayLong = (d: string | Date | null | undefined) =>
  d ? new Intl.DateTimeFormat("es-ES", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(d)) : "Sin fecha";
export const fmtPts = (n: number) => Math.round(n).toLocaleString("es-ES");
export const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("es-ES")}`;

export function countdown(to: string | Date, now: number) {
  let s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();

/** Countdown for prose: "2 días y 4 h", "1 h 58 min", "12 min". */
export function countdownWords(to: string | Date, now: number) {
  const s = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} ${d === 1 ? "día" : "días"}${h ? ` y ${h} h` : ""}`;
  if (h > 0) return `${h} h ${m} min`;
  return m > 0 ? `${m} min` : "nada";
}

/** Shared ranks: tied managers get the same position (1, 1, 3…). */
export const rankIn = (totals: number[], total: number) => 1 + totals.filter((t) => t > total).length;
