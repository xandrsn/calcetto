import { handler } from "@/lib/server/http";
import { appState } from "@/lib/server/game";

export const GET = handler(({ db, user }) => appState(db, user.id));
