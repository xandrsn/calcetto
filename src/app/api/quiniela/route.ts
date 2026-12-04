import { handler } from "@/lib/server/http";
import { pickQuiniela } from "@/lib/server/game";

export const POST = handler<{ fixtureId: string; sign: string }>(({ db, user, body }) => pickQuiniela(db, user.id, body.fixtureId, body.sign));
