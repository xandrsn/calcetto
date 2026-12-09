import { handler } from "@/lib/server/http";
import { playerDetail } from "@/lib/server/players";

/** GET /api/players/:id → season totals and last five games. */
export const GET = handler(({ db, params }) => playerDetail(db, params.id), { needsUsername: false });
