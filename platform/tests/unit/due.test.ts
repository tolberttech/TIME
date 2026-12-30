import { describe, expect, it } from "vitest";
import { dueFor, isOver } from "../../src/lib/due";

const d = (day: number) => new Date(Date.UTC(2027, 0, day));

describe("when a student's work is due", () => {
  it("is the class's date, or later with more time", () => {
    expect(dueFor(d(5), [])).toEqual(d(5));
    expect(dueFor(d(5), [{ until: d(8) }])).toEqual(d(8));
  });
  it("never becomes earlier because the class was given a later date", () => {
    expect(dueFor(d(12), [{ until: d(8) }])).toEqual(d(12));
  });
  it("is never over without a due date", () => {
    expect(dueFor(null, [{ until: d(8) }])).toBeNull();
    expect(isOver(null, [], d(30))).toBe(false);
  });
  it("is over once the student's own date has passed", () => {
    expect(isOver(d(5), [], d(6))).toBe(true);
    expect(isOver(d(5), [{ until: d(8) }], d(6))).toBe(false);
    expect(isOver(d(5), [{ until: d(8) }], d(8))).toBe(true);
  });
});
