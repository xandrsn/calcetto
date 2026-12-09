/**
 * Power-up card catalog — ported 1:1 from the Flutter app's kCardCatalog
 * (names, rarities, weights, pack limits, flat points). `target` is new: it
 * tells the UI which picker to show.
 */

export type CardRarity = "common" | "uncommon" | "rare" | "epic" | "legendary";
export type CardCategory = "attack" | "defense" | "boost" | "utility";
/** none · own = one of your players · rival = a rival manager · rivalPlayer = a rival's player */
export type CardTarget = "none" | "own" | "rival" | "rivalPlayer";

export type CardDef = {
  id: string;
  name: string;
  description: string;
  short: string;
  rarity: CardRarity;
  category: CardCategory;
  target: CardTarget;
  weight: number;
  maxPerPack: number;
  group?: string;
  flatPoints?: number;
};

const EXTRA = "extra_player";

const list: CardDef[] = [
  { id: "red_card", name: "Tarjeta roja", description: "Un jugador rival vale 0 puntos esta jornada.", short: "0 pts", rarity: "rare", category: "attack", target: "rivalPlayer", weight: 7, maxPerPack: 1 },
  { id: "yellow_card", name: "Tarjeta amarilla", description: "Un jugador rival puntúa al 50%.", short: "50%", rarity: "uncommon", category: "attack", target: "rivalPlayer", weight: 14, maxPerPack: 2 },
  { id: "hacienda", name: "Hacienda", description: "Un rival pierde el 20% de sus puntos de la jornada.", short: "−20%", rarity: "rare", category: "attack", target: "rival", weight: 8, maxPerPack: 1 },
  { id: "fiestero", name: "Fiestero", description: "Sumas el 50% de los puntos de un jugador rival, sin quitárselos.", short: "+50%", rarity: "uncommon", category: "boost", target: "rivalPlayer", weight: 12, maxPerPack: 2 },
  { id: "robo", name: "Robo", description: "Le robas a un rival los puntos reales de uno de sus jugadores.", short: "Robo", rarity: "rare", category: "attack", target: "rivalPlayer", weight: 7, maxPerPack: 1, group: EXTRA },
  { id: "escudo", name: "Escudo", description: "Protege a uno de tus jugadores de cualquier ataque.", short: "Inmune", rarity: "uncommon", category: "defense", target: "own", weight: 14, maxPerPack: 2 },
  { id: "sub_extra", name: "Fichaje extra", description: "Ganas un fichaje extra para la próxima jornada.", short: "+1 fichaje", rarity: "common", category: "utility", target: "none", weight: 18, maxPerPack: 5 },
  { id: "pitch_invader", name: "Espontáneo", description: "Un jugador libre al azar que haya jugado suma sus puntos a tu total.", short: "+1 jugador", rarity: "rare", category: "attack", target: "none", weight: 7, maxPerPack: 1, group: EXTRA },
  { id: "hat_trick_hero", name: "Hat-trick hero", description: "Uno de tus jugadores ×3 si marca.", short: "×3 si marca", rarity: "uncommon", category: "boost", target: "own", weight: 12, maxPerPack: 2 },
  { id: "estreno", name: "Estreno", description: "+8 si uno de tus jugadores marca su primer gol de la temporada.", short: "+8", rarity: "rare", category: "boost", target: "own", weight: 8, maxPerPack: 1 },
  { id: "catenaccio", name: "Catenaccio", description: "Tus defensas y porteros ×2.", short: "DEF ×2", rarity: "rare", category: "defense", target: "none", weight: 8, maxPerPack: 1 },
  { id: "tiki_taka", name: "Tiki-taka", description: "Tus centrocampistas ×2.", short: "MED ×2", rarity: "rare", category: "boost", target: "none", weight: 8, maxPerPack: 1 },
  { id: "golden_glove", name: "Guante de oro", description: "Tus porteros ×3.", short: "POR ×3", rarity: "rare", category: "defense", target: "none", weight: 7, maxPerPack: 1 },
  { id: "el_chiringuito", name: "El Chiringuito", description: "El líder de la jornada le cede el 25% al colista, y así por parejas.", short: "Reparto", rarity: "epic", category: "attack", target: "none", weight: 4, maxPerPack: 1 },
  { id: "retirada", name: "Retirada", description: "Un jugador rival se retira para siempre: 0 puntos el resto de la temporada.", short: "Retiro", rarity: "legendary", category: "attack", target: "rivalPlayer", weight: 2, maxPerPack: 1 },
  { id: "tridente", name: "Tridente", description: "Tus delanteros ×2.", short: "DEL ×2", rarity: "rare", category: "boost", target: "none", weight: 8, maxPerPack: 1 },
  { id: "francotirador", name: "Francotirador", description: "Uno de tus jugadores ×2.", short: "×2", rarity: "uncommon", category: "boost", target: "own", weight: 14, maxPerPack: 2 },
  { id: "motivacion", name: "Motivación", description: "Todo tu equipo +30%.", short: "+30%", rarity: "epic", category: "boost", target: "none", weight: 4, maxPerPack: 1 },
  { id: "muralla", name: "Muralla", description: "Tus defensas y porteros +50%.", short: "DEF +50%", rarity: "rare", category: "defense", target: "none", weight: 8, maxPerPack: 1 },
  { id: "prima", name: "Prima", description: "Uno de tus jugadores +50%.", short: "+50%", rarity: "uncommon", category: "boost", target: "own", weight: 14, maxPerPack: 2 },
  { id: "vitamina", name: "Vitamina", description: "Todo tu equipo +15%.", short: "+15%", rarity: "uncommon", category: "boost", target: "none", weight: 10, maxPerPack: 1 },
  { id: "piscinazo", name: "Piscinazo", description: "Se tira en el área: un jugador rival rinde al 50%.", short: "50%", rarity: "uncommon", category: "attack", target: "rivalPlayer", weight: 14, maxPerPack: 2 },
  { id: "mordisco", name: "Mordisco", description: "Roja directa y a casa: un jugador rival vale 0.", short: "0 pts", rarity: "rare", category: "attack", target: "rivalPlayer", weight: 7, maxPerPack: 1 },
  { id: "el_var", name: "El VAR te odia", description: "Gol anulado por un sobaco: un jugador rival −25%.", short: "−25%", rarity: "uncommon", category: "attack", target: "rivalPlayer", weight: 12, maxPerPack: 2 },
  { id: "la_grada_pita", name: "La grada pita", description: "Pitada monumental: un rival pierde el 15% de la jornada.", short: "−15%", rarity: "uncommon", category: "attack", target: "rival", weight: 12, maxPerPack: 2 },
  { id: "cerrojazo", name: "Cerrojazo", description: "Autobús aparcado: tus defensas y porteros ×2, y uno queda blindado.", short: "DEF ×2 + escudo", rarity: "rare", category: "defense", target: "own", weight: 6, maxPerPack: 1 },
  { id: "primo_zumosol", name: "El primo de Zumosol", description: "Llega el primo cachas: tus defensas y porteros +75%.", short: "DEF +75%", rarity: "rare", category: "defense", target: "none", weight: 8, maxPerPack: 1 },
  { id: "mano_de_dios", name: "Mano de Dios", description: "Gol con la mano que nadie ve: uno de tus jugadores ×3.", short: "×3", rarity: "legendary", category: "boost", target: "own", weight: 2, maxPerPack: 1 },
  { id: "chilena", name: "Chilena", description: "Acrobacia de portada: tus delanteros +50%.", short: "DEL +50%", rarity: "rare", category: "boost", target: "none", weight: 8, maxPerPack: 1 },
  { id: "siuuu", name: "Siuuu", description: "Salto, giro y celebración: uno de tus jugadores ×4 si marca.", short: "×4 si marca", rarity: "epic", category: "boost", target: "own", weight: 4, maxPerPack: 1 },
  { id: "alcoyano", name: "Alcoyano", description: "Más moral que el Alcoyano: uno de tus jugadores +30%.", short: "+30%", rarity: "common", category: "boost", target: "own", weight: 20, maxPerPack: 2 },
  { id: "jeque", name: "Jeque petrolero", description: "Dinero del Golfo: ganas un fichaje extra.", short: "+1 fichaje", rarity: "uncommon", category: "utility", target: "none", weight: 12, maxPerPack: 2 },
  { id: "calderilla", name: "Calderilla", description: "Monedas del sofá: +1 punto.", short: "+1", rarity: "common", category: "boost", target: "none", weight: 24, maxPerPack: 2, flatPoints: 1 },
  { id: "propina", name: "Propina", description: "Una propina caída del cielo: +2 puntos.", short: "+2", rarity: "common", category: "boost", target: "none", weight: 22, maxPerPack: 2, flatPoints: 2 },
  { id: "plus", name: "Plus", description: "Plus de productividad: +3 puntos.", short: "+3", rarity: "common", category: "boost", target: "none", weight: 20, maxPerPack: 2, flatPoints: 3 },
  { id: "paga_extra", name: "Paga extra", description: "La paga extra de junio: +4 puntos.", short: "+4", rarity: "common", category: "boost", target: "none", weight: 18, maxPerPack: 2, flatPoints: 4 },
  { id: "soborno", name: "Soborno", description: "Un sobre bajo la mesa: +5 puntos. No preguntes.", short: "+5", rarity: "uncommon", category: "boost", target: "none", weight: 14, maxPerPack: 2, flatPoints: 5 },
  { id: "horas_extra", name: "Horas extra", description: "Te quedas currando hasta tarde: +6 puntos.", short: "+6", rarity: "uncommon", category: "boost", target: "none", weight: 12, maxPerPack: 2, flatPoints: 6 },
  { id: "loteria", name: "Lotería del Niño", description: "Te toca un pellizco: +10 puntos.", short: "+10", rarity: "rare", category: "boost", target: "none", weight: 8, maxPerPack: 1, flatPoints: 10 },
  { id: "multa", name: "Multa de tráfico", description: "Le pilla el radar: −2 puntos a un rival.", short: "−2", rarity: "common", category: "attack", target: "rival", weight: 20, maxPerPack: 2, flatPoints: 2 },
  { id: "iva", name: "IVA", description: "Hacienda somos todos: −3 puntos a un rival.", short: "−3", rarity: "common", category: "attack", target: "rival", weight: 18, maxPerPack: 2, flatPoints: 3 },
  { id: "recorte", name: "Recorte", description: "Recorte presupuestario: −4 puntos a un rival.", short: "−4", rarity: "uncommon", category: "attack", target: "rival", weight: 12, maxPerPack: 2, flatPoints: 4 },
  { id: "embargo", name: "Embargo", description: "Le embargan hasta las botas: −6 puntos a un rival.", short: "−6", rarity: "uncommon", category: "attack", target: "rival", weight: 10, maxPerPack: 2, flatPoints: 6 },
  // Temporada 25/26, segunda tanda: se resuelven con la ficha real del partido.
  { id: "porteria_cero", name: "Portería a cero", description: "Uno de tus jugadores ×2 si su equipo no encaja ningún gol (jugando 60 minutos o más).", short: "×2 sin encajar", rarity: "rare", category: "defense", target: "own", weight: 8, maxPerPack: 1 },
  { id: "pase_de_la_muerte", name: "Pase de la muerte", description: "Uno de tus jugadores ×3 si da al menos una asistencia.", short: "×3 si asiste", rarity: "uncommon", category: "boost", target: "own", weight: 12, maxPerPack: 2 },
  { id: "doblete", name: "Doblete", description: "Uno de tus jugadores ×5 si marca dos goles o más.", short: "×5 si marca 2", rarity: "epic", category: "boost", target: "own", weight: 4, maxPerPack: 1 },
  { id: "gol_de_oro", name: "Gol de oro", description: "+6 puntos si uno de tus jugadores marca.", short: "+6 si marca", rarity: "uncommon", category: "boost", target: "own", weight: 12, maxPerPack: 2 },
  { id: "aficion", name: "Afición en pie", description: "El estadio empuja: todo tu equipo +20%.", short: "+20%", rarity: "rare", category: "boost", target: "none", weight: 7, maxPerPack: 1 },
  { id: "prorroga", name: "Prórroga", description: "Treinta minutos más de partido: +7 puntos.", short: "+7", rarity: "rare", category: "boost", target: "none", weight: 7, maxPerPack: 1, flatPoints: 7 },
  { id: "fuera_de_juego", name: "Fuera de juego", description: "Por un tacón: un jugador rival rinde al 60%.", short: "−40%", rarity: "uncommon", category: "attack", target: "rivalPlayer", weight: 12, maxPerPack: 2 },
  // Utilidad: no dan puntos; fichajes, información y protección.
  { id: "mercado_invierno", name: "Mercado de invierno", description: "Se abre el mercado: ganas dos fichajes extra.", short: "+2 fichajes", rarity: "rare", category: "utility", target: "none", weight: 6, maxPerPack: 1 },
  { id: "recurso", name: "Recurso al TAD", description: "Recurres en los despachos: el primer ataque que recibas esta jornada queda anulado.", short: "Anula 1", rarity: "rare", category: "utility", target: "none", weight: 7, maxPerPack: 1 },
  { id: "ojeador", name: "Ojeador", description: "Mandas a alguien a la grada: ves qué cartas ha jugado un rival esta jornada.", short: "Ver cartas", rarity: "uncommon", category: "utility", target: "rival", weight: 10, maxPerPack: 1 },
  { id: "filtracion", name: "Filtración", description: "Alguien se va de la lengua: ves quién es el capitán de un rival esta jornada.", short: "Ver capitán", rarity: "uncommon", category: "utility", target: "rival", weight: 10, maxPerPack: 1 },
  { id: "pelotazo", name: "Pelotazo", description: "Balón a la grada y a la cabeza: −5 puntos a un rival.", short: "−5", rarity: "uncommon", category: "attack", target: "rival", weight: 10, maxPerPack: 2, flatPoints: 5 },
];

