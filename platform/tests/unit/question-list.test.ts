import { describe, expect, it } from "vitest";
import { readList, readyList } from "../../src/lib/question-list";

const ok = (text: string) => { const r = readyList(text, 50); if ("error" in r) throw new Error(r.error); return r.list; };

describe("a pasted list of questions", () => {
  it("reads the three kinds, marks and explanations", () => {
    const list = ok(`1. Which book records cash? (2 marks)
A) The ledger
B) The cash book
C) The diary
Answer: B
Why: It lists money in and out.

2) True or False: Cash is an asset.
Answer: True

3. Name the record of all accounts.
Answer: ledger; the ledger / Ledger`);
    expect(list).toEqual([
      { question: { type: "CHOICE", text: "Which book records cash?", options: ["The ledger", "The cash book", "The diary"], correctIndex: 1, accepted: [] }, points: 2, reason: "It lists money in and out." },
      { question: { type: "TRUE_FALSE", text: "Cash is an asset.", options: ["True", "False"], correctIndex: 0, accepted: [] }, points: null, reason: "" },
      { question: { type: "SHORT", text: "Name the record of all accounts.", options: [], correctIndex: -1, accepted: ["ledger", "the ledger"] }, points: null, reason: "" },
    ]);
  });

  it("reads choices on one line, stars, lower-case letters and answers written out", () => {
    const list = ok("Q1: Pick a fruit\r\na) Chair  b) Mango  c) Shoe\r\nAnswer: mango\r\n2. Pick a colour\n*A. Red\nB. Table\n3. Pick an animal\nA. Goat (correct)\nB. Vitamin C. pills");
    expect(list.map((q) => [q.question.options, q.question.correctIndex])).toEqual([[["Chair", "Mango", "Shoe"], 1], [["Red", "Table"], 0], [["Goat", "Vitamin C. pills"], 0]]);
  });

  it("reads questions without numbers and answers at the end", () => {
    expect(ok("Pick one\nA) x\nB) y\nAnswer: A\nPick another\nA) p\nB) q\nAnswer: B").map((q) => q.question.correctIndex)).toEqual([0, 1]);
    const list = ok("1. Pick one\nA) x\nB) y\n\n2. The sun is hot. (True/False)\n\nAnswer key\n1. B\n2. True");
    expect(list.map((q) => [q.question.type, q.question.text, q.question.correctIndex])).toEqual([["CHOICE", "Pick one", 1], ["TRUE_FALSE", "The sun is hot.", 0]]);
    expect(ok("1. Pick\nA) x\nB) y\n2. Pick\nA) x\nB) y\nAnswers: 1. B, 2. A").map((q) => q.question.correctIndex)).toEqual([1, 0]);
  });

  it("keeps a question on several lines, and an answer that is a year", () => {
    expect(ok("1. Read this:\nLiberia became independent.\nIn which year?\nAnswer: 1847")[0].question).toMatchObject({ type: "SHORT", text: "Read this:\nLiberia became independent.\nIn which year?", accepted: ["1847"] });
  });

  it("says what is wrong, and about which question", () => {
    const problem = (t: string) => { const r = readyList(t, 3); return "error" in r ? r.error : ""; };
    expect(problem("1. Fine\nAnswer: yes\n2. No answer here\nA) x\nB) y")).toBe("Question 2 (No answer here): Say which answer is right, for example: Answer: B");
    expect(problem("1. Q\nA) x\nB) y\nAnswer: D")).toMatch(/not one of its choices/);
    expect(problem("1. Q\nAnswer: B")).toMatch(/choices are missing/);
    expect(problem("1. Q")).toMatch(/answer is missing/);
    expect(problem("1. Q\nA) x\nAnswer: A")).toMatch(/at least two/);
    expect(problem("  ")).toMatch(/Paste your questions/);
    expect(problem("1. a\nAnswer: x\n2. b\nAnswer: x\n3. c\nAnswer: x\n4. d\nAnswer: x")).toMatch(/up to 3 questions here. This list has 4/);
    expect(readList("(".repeat(40_000))).toHaveLength(1);
  });
});
