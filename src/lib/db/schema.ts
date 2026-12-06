import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  real,
  jsonb,
  serial,
  primaryKey,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

// ── Identity ────────────────────────────────────────────────────────────────

/**
 * What a manager gets by email. Aim: about two emails per matchday by default.
 *  phases   – cards open (short window) + a reminder only if something is missing
 *  results  – one summary when the matchday resolves (includes attacks received);
 *             late-game adjustments only when they move you 50+ points
 *  attacks  – an extra email the moment attacks are revealed (off by default)
 *  schedule – only when the closing time of your next matchday moves
 *  chat     – @mentions, at most one email per hour
 */
export type NotifyPrefs = {
  phases: boolean;
  results: boolean;
  attacks: boolean;
  schedule: boolean;
  chat: boolean;
};

export const DEFAULT_NOTIFY: NotifyPrefs = {
  phases: true,
  results: true,
  attacks: false,
  schedule: true,
  chat: true,
};

/** A private league. Everything social (table, ownership %, cards, chat) is per league. */
export const leagues = pgTable(
  "leagues",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    code: text("code").notNull(), // 6 chars, shareable invite code
    createdBy: text("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("leagues_code_idx").on(t.code)],
);

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    username: text("username"),
    isAdmin: boolean("is_admin").notNull().default(false), // whole app: sync, fixtures, bets
    leagueId: text("league_id"),
    leagueAdmin: boolean("league_admin").notNull().default(false),
    formation: text("formation").notNull().default("4-3-3"),
    signingCards: integer("signing_cards").notNull().default(0),
    pichichiPick: text("pichichi_pick"),
    assistPick: text("assist_pick"),
    notify: jsonb("notify").$type<NotifyPrefs>().notNull().default(DEFAULT_NOTIFY),
    createdAt: ts("created_at").notNull().defaultNow(),
    lastSeenAt: ts("last_seen_at"),
    tutorialDoneAt: ts("tutorial_done_at"), // null: show the first-run tour
  },
  (t) => [
    uniqueIndex("users_email_idx").on(t.email),
    uniqueIndex("users_username_idx").on(t.username),
  ],
);