export const CARDS: Record<string, CardDef> = Object.fromEntries(list.map((c) => [c.id, c]));
export const CARD_LIST = list;

/** Cards that hit a rival: subject to the 3-attacks-per-victim limit and captain immunity. */
export const ATTACK_TYPES = new Set([
  "red_card", "yellow_card", "hacienda", "fiestero", "robo", "mordisco", "piscinazo",
  "el_var", "la_grada_pita", "multa", "iva", "recorte", "embargo", "retirada", "fuera_de_juego", "pelotazo",
]);

export const MAX_ATTACKS_PER_VICTIM = 3;
export const PACK_SIZE = 5;

/** Weighted pack draw honoring maxPerPack and exclusive groups (mirrors generatePackTypes). */
export function drawPack(rng: () => number = Math.random, count = PACK_SIZE): string[] {
  const total = list.reduce((s, d) => s + d.weight, 0);
  const pick = () => {
    let r = Math.floor(rng() * total);
    for (const d of list) {
      if (r < d.weight) return d;
      r -= d.weight;
    }
    return list[list.length - 1];
  };
  const pack: string[] = [];
  const counts = new Map<string, number>();
  const groups = new Set<string>();
  for (let guard = 0; pack.length < count && guard < 2000; guard++) {
    const d = pick();
    if ((counts.get(d.id) ?? 0) >= d.maxPerPack) continue;
    if (d.group && groups.has(d.group)) continue;
    pack.push(d.id);
    counts.set(d.id, (counts.get(d.id) ?? 0) + 1);
    if (d.group) groups.add(d.group);
  }
  return pack;
}
