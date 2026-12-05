"use client";

const MESSAGES: Record<string, string> = {
  league_name: "El nombre de la liga debe tener entre 2 y 40 caracteres.",
  league_code: "El código tiene 6 caracteres.",
  league_not_found: "No hay ninguna liga con ese código. Revísalo con quien te lo pasó.",
  already_in_league: "Ya estás en una liga.",
  needs_league: "Primero crea una liga o únete a una.",
  not_member: "Esa persona no está en tu liga.",
  last_admin: "No puedes quitarte el admin a ti mismo.",
  cant_remove_self: "No puedes sacarte a ti mismo de la liga.",
  invalid_email: "Ese email no parece válido.",
  invite_required: "Necesitas el código de invitación de la liga.",
  too_many_requests: "Demasiados intentos. Prueba en un rato.",
  email_failed: "No hemos podido enviar el email. Inténtalo otra vez.",
  code_expired: "El código ha caducado. Pide uno nuevo.",
  wrong_code: "Código incorrecto.",
  too_many_attempts: "Demasiados intentos con este código. Pide uno nuevo.",
  code_used: "Ese código ya se ha usado.",
  team_locked: "El equipo está bloqueado hasta la próxima jornada.",
  player_locked: "Ese jugador ya ha jugado esta jornada y no se puede mover.",
  use_transfers: "Ya has jugado una jornada: cambia jugadores con fichajes.",
  player_unavailable: "Ese jugador no está disponible.",
  squad_size: "La plantilla debe tener 16 jugadores.",
  squad_incomplete: "Completa la plantilla primero.",
  captain_must_start: "El capitán tiene que ser titular.",
  no_signing_cards: "No te quedan fichajes. Consíguelos con cartas.",
  same_position_only: "Solo puedes cambiar por un jugador de la misma posición.",
  pick_locked: "Este partido ya está cerrado.",
  not_open: "Esta jornada aún no está abierta.",
  cards_closed: "La fase de cartas está cerrada.",
  pick_rival: "Elige un rival.",
  target_not_yours: "Elige uno de tus jugadores.",
  target_not_in_rival_squad: "Ese jugador no está en su plantilla.",
  bad_username: "Usa entre 2 y 20 letras, números, puntos o guiones.",
  username_taken: "Ese nombre ya está cogido.",
  season_picks_locked: "Las apuestas de temporada se cierran tras tu primera jornada.",
  unauthorized: "Tu sesión ha caducado.",
  server_error: "Algo ha fallado. Inténtalo otra vez.",
};

export class ApiError extends Error {
  constructor(public code: string, public status: number) {
    super(MESSAGES[code] ?? (code.startsWith("shape_") || code.startsWith("formation_") ? "La alineación no cuadra con la formación." : "Algo ha fallado."));
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/auth")) window.location.href = "/entrar";
    throw new ApiError((data as { error?: string }).error ?? "server_error", res.status);
  }
  return data as T;
}
