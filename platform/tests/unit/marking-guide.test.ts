import { describe, expect, it } from "vitest";
import { asGuide, guideText, readGuide, readParts } from "../../src/lib/marking-guide";

describe("marking guides", () => {
  it("reads one part on each line, however the marks are written", () => {
    expect(readGuide("Neat stitching = 5\n\nCorrect size: 10 marks\nLength 10 cm - 3 points\nFinished on time 2")).toEqual({
      guide: [{ label: "Neat stitching", points: 5 }, { label: "Correct size", points: 10 }, { label: "Length 10 cm", points: 3 }, { label: "Finished on time", points: 2 }],
    });
    expect(readGuide(" \n")).toEqual({ guide: [] });
    const { guide } = readGuide("A = 5\nB = 1") as { guide: { label: string; points: number }[] };
    expect(readGuide(guideText(guide))).toEqual({ guide });
  });
  it("says which line is wrong", () => {
    expect(readGuide("Neat = 5\nCorrect size")).toEqual({ error: expect.stringContaining("Correct size") });
    expect(readGuide("Neat = 0")).toHaveProperty("error");
    expect(readGuide(Array(13).fill("A = 1").join("\n"))).toHaveProperty("error");
  });
  it("adds up the parts, each within its own marks", () => {
    const guide = [{ label: "A", points: 5 }, { label: "B", points: 10 }];
    expect(readParts(guide, ["4.5", "0"])).toEqual({ parts: [4.5, 0], score: 4.5 });
    expect(readParts(guide, ["6", "1"])).toHaveProperty("error");
    expect(readParts(guide, ["4", undefined])).toEqual({ error: 'Enter the marks for "B".' });
    expect(asGuide(null)).toBeNull();
    expect(asGuide([{ label: 1 }])).toBeNull();
  });
});
