import { handler } from "@/lib/server/http";
import { transfer } from "@/lib/server/game";

export const POST = handler<{ out: string; in: string }>(({ db, user, body }) => transfer(db, user.id, body.out, body.in));
