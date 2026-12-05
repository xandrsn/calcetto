import { handler } from "@/lib/server/http";
import { unplayCard } from "@/lib/server/game";

export const POST = handler<{ cardId: number }>(({ db, user, body }) => unplayCard(db, user.id, Number(body.cardId)));
