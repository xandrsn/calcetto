import { handler } from "@/lib/server/http";
import { pickBet } from "@/lib/server/game";

export const POST = handler<{ betId: number; option: string }>(({ db, user, body }) => pickBet(db, user.id, Number(body.betId), body.option));
