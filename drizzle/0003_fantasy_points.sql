ALTER TABLE "bets" ADD COLUMN "official" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bets" ADD COLUMN "league_id" text;--> statement-breakpoint
ALTER TABLE "bets" ADD COLUMN "created_by" text;--> statement-breakpoint
ALTER TABLE "bets" ADD COLUMN "created_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "saves" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "shots" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "own_goals" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "pens_saved" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "pens_missed" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "points" real;--> statement-breakpoint
ALTER TABLE "player_stats" ADD COLUMN "points_override" real;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "points_sum" real DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "fixtures" SET "stats_ingested_at" = NULL WHERE "status" = 'finished';
