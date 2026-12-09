import { handler } from "@/lib/server/http";
import { createQuestion, pickBet } from "@/lib/server/bets";

type Body =
  | { action?: "pick"; betId: number; option: string }
  | { action: "create"; fixtureId: string; spec: unknown };

export const POST = handler<Body>(async ({ db, user, body }) => {
  if (body.action === "create") return createQuestion(db, user, body.fixtureId, body.spec);
  return pickBet(db, user, Number(body.betId), body.option);
});
