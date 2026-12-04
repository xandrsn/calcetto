import { handler } from "@/lib/server/http";
import { draftSquad } from "@/lib/server/game";

export const POST = handler<{ playerIds: string[]; formation: string }>(({ db, user, body }) => draftSquad(db, user.id, body.playerIds ?? [], body.formation ?? "4-3-3"));
