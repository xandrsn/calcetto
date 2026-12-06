import { handler } from "@/lib/server/http";
import { answerQuestion, createQuestion, pickBet } from "@/lib/server/bets";

type Body =
  | { action?: "pick"; betId: number; option: string }
  | { action: "create"; fixtureId: string; question: string }
  | { action: "answer"; betId: number; answer: string | null };

export const POST = handler<Body>(async ({ db, user, body }) => {
  if (body.action === "create") return createQuestion(db, user, body.fixtureId, body.question);
  if (body.action === "answer") return answerQuestion(db, user, Number(body.betId), body.answer);
  return pickBet(db, user, Number(body.betId), body.option);
});
