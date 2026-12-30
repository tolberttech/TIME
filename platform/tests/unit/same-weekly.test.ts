import { expect, it } from "vitest";
import { sameWeekly, weekly } from "../../src/lib/weekly";

it("finds the later sessions of the same weekly class, and no others", () => {
  const at = (iso: string) => ({ startsAt: new Date(iso) });
  const term = weekly("Week 1", new Date("2027-01-15T15:00:00Z"), 4);
  expect(sameWeekly(term[1], [...term, at("2027-01-29T16:00:00Z"), at("2027-01-30T15:00:00Z")]).map((s) => s.startsAt.toISOString().slice(0, 10))).toEqual(["2027-01-29", "2027-02-05"]);
});
