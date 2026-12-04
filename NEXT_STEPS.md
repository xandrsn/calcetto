# Calcetto web: estado y siguientes pasos (pausado 2026-12-04)

## Hecho
- Next 16.5 + Tailwind 4 + Drizzle. Postgres en prod (DATABASE_URL); PGlite local en `.data/` (se migra solo).
- `src/lib/db/schema.ts` y la migración `drizzle/0000_init.sql`.
- `src/lib/game/`: cartas (catálogo 1:1), reglas, motor de puntuación (port de daily_resolution.py), calendario (bloque principal, partidos adelantados/aplazados/divididos, bloqueo por partido y por jugador) y apuestas autoresolubles. 15 tests OK (`npm test`).
- `src/lib/server/`:
  - espn: calendario, plantillas y estadísticas.
  - photos: Wikidata/Commons.
  - rounds: jornadas oficiales vía TheSportsDB.
  - sync, tick: cron que reparte cartas, bloquea, resuelve, aplica partidos tardíos y envía avisos.
  - email: Resend, o `.data/outbox` en local.
  - notify y auth: código de 6 dígitos + enlace mágico, sesiones e INVITE_CODE opcional.
- `scripts/seed.ts` (`--demo` crea 5 rivales) y `scripts/tick.ts`.

## Verificado
- El reseed con jornadas oficiales terminó bien: 38 jornadas de 10 partidos cada una, y la J15 es la de esta semana (4–7 de diciembre). Ya se puede borrar `_q.ts`.

## Siguientes pasos
1. Rutas API (`src/app/api/...`):
   - auth: start, verify, link, logout
   - me, state (lo que muestra el panel), players
   - squad: draft, swap, formation, captain, transfer (con bloqueo por jugador)
   - quiniela, bets, cards/play (repartir el sobre bajo demanda)
   - chat (avisos por @mención), standings, users/[id]
   - admin: fixtures pin/edit, ratings, custom bets, force tick
   - cron (CRON_SECRET)
2. UI de cristal en oscuro, en español:
   - Fuentes: Barlow Condensed + Instrument Sans.
   - Colores: fondo #0b0f0c, acento #e4f77a, capitán #f3c969.
   - Animaciones con `motion`.
   - Barra inferior de pestañas en móvil; barra lateral y panel de chat en escritorio.
   - Pantallas: Login, Bienvenida (nombre de usuario), Inicio, Plantilla (campo + fotos), Jornada (quiniela/apuestas), Cartas, Clasificación, Rival, Ajustes (avisos), Admin.
   - Avatar con iniciales y colores del club cuando no hay foto (~60 % de los jugadores).
3. `vercel.json` con un cron diario y `.github/workflows/tick.yml` que llame a /api/cron cada 15 min (el plan Hobby solo permite cron diario).
4. Repo: rama `web-redesign` en `calcetto`; mover Flutter a `legacy/flutter/` y la app Next a la raíz.
5. Necesito del usuario:
   - Login en Vercel y crear Neon Postgres (DATABASE_URL).
   - Cuenta en Resend y dominio verificado (RESEND_API_KEY, EMAIL_FROM).
   - ADMIN_EMAILS, INVITE_CODE, APP_URL, CRON_SECRET.
