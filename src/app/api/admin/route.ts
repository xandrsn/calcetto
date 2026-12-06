import { and, eq, inArray } from "drizzle-orm";
import { handler } from "@/lib/server/http";
import { schema as S } from "@/lib/db";
import { GameError, matchdayContext } from "@/lib/server/game";
import { devLoginEnabled } from "@/lib/server/auth";
import { drawPack } from "@/lib/game/cards";
import { tick } from "@/lib/server/tick";
import { recomputeWindows, refreshPlayerTotals } from "@/lib/server/sync";

type Body =
  | { action: "tick"; full?: boolean }
  | { action: "fixture"; id: string; matchday?: number; kickoff?: string | null; status?: "scheduled" | "postponed" | "canceled"; pinned?: boolean }
  | { action: "rating"; fixtureId: string; playerId: string; rating: number | null }
  | { action: "bet"; fixtureId: string; question: string; options: string[] }
  | { action: "betAnswer"; betId: number; answer: string | null; void?: boolean }
  | { action: "window"; matchday: number; cardsOpenAt: string | null; lockAt: string | null }
  | { action: "signingCards"; userId: string; delta: number }
  | { action: "dev"; what: "deal" | "openCards" | "realSchedule" };

export const GET = handler(async ({ db }) => {
  const [mds, users] = await Promise.all([db.select().from(S.matchdays), db.select().from(S.users)]);
  return { matchdays: mds.sort((a, b) => a.number - b.number), users: users.map((u) => ({ id: u.id, email: u.email, username: u.username, isAdmin: u.isAdmin, signingCards: u.signingCards, lastSeenAt: u.lastSeenAt })) };
}, { admin: true });

export const POST = handler<Body>(async ({ db, body, user }) => {
  switch (body.action) {
    case "tick":
      return tick(db, { full: body.full });
    case "fixture": {
      const [f] = await db.select().from(S.fixtures).where(eq(S.fixtures.id, body.id));
      if (!f) throw new GameError("not_found", 404);
      const set: Partial<typeof S.fixtures.$inferInsert> = { pinned: body.pinned ?? true, updatedAt: new Date() };
      if (body.matchday) set.matchday = body.matchday;
      if (body.kickoff !== undefined) set.kickoff = body.kickoff ? new Date(body.kickoff) : null;
      if (body.status) set.status = body.status;
      await db.update(S.fixtures).set(set).where(eq(S.fixtures.id, body.id));
      if (body.matchday) await db.update(S.playerStats).set({ matchday: body.matchday }).where(eq(S.playerStats.fixtureId, body.id));
      await recomputeWindows(db);
      return { ok: true };
    }
    case "rating":
      await db.update(S.playerStats).set({ ratingOverride: body.rating }).where(and(eq(S.playerStats.fixtureId, body.fixtureId), eq(S.playerStats.playerId, body.playerId)));
      await refreshPlayerTotals(db, [body.playerId]);
      return { ok: true };
    case "bet":
      if (body.options.length < 2) throw new GameError("need_two_options");
      return (await db.insert(S.bets).values({ fixtureId: body.fixtureId, kind: "custom", question: body.question, options: body.options }).returning())[0];
    case "betAnswer":
      await db.update(S.bets).set({ answer: body.answer, void: body.void ?? false }).where(eq(S.bets.id, body.betId));
      return { ok: true };
    case "window":
      await db.update(S.matchdays).set({ cardsOpenAt: body.cardsOpenAt ? new Date(body.cardsOpenAt) : null, lockAt: body.lockAt ? new Date(body.lockAt) : null, manualWindow: true }).where(and(eq(S.matchdays.number, body.matchday)));
      return { ok: true };
    case "dev": {
      // Local testing only: never available on Vercel.
      if (!devLoginEnabled()) throw new GameError("forbidden", 403);
      const { editable } = await matchdayContext(db);
      if (!editable) throw new GameError("no_matchday");
      if (body.what === "deal") {
        await db.delete(S.cards).where(and(eq(S.cards.userId, user.id), eq(S.cards.matchday, editable.number)));
        await db.insert(S.cards).values(drawPack().map((type) => ({ userId: user.id, matchday: editable.number, type })));
        return { matchday: editable.number };
      }
      if (body.what === "openCards") {
        const now = Date.now();
        const lockAt = editable.lockAt && editable.lockAt.getTime() > now + 3_600_000 ? editable.lockAt : new Date(now + 3 * 3_600_000);
        await db.update(S.matchdays).set({ cardsOpenAt: new Date(now - 60_000), lockAt, manualWindow: true }).where(eq(S.matchdays.number, editable.number));
        return { matchday: editable.number };
      }
      await db.update(S.matchdays).set({ manualWindow: false }).where(eq(S.matchdays.number, editable.number));
      await recomputeWindows(db);
      return { matchday: editable.number };
    }
    case "signingCards": {
      const [u] = await db.select().from(S.users).where(inArray(S.users.id, [body.userId]));
      await db.update(S.users).set({ signingCards: Math.max(0, (u?.signingCards ?? 0) + body.delta) }).where(eq(S.users.id, body.userId));
      return { ok: true };
    }
  }
}, { admin: true });
