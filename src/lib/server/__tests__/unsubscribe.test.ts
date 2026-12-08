import { describe, expect, it } from "vitest";
import { checkUnsubToken, unsubHeaders, unsubToken } from "../email";

describe("unsubscribe links", () => {
  it("accepts its own token and nobody else's", () => {
    const t = unsubToken("u1");
    expect(checkUnsubToken("u1", t)).toBe(true);
    expect(checkUnsubToken("u2", t)).toBe(false);
    expect(checkUnsubToken("u1", t.slice(1))).toBe(false);
  });
  it("sends one-click headers", () => {
    const h = unsubHeaders("u1");
    expect(h["List-Unsubscribe"]).toMatch(/^<https?:\/\/.+\/api\/unsubscribe\?u=u1&t=.+>$/);
    expect(h["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });
});
