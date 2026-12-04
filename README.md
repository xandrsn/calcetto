# Calcetto

Fantasy de LaLiga para la peña: plantilla de 16, capitán ×3, quiniela, apuestas y cartas de poder.
Web (Next.js) con login por email y avisos por correo.

- `npm run dev`: local, con PGlite embebido en `.data/` (sin configurar nada)
- `npm run seed -- --demo`: carga equipos, jugadores, fotos, calendario y 5 mánagers de prueba
- `npm test`: motor de puntuación y ciclo completo de jornada

Producción: Vercel + Postgres (`DATABASE_URL`), Resend (`RESEND_API_KEY`, `EMAIL_FROM`), `CRON_SECRET`, `APP_URL`, `ADMIN_EMAILS`, `INVITE_CODE` opcional.
Reglas: `legacy/flutter/SCORING.md`. La app Flutter original vive en `legacy/flutter/`.
