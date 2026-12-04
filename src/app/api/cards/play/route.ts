import { handler } from "@/lib/server/http";
import { playCard } from "@/lib/server/game";

export const POST = handler<{ cardId: number; targetUserId?: string; targetPlayerId?: string }>(({ db, user, body }) =>
  playCard(db, user.id, Number(body.cardId), { userId: body.targetUserId, playerId: body.targetPlayerId }),
);
