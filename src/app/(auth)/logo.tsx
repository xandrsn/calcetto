export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <circle cx="16" cy="16" r="14.5" fill="none" stroke="currentColor" strokeOpacity=".35" />
        <path d="M16 6.5l5.6 4.1-2.1 6.6h-7l-2.1-6.6z" fill="var(--color-accent)" />
        <path d="M16 6.5V2M21.6 10.6l4.3-1.4M19.5 17.2l2.7 3.7M12.5 17.2l-2.7 3.7M10.4 10.6L6.1 9.2" stroke="currentColor" strokeOpacity=".35" />
      </svg>
      <span className="font-display text-[28px] font-semibold uppercase tracking-tight leading-none">Calcetto</span>
    </div>
  );
}
