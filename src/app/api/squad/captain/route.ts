import { handler } from "@/lib/server/http";
import { setCaptain } from "@/lib/server/game";

export const POST = handler<{ playerId: string }>(({ db, user, body }) => setCaptain(db, user.id, body.playerId));
