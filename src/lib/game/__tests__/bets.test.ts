import { describe, expect, it } from "vitest";
import { answerSpec, autoAnswer, questionText, specKey, templatesFor, topFixtures, validateSpec, OFFICIAL_PER_MATCHDAY, type BoxRow } from "../bets";
import { createBlock } from "@/lib/server/bets";

describe("official questions", () => {
  const table = [
    { team: "RMA", pts: 40 },
    { team: "BAR", pts: 38 },
    { team: "ATM", pts: 30 },
    { team: "VIL", pts: 30 },
    { team: "BET", pts: 25 },
    { team: "SEV", pts: 20 },
    { team: "CEL", pts: 15 },
    { team: "GIR", pts: 10 },
    { team: "ALA", pts: 9 },
    { team: "OSA", pts: 8 },
    { team: "ELC", pts: 5 },
    { team: "OVI", pts: 4 },
  ];
  const fx = [
    { id: "a", homeId: "ELC", awayId: "OVI" },
    { id: "b", homeId: "RMA", awayId: "OSA" }, // 48
    { id: "c", homeId: "BAR", awayId: "ALA" }, // 47
    { id: "d", homeId: "ATM", awayId: "GIR" }, // 40
    { id: "e", homeId: "VIL", awayId: "CEL" }, // 45
    { id: "f", homeId: "BET", awayId: "SEV" }, // 45, best team 5th vs VIL 4th
  ];

  it("picks the five biggest games by combined points, ties to the better-placed team", () => {
    expect(topFixtures(fx, table).map((f) => f.id)).toEqual(["b", "c", "e", "f", "d"]);
    expect(topFixtures(fx, table)).toHaveLength(OFFICIAL_PER_MATCHDAY);
  });

  it("varies the template from game to game", () => {
    const t = templatesFor(["1", "2", "3", "4", "5"], 16).map((x) => x.kind);
    expect(new Set(t).size).toBe(5);
  });

  it("answers range and yes/no questions from the result", () => {
    const r = (h: number, a: number, yellows = 0, reds = 0) => ({ homeScore: h, awayScore: a, yellows, reds });
    expect(autoAnswer("total_goals", r(0, 0))).toBe("0");
    expect(autoAnswer("total_goals", r(1, 0))).toBe("1");
    expect(autoAnswer("total_goals", r(2, 1))).toBe("2-3");
    expect(autoAnswer("total_goals", r(3, 1))).toBe("4+");
    expect(autoAnswer("total_goals", r(1, 0), ["0-1", "2-3", "4+"])).toBe("0-1");
    expect(autoAnswer("home_goals", r(4, 0))).toBe("3+");
    expect(autoAnswer("margin", r(1, 1))).toBe("Empate");
    expect(autoAnswer("margin", r(0, 2))).toBe("2 goles");
    expect(autoAnswer("cards_total", r(0, 0, 4, 1))).toBe("Sí");
    expect(autoAnswer("cards_total", r(0, 0, 4, 0))).toBe("No");
    expect(autoAnswer("custom", r(1, 0))).toBeNull();
  });
});

describe("community questions", () => {
  const f = { homeId: "RMA", awayId: "BAR", homeScore: 2, awayScore: 2 };
  const row = (playerId: string, o: Partial<BoxRow> = {}): BoxRow => ({ playerId, minutes: 90, goals: 0, assists: 0, yellow: 0, red: 0, shots: 0, saves: 0, ownGoals: 0, pensMissed: 0, ...o });
  const rows = [row("mbappe", { goals: 2, shots: 5 }), row("vini", { yellow: 1, minutes: 55 }), row("courtois", { saves: 4 }), row("lamine", { assists: 1, red: 1 })];

  it("answers itself from the box score", () => {
    expect(answerSpec({ t: "p_goal2", player: "mbappe" }, f, rows)).toBe("Sí");
    expect(answerSpec({ t: "p_yellow", player: "vini" }, f, rows)).toBe("Sí");
    expect(answerSpec({ t: "p_60", player: "vini" }, f, rows)).toBe("No");
    expect(answerSpec({ t: "p_saves3", player: "courtois" }, f, rows)).toBe("Sí");
    expect(answerSpec({ t: "p_goal", player: "benched" }, f, rows)).toBe("No");
    expect(answerSpec({ t: "t_win", team: "RMA" }, f, rows)).toBe("No");
    expect(answerSpec({ t: "t_goals", team: "BAR", n: 2 }, f, rows)).toBe("Sí");
    expect(answerSpec({ t: "m_goals_over", n: 3 }, f, rows)).toBe("Sí");
    expect(answerSpec({ t: "m_cards_over", n: 2 }, f, rows)).toBe("No");
    expect(answerSpec({ t: "m_red" }, f, rows)).toBe("Sí");
    expect(answerSpec({ t: "m_draw" }, f, rows)).toBe("Sí");
  });

  it("writes the question and rejects anything off the menu", () => {
    expect(questionText({ t: "p_yellow", player: "x" }, { player: "Vinícius Jr." })).toBe("¿Verá Vinícius Jr. una amarilla?");
    expect(questionText({ t: "m_goals_over", n: 1 }, {})).toBe("¿Habrá más de 1 gol?");
    const ctx = { homeId: "RMA", awayId: "BAR" };
    expect(validateSpec({ t: "p_goal", player: "x" }, { ...ctx, player: { teamId: "SEV", position: "FWD", active: true } })).toBe("custom_player");
    expect(validateSpec({ t: "p_saves3", player: "x" }, { ...ctx, player: { teamId: "RMA", position: "FWD", active: true } })).toBe("custom_player");
    expect(validateSpec({ t: "m_goals_over", n: 40 }, ctx)).toBe("custom_bad");
    expect(validateSpec({ t: "t_win", team: "SEV" }, ctx)).toBe("custom_bad");
    expect(validateSpec({ t: "hack" }, ctx)).toBe("custom_bad");
    expect(validateSpec({ t: "t_goals", team: "BAR", n: 3, extra: 1 }, ctx)).toEqual({ t: "t_goals", team: "BAR", n: 3 });
    expect(specKey({ t: "m_goals_over", n: 2 })).not.toBe(specKey({ t: "m_goals_over", n: 3 }));
  });

  it("closes 48 h before the matchday starts", () => {
    const now = new Date("2026-12-06T12:00:00Z");
    const md = (h: number) => ({ lockAt: new Date(now.getTime() + h * 3_600_000), lockedAt: null });
    expect(createBlock(md(72), now)).toBeNull();
    expect(createBlock(md(47), now)).toBe("custom_too_late");
    expect(createBlock(undefined, now)).toBe("custom_closed");
  });
});
