import { describe, expect, it } from "vitest";
import { weekly } from "../../src/lib/weekly";

describe("the same class every week", () => {
  const at = new Date("2027-03-15T16:00:00Z");
  it("counts the week in the title and keeps the day and hour", () => {
    const three = weekly("Week 9: live class", at, 3);
    expect(three.map((s) => s.title)).toEqual(["Week 9: live class", "Week 10: live class", "Week 11: live class"]);
    expect(three.map((s) => s.startsAt.toISOString())).toEqual(["2027-03-15T16:00:00.000Z", "2027-03-22T16:00:00.000Z", "2027-03-29T16:00:00.000Z"]);
  });
  it("leaves other titles alone", () => {
    expect(weekly("Chapter 2 for the weekend", at, 2).map((s) => s.title)).toEqual(["Chapter 2 for the weekend", "Chapter 2 for the weekend"]);
    expect(weekly("Week 1", at, 1)).toHaveLength(1);
  });
});
