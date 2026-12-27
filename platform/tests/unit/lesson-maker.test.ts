import { describe, expect, it } from "vitest";
import { lessonMessages, makerSchema, planMessages, readLesson, readTitles } from "../../src/lib/lesson-maker";

const input = makerSchema.parse({ classId: "c1", topic: "Parts of a computer", level: "beginner", kind: "ONLINE", minutes: "30", notes: "Use the library's laptops" });
const words = "A computer takes in information and works on it. ".repeat(6);

describe("generating lessons", () => {
  it("asks for what the lecturer chose, inside Grandpa AI's limits", () => {
    const m = lessonMessages(input, "Computer Literacy", "Hardware", ["Software"]);
    expect(m[1].content).toMatch(/Computer Literacy[\s\S]*Parts of a computer[\s\S]*library's laptops[\s\S]*Write the lesson: Hardware[\s\S]*Software/);
    expect(m[0].content).toContain("about 550 words");
    expect(lessonMessages({ ...input, kind: "PRACTICAL" }, "x", null, [])[0].content).toContain("stay safe");
    expect(planMessages(input, "x", 3)[0].content).toContain("exactly 3");
    expect([...m, ...planMessages(input, "x", 5)].every((x) => x.content.length < 7800)).toBe(true);
    expect(makerSchema.safeParse({ ...input, topic: " " }).success).toBe(false);
  });
  it("reads the titles however they are numbered, and only the right number of different ones", () => {
    expect(readTitles("Here are the titles:\n1. **Meet your computer**\n2) The keyboard\nLesson 3: The mouse", 3)).toEqual(["Meet your computer", "The keyboard", "The mouse"]);
    expect(readTitles("- One lesson\n- One lesson", 2)).toBeNull();
    expect(readTitles("I cannot help.", 2)).toBeNull();
  });
  it("reads a lesson, and notices one that was cut short or refused", () => {
    const whole = readLesson(`TITLE: **Meet your computer**\n\n# What you will learn\n${words}\nEND OF LESSON`, null, "t")!;
    expect(whole).toMatchObject({ title: "Meet your computer", cut: false });
    expect(whole.body.startsWith("# What you will learn")).toBe(true);
    expect(whole.body).not.toMatch(/END OF|TITLE/);
    expect(readLesson(`# Start\n${words}\nThis line is not fin`, "Planned title", "t")).toMatchObject({ title: "Planned title", cut: true, body: expect.not.stringContaining("not fin") });
    expect(readLesson(`I cannot write that lesson. ${words}\nEND OF LESSON`, null, "t")).toBeNull();
    expect(readLesson("TITLE: x\nEND OF LESSON", null, "t")).toBeNull();
  });
});
