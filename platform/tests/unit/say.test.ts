import { describe, expect, it } from "vitest";
import { sayable } from "../../src/lib/say";

describe("cutting a lesson into pieces that can be spoken", () => {
  it("cuts at the end of sentences and tidies spaces", () => {
    expect(sayable("  A cash book\n lists payments.  Why? It costs US$2.50 a day.")).toEqual(["A cash book lists payments.", "Why?", "It costs US$2.50 a day."]);
    expect(sayable("   ")).toEqual([]);
  });
  it("cuts a very long sentence between words, and loses none", () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    const pieces = sayable(long);
    expect(pieces.length).toBeGreaterThan(3);
    expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(220);
    expect(pieces.join(" ")).toBe(long);
  });
});
