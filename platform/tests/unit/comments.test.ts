import { describe, expect, it } from "vitest";
import { commentsAgain } from "../../src/lib/comments";

const w = (feedback: string, student = "Ama Kollie", here = false) => ({ feedback, student, here });

describe("comments a lecturer can use again", () => {
  it("offers each sentence once, the most used first", () => {
    expect(commentsAgain([w("Clear working. Show the opening balance!"), w("show the opening balance"), w("Good.\nCheck your totals.")]))
      .toEqual(["Show the opening balance!", "Clear working.", "Check your totals."]);
  });
  it("puts comments on the same piece of work first", () => {
    expect(commentsAgain([w("Neat presentation."), w("Neat presentation."), w("Date every entry.", "Joe Doe", true)])[0]).toBe("Date every entry.");
  });
  it("never offers a sentence that names the student it was for", () => {
    expect(commentsAgain([w("Well done, Ama! Kollie's work is neat. Keep it up."), w("AMA, see me after class.")])).toEqual(["Keep it up."]);
  });
  it("leaves out very long ones and keeps the list short", () => {
    expect(commentsAgain([w("x".repeat(141))])).toEqual([]);
    expect(commentsAgain(Array.from({ length: 9 }, (_, i) => w(`Comment number ${i}.`)))).toHaveLength(6);
    expect(commentsAgain([])).toEqual([]);
  });
});
