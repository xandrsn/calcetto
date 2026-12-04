import { handler } from "@/lib/server/http";
import { setLineup } from "@/lib/server/game";

export const POST = handler<{ formation: string; starters: string[] }>(({ db, user, body }) => setLineup(db, user.id, body.formation, body.starters ?? []));
