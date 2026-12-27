import { describe, expect, it } from "vitest";
import { applyMark, parseLesson, type Mark } from "../../src/lib/lesson-text";

const press = (text: string, chosen: string, mark: Mark) => {
  const at = text.indexOf(chosen), c = applyMark(text, at, at + chosen.length, mark);
  return text.slice(0, c.from) + c.insert + text.slice(c.to);
};

describe("the buttons above the lesson box", () => {
  it("marks whole lines, changes one kind to another, and takes the marks away again", () => {
    const list = "Intro\n\nMouse\nKeyboard\n\nEnd";
    const steps = press(list, "ouse\nKey", "steps");
    expect(steps).toBe("Intro\n\n1. Mouse\n2. Keyboard\n\nEnd");
    expect(press(steps, "1. Mouse\n2. Keyboard", "bullets")).toBe("Intro\n\n- Mouse\n- Keyboard\n\nEnd");
    expect(press(steps, "1. Mouse\n2. Keyboard", "steps")).toBe(list);
    expect(press("Intro", "Intro", "heading")).toBe("# Intro");
    expect(press("# Intro", "Intro", "subheading")).toBe("## Intro");
  });
  it("makes words bold, line by line, and back", () => {
    expect(press("Save your work", "Save", "bold")).toBe("**Save** your work");
    const lines = press("- one\n- two ", "- one\n- two ", "bold");
    expect(lines).toBe("- **one**\n- **two** ");
    expect(press(lines, lines, "bold")).toBe("- one\n- two ");
    expect(press("", "", "bold")).toBe("**important words**");
    expect(parseLesson(lines)[0]).toMatchObject({ type: "list", items: [[{ bold: true }], [{ bold: true }]] });
  });
  it("starts a mark on an empty line", () => {
    expect(press("", "", "bullets")).toBe("- ");
    const c = applyMark("One\n", 4, 4, "steps");
    expect(c).toMatchObject({ from: 4, insert: "1. ", selectFrom: 7 });
  });
});
