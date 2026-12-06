-- Fresh start before launch: every account, league and game played goes.
-- Football data (teams, players, fixtures, box scores, matchdays) stays.
-- Skipped on a local test database (it has the dev league "lg_dev").
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "leagues" WHERE "id" = 'lg_dev') THEN
    DELETE FROM "sessions";
    DELETE FROM "login_codes";
    DELETE FROM "squad_players";
    DELETE FROM "captains";
    DELETE FROM "lineup_snapshots";
    DELETE FROM "transfers";
    DELETE FROM "quiniela_picks";
    DELETE FROM "bet_picks";
    DELETE FROM "bets" WHERE "league_id" IS NOT NULL;
    DELETE FROM "cards";
    DELETE FROM "matchday_scores";
    DELETE FROM "activity";
    DELETE FROM "chat_messages";
    DELETE FROM "league_retired";
    DELETE FROM "email_log";
    DELETE FROM "users";
    DELETE FROM "leagues";
    UPDATE "players" SET "retired" = false, "retired_by" = NULL, "retired_matchday" = NULL WHERE "retired" = true;
  END IF;
END $$;
