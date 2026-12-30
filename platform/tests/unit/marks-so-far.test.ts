import { describe, expect, it } from "vitest";
import { marksSoFar } from "../../src/lib/grading";

const w = (category: "CONTINUOUS" | "ASSIGNMENT" | "MIDTERM" | "FINAL", maxScore: number, score: number | null, missed = false) => ({ category, maxScore, score, missed });

describe("marks so far", () => {
  it("says nothing before there is something to judge", () => {
    expect(marksSoFar([])).toBeNull();
    expect(marksSoFar([w("CONTINUOUS", 10, null)])).toBeNull();
  });
  it("weighs each part as in the final mark, and leaves out what is not marked", () => {
    // Continuous 80% (30 points), midterm 50% (20 points): (24 + 10) of 50.
    expect(marksSoFar([w("CONTINUOUS", 10, 8), w("CONTINUOUS", 20, null), w("MIDTERM", 50, 25)])).toEqual({ percent: 68, missed: 0, parts: [{ category: "CONTINUOUS", percent: 80, count: 1 }, { category: "MIDTERM", percent: 50, count: 1 }] });
  });
  it("counts missed work as zero, and never rounds up to the pass mark", () => {
    expect(marksSoFar([w("ASSIGNMENT", 10, 10), w("ASSIGNMENT", 10, null, true)])).toMatchObject({ percent: 50, missed: 1 });
    expect(marksSoFar([w("FINAL", 1000, 699)])!.percent).toBe(69);
    expect(marksSoFar([w("FINAL", 100, 70)])!.percent).toBe(70);
    expect(marksSoFar([w("CONTINUOUS", 10, 7), w("MIDTERM", 10, 7), w("ASSIGNMENT", 10, 7)])!.percent).toBe(70);
    expect(marksSoFar([w("FINAL", 100, 120)])!.percent).toBe(100);
  });
});
