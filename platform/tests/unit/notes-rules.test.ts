import { describe, expect, it } from "vitest";
import { isNothing, NOTES_MAX, notesMessage, PART_MAX, partsOf, scriptOf } from "../../src/lib/notes-rules";

describe("key points of a live class", () => {
  it("tells who spoke without naming anyone, and what was on the board", () => {
    expect(scriptOf([
      { kind: "LESSON", text: "The cash book", staff: true },
      { kind: "SAID", text: " Good  morning ", staff: true },
      { kind: "SAID", text: "", staff: true },
      { kind: "SAID", text: "Is it due Friday?", staff: false },
      { kind: "WROTE", text: "Due\nFriday", staff: true },
    ])).toEqual(['[The lesson "The cash book" was put on the board]', "Lecturer: Good morning", "A student: Is it due Friday?", "[Written on the board: Due Friday]"]);
  });
  it("cuts a long class into parts Grandpa AI can read, losing nothing", () => {
    const lines = Array.from({ length: 300 }, (_, i) => `Lecturer: ${i} ${"word ".repeat(30)}`.trim()).concat("x".repeat(PART_MAX * 2 + 5));
    const parts = partsOf(lines);
    expect(parts.every((p) => p.length <= PART_MAX)).toBe(true);
    expect(parts.join("").replace(/\n/g, "")).toBe(lines.join(""));
    expect(partsOf([])).toEqual([]);
  });
  it("keeps the chat message within its size and says who wrote it", () => {
    const m = notesMessage({ course: "QuickBooks", day: "27 Dec 2026", minutes: 1, points: Array.from({ length: 80 }, (_, i) => `• Point ${i} about keeping good books`).join("\n"), ai: true });
    expect(m.length).toBeLessThanOrEqual(NOTES_MAX);
    expect(m).toMatch(/· 1 minute\n\n• Point 0/);
    expect(m).toMatch(/books\n\nWritten by Grandpa AI/);
    expect(notesMessage({ course: "A", day: "B", minutes: 2, points: "• Lesson: C", ai: false })).toMatch(/what was on the board\.$/);
  });
  it("knows when there is nothing to write", () => {
    expect(isNothing("NOTHING.")).toBe(true);
    expect(isNothing("Nothing is free in business")).toBe(false);
  });
});
