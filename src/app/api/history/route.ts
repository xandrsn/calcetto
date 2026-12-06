import { handler } from "@/lib/server/http";
import { historyView } from "@/lib/server/history";

/** GET /api/history?n=14&u=<userId> → one manager's matchday, after the fact. */
export const GET = handler(async ({ db, user, req }) => {
  const q = new URL(req.url).searchParams;
  const n = Number(q.get("n"));
  return historyView(db, user, q.get("u"), Number.isFinite(n) && n > 0 ? n : null);
});
