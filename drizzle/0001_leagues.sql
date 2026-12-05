CREATE TABLE "league_retired" (
	"league_id" text NOT NULL,
	"player_id" text NOT NULL,
	"by_user" text,
	"matchday" integer NOT NULL,
	CONSTRAINT "league_retired_league_id_player_id_pk" PRIMARY KEY("league_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "leagues" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"code" text NOT NULL,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activity" ADD COLUMN "league_id" text;--> statement-breakpoint
ALTER TABLE "chat_messages" ADD COLUMN "league_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "league_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "league_admin" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "leagues_code_idx" ON "leagues" USING btree ("code");--> statement-breakpoint
-- Existing managers (before leagues existed) all played one shared league: keep it.
INSERT INTO "leagues" ("id", "name", "code", "created_by")
SELECT 'lg_original', 'La peña', 'PENA26', (SELECT "id" FROM "users" WHERE "is_admin" ORDER BY "created_at" LIMIT 1)
WHERE EXISTS (SELECT 1 FROM "users" WHERE "username" IS NOT NULL);--> statement-breakpoint
UPDATE "users" SET "league_id" = 'lg_original', "league_admin" = "is_admin"
WHERE "username" IS NOT NULL AND EXISTS (SELECT 1 FROM "leagues" WHERE "id" = 'lg_original');--> statement-breakpoint
UPDATE "chat_messages" SET "league_id" = 'lg_original' WHERE EXISTS (SELECT 1 FROM "leagues" WHERE "id" = 'lg_original');--> statement-breakpoint
UPDATE "activity" SET "league_id" = 'lg_original' WHERE "user_id" IS NOT NULL AND EXISTS (SELECT 1 FROM "leagues" WHERE "id" = 'lg_original');--> statement-breakpoint
INSERT INTO "league_retired" ("league_id", "player_id", "by_user", "matchday")
SELECT 'lg_original', "id", "retired_by", coalesce("retired_matchday", 0) FROM "players"
WHERE "retired" AND EXISTS (SELECT 1 FROM "leagues" WHERE "id" = 'lg_original');