export const loginCodes = pgTable("login_codes", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  linkHash: text("link_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  usedAt: ts("used_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 of the cookie token
  userId: text("user_id").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ── Football data ───────────────────────────────────────────────────────────

export const teams = pgTable("teams", {
  id: text("id").primaryKey(), // ESPN team id
  name: text("name").notNull(),
  short: text("short").notNull(),
  color: text("color").notNull().default("888888"),
  altColor: text("alt_color").notNull().default("ffffff"),
  logo: text("logo"),
});

export const players = pgTable(
  "players",
  {
    id: text("id").primaryKey(), // ESPN athlete id
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    teamId: text("team_id").notNull(),
    position: text("position").notNull(), // GK | DEF | MID | FWD
    jersey: text("jersey"),
    nationality: text("nationality"),
    age: integer("age"),
    photoUrl: text("photo_url"),
    photoCredit: text("photo_credit"),
    photoCheckedAt: ts("photo_checked_at"),
    active: boolean("active").notNull().default(true), // still in a La Liga roster
    retired: boolean("retired").notNull().default(false), // RETIRADA card
    retiredBy: text("retired_by"),
    retiredMatchday: integer("retired_matchday"),
    goals: integer("goals").notNull().default(0),
    assists: integer("assists").notNull().default(0),
    appearances: integer("appearances").notNull().default(0),
    ratingSum: real("rating_sum").notNull().default(0),
    pointsSum: real("points_sum").notNull().default(0), // fantasy points, season
  },
  (t) => [index("players_team_idx").on(t.teamId)],
);

/**
 * A matchday (jornada). Its phase windows are derived from its fixtures'
 * real kickoffs and recomputed on every schedule sync until it locks; from
 * then on `lockAt` is frozen (`lockedAt` set) so moving fixtures can never
 * re-open a locked matchday.
 */
export const matchdays = pgTable("matchdays", {
  number: integer("number").primaryKey(),
  windowStart: ts("window_start"), // first kickoff of the main block
  windowEnd: ts("window_end"), // last kickoff of the main block
  cardsOpenAt: ts("cards_open_at"),
  lockAt: ts("lock_at"),
  lockedAt: ts("locked_at"), // set when the lock actually happened (frozen)
  packsDealtAt: ts("packs_dealt_at"),
  resolvedAt: ts("resolved_at"), // main resolution
  closedAt: ts("closed_at"), // every fixture (incl. late ones) applied
  manualWindow: boolean("manual_window").notNull().default(false), // admin pinned the times
  notified: jsonb("notified").$type<Record<string, string>>().notNull().default({}),
});

export type FixtureStatus = "scheduled" | "live" | "finished" | "postponed" | "canceled";

export const fixtures = pgTable(
  "fixtures",
  {
    id: text("id").primaryKey(), // ESPN event id
    matchday: integer("matchday").notNull(),
    homeId: text("home_id").notNull(),
    awayId: text("away_id").notNull(),
    kickoff: ts("kickoff"), // null = postponed without a new date
    originalKickoff: ts("original_kickoff"),
    status: text("status").$type<FixtureStatus>().notNull().default("scheduled"),
    homeScore: integer("home_score"),
    awayScore: integer("away_score"),
    statsIngestedAt: ts("stats_ingested_at"),
    appliedAt: ts("applied_at"), // points from this fixture added to matchday_scores
    pinned: boolean("pinned").notNull().default(false), // admin edit: sync won't overwrite matchday/kickoff
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("fixtures_md_idx").on(t.matchday)],
);

export const playerStats = pgTable(
  "player_stats",
  {
    fixtureId: text("fixture_id").notNull(),
    playerId: text("player_id").notNull(),
    matchday: integer("matchday").notNull(),
    minutes: integer("minutes").notNull().default(0),
    goals: integer("goals").notNull().default(0),
    assists: integer("assists").notNull().default(0),
    yellow: integer("yellow").notNull().default(0),
    red: integer("red").notNull().default(0),
    conceded: integer("conceded").notNull().default(0),
    rating: real("rating"), // derived from the box score
    ratingOverride: real("rating_override"), // admin
    saves: integer("saves").notNull().default(0),
    shots: integer("shots").notNull().default(0),
    ownGoals: integer("own_goals").notNull().default(0),
    pensSaved: integer("pens_saved").notNull().default(0),
    pensMissed: integer("pens_missed").notNull().default(0),
    points: real("points"), // fantasy points from the box score (rules.fantasyPoints)
    pointsOverride: real("points_override"), // admin
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.playerId] }),
    index("player_stats_md_idx").on(t.matchday),
    index("player_stats_player_idx").on(t.playerId),
  ],
);

// ── Game state ──────────────────────────────────────────────────────────────

export const squadPlayers = pgTable(
  "squad_players",
  {
    userId: text("user_id").notNull(),
    playerId: text("player_id").notNull(),
    starter: boolean("starter").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.userId, t.playerId] })],
);

export const captains = pgTable(
  "captains",
  {
    userId: text("user_id").notNull(),
    matchday: integer("matchday").notNull(),
    playerId: text("player_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.matchday] })],
);

/** Lineup frozen at the matchday lock — what every fixture of it is scored against. */
export const lineupSnapshots = pgTable(
  "lineup_snapshots",
  {
    userId: text("user_id").notNull(),
    matchday: integer("matchday").notNull(),
    starters: jsonb("starters").$type<string[]>().notNull(),
    bench: jsonb("bench").$type<string[]>().notNull(),
    captain: text("captain"),
    formation: text("formation").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.matchday] })],
);

export const transfers = pgTable("transfers", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull(),
  matchday: integer("matchday"),
  outPlayer: text("out_player").notNull(),
  inPlayer: text("in_player").notNull(),
  usedSigningCard: boolean("used_signing_card").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const quinielaPicks = pgTable(
  "quiniela_picks",
  {
    userId: text("user_id").notNull(),
    fixtureId: text("fixture_id").notNull(),
    sign: text("sign").notNull(), // '1' | 'X' | '2'
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.fixtureId] })],
);

