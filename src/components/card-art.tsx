/**
 * Chalk illustrations for the trading cards. Each card gets a motif drawn on
 * its little pitch: one stroke weight, chalk by default, the referee's red and
 * yellow only where they mean something.
 */

const RED = "#e8483f";
const GOLD = "#f2c230";
const S = { fill: "none", stroke: "currentColor", strokeWidth: 2.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

type M = () => React.ReactNode;

const refCard = (fill: string): M => function RefCard() {
  return (
  <>
    <g transform="rotate(-12 60 40)">
      <rect x="47" y="14" width="27" height="38" rx="3" fill={fill} />
      <rect x="47" y="14" width="27" height="38" rx="3" fill="url(#shine)" />
    </g>
    <path {...S} d="M58 74c-2-8-1-14 3-19l6-4c2-1 4 1 3 3l-3 5M62 74c3-3 6-4 10-4" />
    <path {...S} strokeWidth={1.6} opacity={0.6} d="M34 22l-7-4M31 34h-8M84 18l7-5M89 30h8" />
  </>
  );
};

const coins = (n: number): M => function Coins() {
  return (
  <>
    {Array.from({ length: n }, (_, i) => (
      <g key={i} transform={`translate(${i % 2 ? 6 : 0} ${-i * 7})`}>
        <ellipse cx="57" cy="64" rx="17" ry="5.5" {...S} fill="#17191c" />
        <path {...S} d="M40 64v4c0 3 8 5.5 17 5.5s17-2.5 17-5.5v-4" />
      </g>
    ))}
    <text x="57" y={66 - (n - 1) * 7} textAnchor="middle" fontSize="7" fontWeight="700" fill="currentColor">€</text>
  </>
  );
};

const MOTIFS: Record<string, M> = {
  red_card: refCard(RED),
  yellow_card: refCard(GOLD),
  mordisco: () => (
    <>
      {refCard(RED)()}
      <path {...S} stroke={RED} d="M80 60l4-5 4 5 4-5 4 5" />
    </>
  ),
  hacienda: () => (
    <>
      <path {...S} d="M38 32h44M42 32v28M54 32v28M66 32v28M78 32v28M34 64h52M36 32l24-14 24 14" />
      <path {...S} stroke={RED} d="M86 22l8 8M94 22l-8 8" />
    </>
  ),
  iva: () => (
    <>
      <rect {...S} x="38" y="18" width="44" height="52" rx="3" />
      <path {...S} d="M46 30h28M46 38h20M46 46h24" />
      <text x="60" y="64" textAnchor="middle" fontSize="12" fontWeight="800" fill={RED}>21%</text>
    </>
  ),
  multa: () => (
    <>
      <rect {...S} x="30" y="30" width="26" height="20" rx="3" />
      <circle {...S} cx="43" cy="40" r="5" />
      <path {...S} d="M43 50v20M36 70h14" />
      <path {...S} stroke={RED} d="M60 36l18-8M60 40h22M60 44l18 8" />
    </>
  ),
  recorte: () => (
    <>
      <circle {...S} cx="44" cy="58" r="7" />
      <circle {...S} cx="44" cy="30" r="7" />
      <path {...S} d="M50 54l36-22M50 34l36 22" />
      <path {...S} strokeDasharray="3 5" opacity={0.6} d="M20 44h80" />
    </>
  ),
  embargo: () => (
    <>
      <path {...S} d="M36 30l6-10h18l6 10v26H36z" />
      <path {...S} d="M66 52c6 0 14 4 18 10H40" />
      <rect x="26" y="34" width="68" height="12" rx="2" fill={RED} transform="rotate(-14 60 40)" />
      <text x="60" y="43" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" transform="rotate(-14 60 40)">EMBARGADO</text>
    </>
  ),
  la_grada_pita: () => (
    <>
      <path {...S} d="M18 70h84M24 60h72M30 50h60M36 40h48" />
      {[30, 42, 54, 66, 78, 90].map((x) => <circle key={x} cx={x} cy="55" r="2.5" fill="currentColor" />)}
      {[38, 50, 62, 74, 86].map((x) => <circle key={x} cx={x} cy="45" r="2.5" fill="currentColor" />)}
      <path {...S} stroke={RED} d="M60 14v10M48 18l4 7M72 18l-4 7" />
    </>
  ),
  fiestero: () => (
    <>
      <path {...S} d="M60 10v10" />
      <circle {...S} cx="60" cy="38" r="18" />
      <path {...S} strokeWidth={1.4} d="M42 38h36M44 29h32M44 47h32M60 20c-7 6-7 30 0 36M60 20c7 6 7 30 0 36" />
      <path {...S} stroke={GOLD} strokeWidth={1.8} d="M26 20l3 3M92 22l-3 3M24 58l4-1M96 58l-4-1M34 72l2-3M86 72l-2-3" />
    </>
  ),
  robo: () => (
    <>
      <path {...S} d="M30 34c8-6 52-6 60 0-2 10-12 14-20 10l-10-4-10 4c-8 4-18 0-20-10z" />
      <circle cx="47" cy="37" r="3" fill="currentColor" />
      <circle cx="73" cy="37" r="3" fill="currentColor" />
      <path {...S} d="M44 60c6 6 26 6 32 0M60 60v12" />
    </>
  ),
  escudo: () => (
    <>
      <path {...S} d="M60 12l22 8v18c0 16-10 26-22 32-12-6-22-16-22-32V20z" />
      <path {...S} d="M50 42l7 7 14-15" />
    </>
  ),
  cerrojazo: () => (
    <>
      <rect {...S} x="22" y="28" width="76" height="34" rx="6" />
      <path {...S} d="M22 44h76M34 28v16M48 28v16M62 28v16M76 28v16" />
      <circle {...S} cx="38" cy="66" r="5" />
      <circle {...S} cx="82" cy="66" r="5" />
    </>
  ),
  muralla: () => (
    <>
      {[0, 1, 2, 3].map((r) => (
        <g key={r}>
          {[0, 1, 2, 3].map((c) => (
            <rect key={c} {...S} strokeWidth={2} x={26 + c * 18 + (r % 2 ? 9 : 0)} y={22 + r * 12} width="16" height="10" rx="1.5" />
          ))}
        </g>
      ))}
    </>
  ),
  primo_zumosol: () => (
    <>
      <path {...S} d="M30 66c0-12 6-18 14-20l4-14c2-6 10-6 12 0 2 4 0 10-4 12 10-2 22 2 28 10v12" />
      <path {...S} d="M48 32c6 2 10 6 10 10" />
      <path {...S} stroke={GOLD} strokeWidth={1.8} d="M88 30l4-4M92 40h6M84 22l1-6" />
    </>
  ),
  golden_glove: () => (
    <>
      <path {...S} stroke={GOLD} d="M42 70V44l-6-14c-1-4 4-6 6-2l6 12V20c0-4 6-4 6 0v18-22c0-4 6-4 6 0v22-18c0-4 6-4 6 0v20-14c0-4 6-4 6 0v26c0 12-6 22-18 22H42z" />
      <path {...S} stroke={GOLD} d="M42 62h30" />
    </>
  ),
  catenaccio: () => (
    <>
      <rect {...S} x="22" y="22" width="76" height="40" rx="2" />
      <path {...S} strokeWidth={1.2} opacity={0.6} d="M30 22v40M38 22v40M46 22v40M54 22v40M62 22v40M70 22v40M78 22v40M86 22v40M94 22v40M22 30h76M22 38h76M22 46h76M22 54h76" />
      <rect x="54" y="38" width="12" height="12" rx="2" {...S} fill="#17191c" />
      <path {...S} d="M57 38v-4a3 3 0 0 1 6 0v4" />
    </>
  ),
  sub_extra: () => (
    <>
      <rect {...S} x="34" y="14" width="40" height="54" rx="3" />
      <path {...S} d="M42 26h24M42 34h24M42 42h14" />
      <path {...S} d="M44 58c4-4 6 2 10-2s6 2 10-2" />
      <path {...S} d="M84 50l-14 18-4 2 1-4 14-18z" />
    </>
  ),
  jeque: () => (
    <>
      <path {...S} d="M60 14c8 14 16 24 16 34a16 16 0 0 1-32 0c0-10 8-20 16-34z" />
      <path {...S} stroke={GOLD} d="M52 50a8 8 0 0 0 8 8" />
    </>
  ),
  pitch_invader: () => (
    <>
      <circle cx="66" cy="18" r="5" fill="currentColor" />
      <path {...S} d="M64 26l-6 18 10 8 4 16M58 44l-12 6-4 14M62 30l12 6 8-6M62 30l-14-2-6-8" />
      <path {...S} strokeWidth={1.6} opacity={0.6} d="M24 40h12M20 50h14M26 60h10" />
    </>
  ),
  hat_trick_hero: () => (
    <>
      {[38, 60, 82].map((x, i) => (
        <g key={x} transform={`translate(${x} ${44 - (i === 1 ? 8 : 0)})`}>
          <circle {...S} r="10" />
          <path {...S} strokeWidth={1.6} d="M0-4l4 3-1.5 5h-5L-4-1zM0-4v-6M4-1l6-2M2.5 4l4 5M-2.5 4l-4 5M-4-1l-6-2" />
        </g>
      ))}
    </>
  ),
  estreno: () => (
    <>
      <rect {...S} x="28" y="26" width="64" height="40" />
      <path {...S} strokeWidth={1.2} opacity={0.5} d="M36 26v40M44 26v40M52 26v40M60 26v40M68 26v40M76 26v40M84 26v40M28 34h64M28 42h64M28 50h64M28 58h64" />
      <circle cx="74" cy="50" r="7" {...S} fill="#17191c" />
      <path stroke={GOLD} strokeWidth={2} fill={GOLD} d="M38 10l2.4 5 5.4.8-4 3.8 1 5.4-4.8-2.6-4.8 2.6 1-5.4-4-3.8 5.4-.8z" />
    </>
  ),
  tiki_taka: () => (
    <>
      {[[34, 60], [60, 22], [86, 60], [60, 48]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="5" fill="currentColor" />)}
      <path {...S} strokeDasharray="4 5" d="M38 56l18-28M64 26l18 28M82 60H38M40 58l16-8M64 50l18 8" />
    </>
  ),
  tridente: () => (
    <>
      <path {...S} d="M60 74V22M40 40V24M80 40V24M40 40c0 8 8 12 20 12s20-4 20-12" />
      <path {...S} d="M34 30l6-10 6 10M54 26l6-12 6 12M74 30l6-10 6 10" />
    </>
  ),
  chilena: () => (
    <>
      <path {...S} d="M40 64c4-10 12-18 22-20l10-14M62 44l16 2M54 50l-14-12M72 30l12-10" />
      <circle cx="48" cy="58" r="5" fill="currentColor" />
      <circle {...S} cx="92" cy="16" r="7" />
      <path {...S} strokeDasharray="3 5" opacity={0.7} d="M84 20c-10 2-14 4-20 10" />
    </>
  ),
  siuuu: () => (
    <>
      <circle cx="60" cy="16" r="5" fill="currentColor" />
      <path {...S} d="M60 24v22M60 30l-18-6M60 30l18-6M60 46l-12 12v10M60 46l12 12v10" />
      <path {...S} stroke={GOLD} strokeWidth={1.8} d="M32 70h56" />
      <text x="60" y="82" textAnchor="middle" fontSize="7" fontWeight="800" fill={GOLD} letterSpacing="1">SIUUU</text>
    </>
  ),
  mano_de_dios: () => (
    <>
      <path {...S} stroke={GOLD} d="M48 72V40l-4-16c-1-4 5-5 6-1l4 14V16c0-4 6-4 6 0v20-24c0-4 6-4 6 0v24-20c0-4 6-4 6 0v24-14c0-4 6-4 6 0v22c0 14-8 22-18 22z" />
      <circle {...S} cx="34" cy="20" r="8" />
    </>
  ),
  el_chiringuito: () => (
    <>
      <path {...S} d="M24 36c10-16 62-16 72 0zM60 20v50M30 70h60" />
      <path {...S} d="M42 70V52h36v18" />
      <path {...S} stroke={GOLD} d="M92 14a6 6 0 1 1-12 0 6 6 0 0 1 12 0z" />
    </>
  ),
  retirada: () => (
    <>
      <circle cx="60" cy="12" r="2.5" fill="currentColor" />
      <path {...S} d="M60 12l-14 22M60 12l14 22" />
      <path {...S} d="M38 34h14v16c0 4 6 6 6 12H34c0-6 4-8 4-12zM68 34h14v16c0 4 4 6 4 12H62c0-6 6-8 6-12z" />
      <path {...S} strokeWidth={1.4} d="M38 66l2 4M46 66l2 4M66 66l2 4M74 66l2 4" />
    </>
  ),
  francotirador: () => (
    <>
      <circle {...S} cx="60" cy="42" r="22" />
      <circle {...S} cx="60" cy="42" r="10" />
      <path {...S} d="M60 14v14M60 56v14M32 42h14M74 42h14" />
      <circle cx="60" cy="42" r="2.5" fill={RED} />
    </>
  ),
  prima: () => (
    <>
      <path {...S} d="M30 30h60v34H30z" />
      <path {...S} d="M30 30l30 20 30-20" />
      <path {...S} stroke={GOLD} d="M60 8v14M53 15h14" />
    </>
  ),
  motivacion: () => (
    <>
      <path {...S} d="M30 36v14l10 2 34 14V20L40 34z" />
      <path {...S} d="M40 52l4 14h8l-4-12" />
      <path {...S} strokeWidth={1.8} d="M84 30c6 4 6 20 0 24M90 24c10 6 10 30 0 36" />
    </>
  ),
  vitamina: () => (
    <>
      <g transform="rotate(-35 60 42)">
        <rect {...S} x="36" y="32" width="48" height="20" rx="10" />
        <path {...S} d="M60 32v20" />
        <path d="M46 32h14v20H46a10 10 0 0 1 0-20z" fill="currentColor" opacity="0.85" />
      </g>
      <path {...S} strokeWidth={1.6} opacity={0.7} d="M86 16l3 3M92 28h5M30 66l-3 3" />
    </>
  ),
  piscinazo: () => (
    <>
      <path {...S} d="M20 58c6-4 10-4 16 0s10 4 16 0 10-4 16 0 10 4 16 0 10-4 16 0M20 68c6-4 10-4 16 0s10 4 16 0 10-4 16 0 10 4 16 0 10-4 16 0" />
      <path {...S} d="M76 50V16M92 50V16M76 24h16M76 34h16M76 44h16" />
      <circle cx="42" cy="34" r="5" fill="currentColor" />
      <path {...S} d="M46 38l14 8M50 40l-6 10" />
    </>
  ),
  el_var: () => (
    <>
      <rect {...S} x="28" y="16" width="64" height="40" rx="4" />
      <path {...S} d="M52 56l-4 12h24l-4-12" />
      <path {...S} stroke={RED} d="M48 28h24v16H48z" />
      <text x="60" y="40" textAnchor="middle" fontSize="8" fontWeight="800" fill={RED}>VAR</text>
    </>
  ),
  alcoyano: () => (
    <>
      <path {...S} d="M60 66C40 54 28 44 28 32a12 12 0 0 1 22-7l10 9 10-9a12 12 0 0 1 22 7c0 12-12 22-32 34z" />
      <path {...S} stroke={GOLD} d="M60 50V28M52 36l8-8 8 8" />
    </>
  ),
  calderilla: coins(1),
  propina: coins(2),
  plus: coins(3),
  paga_extra: () => (
    <>
      <rect {...S} x="30" y="24" width="60" height="40" rx="3" />
      <path {...S} d="M30 28l30 20 30-20" />
      <text x="60" y="20" textAnchor="middle" fontSize="8" fontWeight="800" fill={GOLD}>JUNIO</text>
    </>
  ),
  soborno: () => (
    <>
      <rect {...S} x="24" y="30" width="56" height="36" rx="3" transform="rotate(-6 52 48)" />
      <path {...S} d="M26 34l26 16 26-18" transform="rotate(-6 52 48)" />
      <path {...S} d="M70 22c8-2 18 2 22 10M88 26l4 6-7 1" />
      <path {...S} strokeWidth={1.8} opacity={0.7} d="M40 74h40" />
    </>
  ),
  horas_extra: () => (
    <>
      <circle {...S} cx="60" cy="42" r="24" />
      <path {...S} d="M60 26v16l10 8" />
      <path {...S} strokeWidth={1.6} d="M60 18v3M84 42h-3M60 66v-3M36 42h3" />
      <path d="M60 42L60 18A24 24 0 0 1 84 42z" fill="currentColor" opacity="0.14" />
    </>
  ),
  loteria: () => (
    <>
      <rect {...S} x="24" y="22" width="72" height="40" rx="3" />
      <path {...S} strokeDasharray="2 4" d="M40 22v40" />
      <text x="68" y="48" textAnchor="middle" fontSize="15" fontWeight="800" fill={GOLD} letterSpacing="1">07 26 13</text>
      <path {...S} strokeWidth={1.6} d="M30 32h4M30 42h4M30 52h4" />
    </>
  ),
  porteria_cero: () => (
    <>
      <path {...S} d="M30 66V26h60v40" />
      <path {...S} strokeWidth={1} opacity={0.45} d="M30 34h60M30 42h60M30 50h60M30 58h60M42 26v40M54 26v40M66 26v40M78 26v40" />
      <text x="60" y="56" textAnchor="middle" fontSize="26" fontWeight="800" fill={GOLD}>0</text>
    </>
  ),
  pase_de_la_muerte: () => (
    <>
      <circle cx="32" cy="58" r="5" fill="currentColor" />
      <path {...S} strokeDasharray="3 5" d="M38 54C54 30 74 26 86 34" />
      <path {...S} stroke={GOLD} d="M80 28l8 6-9 4" />
      <path {...S} d="M92 46v20M86 52l6-6 6 6" />
    </>
  ),
  doblete: () => (
    <>
      <path {...S} d="M28 64V30h64v34" />
      <circle cx="50" cy="50" r="6" fill="currentColor" />
      <circle cx="70" cy="44" r="6" fill={GOLD} />
      <text x="60" y="24" textAnchor="middle" fontSize="9" fontWeight="800" fill={GOLD}>×2</text>
    </>
  ),
  gol_de_oro: () => (
    <>
      <circle cx="60" cy="42" r="18" fill={GOLD} />
      <path d="M60 30l7 5-3 8h-8l-3-8z" fill="#17191c" opacity="0.75" />
      <path {...S} strokeWidth={1.6} opacity={0.7} d="M60 16v-6M84 24l5-4M36 24l-5-4M88 42h6M32 42h-6" />
    </>
  ),
  aficion: () => (
    <>
      {[30, 44, 58, 72, 86].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i % 2 ? 50 : 54})`}>
          <circle cx="0" cy="0" r="5" {...S} />
          <path {...S} d="M-6 18v-8l-4-12M6 18v-8l4-12" />
        </g>
      ))}
      <path {...S} stroke={GOLD} strokeWidth={1.6} d="M40 22l4-6M60 18v-7M80 22l-4-6" />
    </>
  ),
  prorroga: () => (
    <>
      <circle {...S} cx="60" cy="44" r="22" />
      <path {...S} d="M60 30v14h10" />
      <path d="M60 44V22a22 22 0 0 1 19 33z" fill={GOLD} opacity="0.3" />
      <text x="60" y="18" textAnchor="middle" fontSize="8" fontWeight="800" fill={GOLD}>+30&apos;</text>
    </>
  ),
  fuera_de_juego: () => (
    <>
      <path {...S} stroke={GOLD} d="M64 10v68" strokeDasharray="4 3" />
      <circle cx="56" cy="30" r="5" {...S} />
      <path {...S} d="M56 36v16l-6 14M56 52l8 12" />
      <path {...S} stroke={RED} d="M30 26v30M30 26h16l-4 6 4 6H30" />
    </>
  ),
  pelotazo: () => (
    <>
      <circle cx="74" cy="26" r="9" {...S} />
      <path {...S} strokeWidth={1.4} d="M70 22l4 3 4-3M74 25v6" />
      <path {...S} strokeWidth={1.6} opacity={0.6} d="M64 32l-8 6M60 26l-10 2" />
      <circle cx="46" cy="52" r="7" {...S} />
      <path {...S} d="M36 76c2-10 6-14 10-14s8 4 10 14" />
      <path {...S} stroke={RED} d="M50 40l3-5M42 40l-2-5M56 44l5-2" />
    </>
  ),
  mercado_invierno: () => (
    <>
      <rect {...S} x="26" y="26" width="30" height="40" rx="3" transform="rotate(-8 41 46)" />
      <rect {...S} x="58" y="22" width="30" height="40" rx="3" transform="rotate(7 73 42)" />
      <path {...S} strokeWidth={1.8} d="M34 38h14M34 46h10M66 34h14M66 42h10" />
      <path {...S} stroke={GOLD} d="M44 14l2 4 4 1-4 2-2 4-2-4-4-2 4-1zM86 66l1.5 3 3 1-3 1.5-1.5 3-1.5-3-3-1.5 3-1z" />
    </>
  ),
  recurso: () => (
    <>
      <path {...S} d="M40 30l18-12 8 12-18 12zM50 36l-18 26" />
      <path {...S} d="M70 66h28M74 66v-6h20v6" />
      <path {...S} stroke={GOLD} d="M30 22l-4-4M36 16l-1-5" />
    </>
  ),
  ojeador: () => (
    <>
      <circle {...S} cx="46" cy="42" r="10" />
      <circle {...S} cx="74" cy="42" r="10" />
      <path {...S} d="M56 42h8M36 40l-6-10M84 40l6-10" />
      <circle cx="46" cy="42" r="3.5" fill={GOLD} />
      <circle cx="74" cy="42" r="3.5" fill={GOLD} />
    </>
  ),
  filtracion: () => (
    <>
      <path {...S} d="M28 30c0-6 6-10 14-10h20c8 0 14 4 14 10v8c0 6-6 10-14 10H52l-10 9v-9c-8 0-14-4-14-10z" />
      <text x="52" y="39" textAnchor="middle" fontSize="12" fontWeight="800" fill={GOLD}>C</text>
      <path {...S} strokeWidth={1.6} opacity={0.7} d="M84 46l8 4M86 56l9 1M84 64l7 6" />
    </>
  ),
};

/** The art window: a little pitch with the card's motif. */
export function CardArt({ id, attack }: { id: string; attack?: boolean }) {
  const Motif = MOTIFS[id];
  return (
    <svg viewBox="0 0 120 84" className="absolute inset-0 size-full text-[#f3f1e7]" aria-hidden>
      <defs>
        <linearGradient id="shine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.35" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* mown stripes + chalk markings */}
      {Array.from({ length: 6 }, (_, i) => <rect key={i} x={i * 20} y="0" width="10" height="84" fill="#fff" opacity="0.035" />)}
      <g fill="none" stroke="#f3f1e7" strokeOpacity="0.13" strokeWidth="1">
        <path d="M0 42h120" />
        <circle cx="60" cy="42" r="16" />
        <path d="M-1 22h18v40H-1M121 22h-18v40h18" />
      </g>
      {attack && <rect width="120" height="84" fill="#e8483f" opacity="0.14" />}
      {Motif ? <Motif /> : null}
    </svg>
  );
}
