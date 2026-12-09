/**
 * How much each attack hurts, 1–100, and how much a coach can take per matchday.
 * BACKEND ONLY: never import this from src/app or src/components (a test enforces it),
 * so the numbers never reach the browser.
 *
 * Calibrated by simulation: 1 damage ≈ 0.2 points of swing between victim and attacker;
 * a median day is ~52 points; with packs played freely a coach takes 20 (median),
 * 85 (p90), 105 (p95). A cap of 100 rarely gets in the way of normal play, stops a
 * pile-on at ~20 points (~40% of a median day) and still lets Retirada (100) and Robo (95) be played.
 * Every attack aimed at a coach counts, blocked or not.
 */
const DAMAGE: Record<string, number> = {
  retirada: 100,
  robo: 95,
  hacienda: 50,
  red_card: 45,
  mordisco: 45,
  la_grada_pita: 40,
  embargo: 30,
  fiestero: 25,
  pelotazo: 25,
  yellow_card: 20,
  piscinazo: 20,
  recorte: 20,
  fuera_de_juego: 17,
  iva: 15,
  el_var: 10,
  multa: 10,
};

export const DAMAGE_CAP = 100;
export const damageOf = (type: string) => DAMAGE[type] ?? 0;