export type BetKind =
  | "total_goals"
  | "btts"
  | "winner"
  | "red_card"
  | "yellows"
  | "away_scores"
  | "cards_total"
  | "home_goals"
  | "margin"
  | "custom";

export const bets = pgTable("bets", {
  id: serial("id").primaryKey(),
  fixtureId: text("fixture_id").notNull(),
  kind: text("kind").$type<BetKind>().notNull().default("custom"),
  question: text("question").notNull(),
  options: jsonb("options").$type<string[]>().notNull(),
  answer: text("answer"),
  void: boolean("void").notNull().default(false),
  resolvedAt: ts("resolved_at"),
  /** One of the matchday's five official questions. */
  official: boolean("official").notNull().default(false),
  /** Community question: the league it belongs to and who asked it. */
  leagueId: text("league_id"),
  createdBy: text("created_by"),
  /** Community question, machine-readable (lib/game/bets QSpec): answered from the box score. */
  spec: jsonb("spec").$type<import("@/lib/game/bets").QSpec>(),
  createdAt: ts("created_at").defaultNow(),
});

export const betPicks = pgTable(
  "bet_picks",
  {
    userId: text("user_id").notNull(),
    betId: integer("bet_id").notNull(),
    option: text("option").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.betId] })],
);

export type CardStatus = "hand" | "played" | "expired";

export const cards = pgTable(
  "cards",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id").notNull(),
    matchday: integer("matchday").notNull(),
    type: text("type").notNull(),
    status: text("status").$type<CardStatus>().notNull().default("hand"),
    playedAt: ts("played_at"),
    targetUserId: text("target_user_id"),
    targetPlayerId: text("target_player_id"),
    outcome: text("outcome"), // set at resolution: applied / blocked:captain / blocked:limit / blocked:shield
  },
  (t) => [index("cards_md_idx").on(t.matchday), index("cards_user_idx").on(t.userId)],
);

export type ScoreDetail = {
  players: Record<string, number>; // player id -> contribution
  notes: string[];
};

export const matchdayScores = pgTable(
  "matchday_scores",
  {
    userId: text("user_id").notNull(),
    matchday: integer("matchday").notNull(),
    squad: real("squad").notNull().default(0),
    bets: real("bets").notNull().default(0),
    quiniela: real("quiniela").notNull().default(0),
    cards: real("cards").notNull().default(0),
    ffp: real("ffp").notNull().default(0),
    total: real("total").notNull().default(0),
    detail: jsonb("detail").$type<ScoreDetail>().notNull().default({ players: {}, notes: [] }),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.matchday] })],
);

// ── Social ──────────────────────────────────────────────────────────────────

export const activity = pgTable(
  "activity",
  {
    id: serial("id").primaryKey(),
    createdAt: ts("created_at").notNull().defaultNow(),
    kind: text("kind").notNull(),
    leagueId: text("league_id"), // null = news for every league (schedule, phases)
    userId: text("user_id"),
    message: text("message").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>(),
  },
  (t) => [index("activity_ts_idx").on(t.createdAt)],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: serial("id").primaryKey(),
    leagueId: text("league_id"),
    userId: text("user_id").notNull(),
    text: text("text").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("chat_ts_idx").on(t.createdAt)],
);

/** RETIRADA: a player retired by a card is gone for that league only. */
export const leagueRetired = pgTable(
  "league_retired",
  {
    leagueId: text("league_id").notNull(),
    playerId: text("player_id").notNull(),
    byUser: text("by_user"),
    matchday: integer("matchday").notNull(),
  },
  (t) => [primaryKey({ columns: [t.leagueId, t.playerId] })],
);

/** One row per email ever sent; the key dedupes cron re-runs. */
export const emailLog = pgTable("email_log", {
  key: text("key").primaryKey(),
  userId: text("user_id"),
  kind: text("kind").notNull(),
  sentAt: ts("sent_at").notNull().defaultNow(),
});

export const kv = pgTable("kv", {
  key: text("key").primaryKey(),
  value: jsonb("value"),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
