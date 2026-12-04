CREATE TABLE "activity" (
	"id" serial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"kind" text NOT NULL,
	"user_id" text,
	"message" text NOT NULL,
	"meta" jsonb
);
--> statement-breakpoint
CREATE TABLE "bet_picks" (
	"user_id" text NOT NULL,
	"bet_id" integer NOT NULL,
	"option" text NOT NULL,
	CONSTRAINT "bet_picks_user_id_bet_id_pk" PRIMARY KEY("user_id","bet_id")
);
--> statement-breakpoint
CREATE TABLE "bets" (
	"id" serial PRIMARY KEY NOT NULL,
	"fixture_id" text NOT NULL,
	"kind" text DEFAULT 'custom' NOT NULL,
	"question" text NOT NULL,
	"options" jsonb NOT NULL,
	"answer" text,
	"void" boolean DEFAULT false NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "captains" (
	"user_id" text NOT NULL,
	"matchday" integer NOT NULL,
	"player_id" text NOT NULL,
	CONSTRAINT "captains_user_id_matchday_pk" PRIMARY KEY("user_id","matchday")
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"matchday" integer NOT NULL,
	"type" text NOT NULL,
	"status" text DEFAULT 'hand' NOT NULL,
	"played_at" timestamp with time zone,
	"target_user_id" text,
	"target_player_id" text,
	"outcome" text
);
--> statement-breakpoint
CREATE TABLE "chat_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "email_log" (
	"key" text PRIMARY KEY NOT NULL,
	"user_id" text,
	"kind" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fixtures" (
	"id" text PRIMARY KEY NOT NULL,
	"matchday" integer NOT NULL,
	"home_id" text NOT NULL,
	"away_id" text NOT NULL,
	"kickoff" timestamp with time zone,
	"original_kickoff" timestamp with time zone,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"home_score" integer,
	"away_score" integer,
	"stats_ingested_at" timestamp with time zone,
	"applied_at" timestamp with time zone,
	"pinned" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kv" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lineup_snapshots" (
	"user_id" text NOT NULL,
	"matchday" integer NOT NULL,
	"starters" jsonb NOT NULL,
	"bench" jsonb NOT NULL,
	"captain" text,
	"formation" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lineup_snapshots_user_id_matchday_pk" PRIMARY KEY("user_id","matchday")
);
--> statement-breakpoint
CREATE TABLE "login_codes" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"link_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matchday_scores" (
	"user_id" text NOT NULL,
	"matchday" integer NOT NULL,
	"squad" real DEFAULT 0 NOT NULL,
	"bets" real DEFAULT 0 NOT NULL,
	"quiniela" real DEFAULT 0 NOT NULL,
	"cards" real DEFAULT 0 NOT NULL,
	"ffp" real DEFAULT 0 NOT NULL,
	"total" real DEFAULT 0 NOT NULL,
	"detail" jsonb DEFAULT '{"players":{},"notes":[]}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "matchday_scores_user_id_matchday_pk" PRIMARY KEY("user_id","matchday")
);
--> statement-breakpoint
CREATE TABLE "matchdays" (
	"number" integer PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone,
	"window_end" timestamp with time zone,
	"cards_open_at" timestamp with time zone,
	"lock_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"packs_dealt_at" timestamp with time zone,
	"resolved_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"manual_window" boolean DEFAULT false NOT NULL,
	"notified" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_stats" (
	"fixture_id" text NOT NULL,
	"player_id" text NOT NULL,
	"matchday" integer NOT NULL,
	"minutes" integer DEFAULT 0 NOT NULL,
	"goals" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"yellow" integer DEFAULT 0 NOT NULL,
	"red" integer DEFAULT 0 NOT NULL,
	"conceded" integer DEFAULT 0 NOT NULL,
	"rating" real,
	"rating_override" real,
	CONSTRAINT "player_stats_fixture_id_player_id_pk" PRIMARY KEY("fixture_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"team_id" text NOT NULL,
	"position" text NOT NULL,
	"jersey" text,
	"nationality" text,
	"age" integer,
	"photo_url" text,
	"photo_credit" text,
	"photo_checked_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"retired" boolean DEFAULT false NOT NULL,
	"retired_by" text,
	"retired_matchday" integer,
	"goals" integer DEFAULT 0 NOT NULL,
	"assists" integer DEFAULT 0 NOT NULL,
	"appearances" integer DEFAULT 0 NOT NULL,
	"rating_sum" real DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quiniela_picks" (
	"user_id" text NOT NULL,
	"fixture_id" text NOT NULL,
	"sign" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quiniela_picks_user_id_fixture_id_pk" PRIMARY KEY("user_id","fixture_id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "squad_players" (
	"user_id" text NOT NULL,
	"player_id" text NOT NULL,
	"starter" boolean DEFAULT false NOT NULL,
	CONSTRAINT "squad_players_user_id_player_id_pk" PRIMARY KEY("user_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "teams" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"short" text NOT NULL,
	"color" text DEFAULT '888888' NOT NULL,
	"alt_color" text DEFAULT 'ffffff' NOT NULL,
	"logo" text
);
--> statement-breakpoint
CREATE TABLE "transfers" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"matchday" integer,
	"out_player" text NOT NULL,
	"in_player" text NOT NULL,
	"used_signing_card" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"username" text,
	"is_admin" boolean DEFAULT false NOT NULL,
	"formation" text DEFAULT '4-3-3' NOT NULL,
	"signing_cards" integer DEFAULT 0 NOT NULL,
	"pichichi_pick" text,
	"assist_pick" text,
	"notify" jsonb DEFAULT '{"phases":true,"results":true,"attacks":true,"schedule":true,"chat":true}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "activity_ts_idx" ON "activity" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "cards_md_idx" ON "cards" USING btree ("matchday");--> statement-breakpoint
CREATE INDEX "cards_user_idx" ON "cards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "chat_ts_idx" ON "chat_messages" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "fixtures_md_idx" ON "fixtures" USING btree ("matchday");--> statement-breakpoint
CREATE INDEX "player_stats_md_idx" ON "player_stats" USING btree ("matchday");--> statement-breakpoint
CREATE INDEX "player_stats_player_idx" ON "player_stats" USING btree ("player_id");--> statement-breakpoint
CREATE INDEX "players_team_idx" ON "players" USING btree ("team_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "users_username_idx" ON "users" USING btree ("username");