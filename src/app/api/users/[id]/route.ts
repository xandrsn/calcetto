import { handler } from "@/lib/server/http";
import { rivalView } from "@/lib/server/game";

export const GET = handler(({ db, user, params }) => rivalView(db, user.id, params.id));
