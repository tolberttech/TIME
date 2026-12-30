import { describe, expect, it } from "vitest";
import { excerpt, searchWords } from "../../src/lib/excerpt";

const plain = (p: { text: string }[]) => p.map((x) => x.text).join("");

describe("search results", () => {
  it("marks every word found, without the signs lessons are written with", () => {
    const p = excerpt("# The cash book\n\nA **cash book** lists each payment.", searchWords("Cash payment"));
    expect(plain(p)).toBe("The cash book A cash book lists each payment.");
    expect(p.filter((x) => x.hit).map((x) => x.text)).toEqual(["cash", "cash", "payment"]);
  });
  it("shows the part of a long text where the match is, in whole words", () => {
    const text = plain(excerpt(`${"before ".repeat(80)}ledger ${"after ".repeat(80)}`, ["ledger"]));
    expect(text).toMatch(/^…before .*before ledger after .*after…$/);
    expect(text.length).toBeLessThan(300);
  });
  it("takes signs in a search as they are, and leaves out single letters", () => {
    expect(searchWords("a (cash) CASH x")).toEqual(["(cash)", "cash"]);
    expect(excerpt("Total (cash) + 5", ["(cash)"]).filter((x) => x.hit)).toHaveLength(1);
    expect(plain(excerpt("No match here", ["ledger"]))).toBe("No match here");
  });
});
