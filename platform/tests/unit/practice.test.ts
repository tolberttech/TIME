import { describe, expect, it } from "vitest";
import { isHard, rightAnswer, share } from "../../src/lib/practice";
import { readQuestion } from "../../src/lib/question-form";

const form = (o: Record<string, string>) => { const f = new FormData(); Object.entries(o).forEach(([k, v]) => f.set(k, v)); return f; };

describe("practice questions", () => {
  it("reads each kind of question", () => {
    expect(readQuestion(form({ type: "CHOICE", text: "Q", options: "a\n\n b \nc", correct: "2" }))).toEqual({ question: { type: "CHOICE", text: "Q", options: ["a", "b", "c"], correctIndex: 1, accepted: [] } });
    expect(readQuestion(form({ type: "TRUE_FALSE", text: "Q", truth: "FALSE" }))).toMatchObject({ question: { options: ["True", "False"], correctIndex: 1 } });
    expect(readQuestion(form({ type: "SHORT", text: "Q", accepted: "LRD 500\nlrd 500." }))).toMatchObject({ question: { accepted: ["LRD 500"], correctIndex: -1 } });
  });
  it("explains what is missing", () => {
    expect(readQuestion(form({ type: "CHOICE", options: "a\nb", correct: "1" }))).toEqual({ error: "Write the question." });
    expect(readQuestion(form({ type: "CHOICE", text: "Q", options: "a\nb", correct: "3" }))).toEqual({ error: "The correct answer must be a number from 1 to 2." });
    expect(readQuestion(form({ type: "CHOICE", text: "Q", options: "a\nb" }))).toEqual({ error: "Say which answer is correct." });
    expect(readQuestion(form({ type: "SHORT", text: "Q", accepted: "?!" }))).toHaveProperty("error");
  });
  it("points out a question worth teaching again only when enough students tried", () => {
    expect(isHard({ tried: 2, first: 0 })).toBe(false);
    expect(isHard({ tried: 3, first: 1 })).toBe(true);
    expect(isHard({ tried: 4, first: 2 })).toBe(false);
    expect(share({ tried: 0, first: 0 })).toBe(0);
    expect(share({ tried: 3, first: 1 })).toBe(33);
    expect(rightAnswer({ type: "SHORT", options: [], correctIndex: -1, accepted: ["ledger"] })).toBe("ledger");
  });
});
