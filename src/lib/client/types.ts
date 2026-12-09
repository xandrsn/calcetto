import type { matchdayFeed } from "@/lib/server/bets";
import type { appState } from "@/lib/server/game";
import type { historyView } from "@/lib/server/history";

type Jsonify<T> = T extends Date ? string : T extends (infer U)[] ? Jsonify<U>[] : T extends object ? { [K in keyof T]: Jsonify<T[K]> } : T;

export type AppState = Jsonify<Awaited<ReturnType<typeof appState>>>;
export type Fixture = AppState["fixtures"][number];
export type Bet = AppState["bets"][number];
export type Card = AppState["cards"][number];

export type Player = {
  id: string; name: string; shortName: string; teamId: string; position: "GK" | "DEF" | "MID" | "FWD";
  jersey: string | null; age: number | null; nationality: string | null; photoUrl: string | null; photoCredit: string | null;
  goals: number; assists: number; appearances: number; pointsSum: number; retired: boolean; active: boolean;
};
export type Team = { id: string; name: string; short: string; color: string; altColor: string; logo: string | null };

export type MatchdayFeed = Jsonify<Awaited<ReturnType<typeof matchdayFeed>>>;
export type FeedBet = MatchdayFeed["bets"][number];

export type History = Jsonify<Awaited<ReturnType<typeof historyView>>>;
export type PlayerDetail = Jsonify<Awaited<ReturnType<typeof import("@/lib/server/players").playerDetail>>>;
export type PlayerInsights = Jsonify<Awaited<ReturnType<typeof import("@/lib/server/players").playerInsights>>>;
