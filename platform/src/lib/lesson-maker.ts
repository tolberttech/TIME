// Generating lessons with Grandpa AI: what is asked, and how the answer is read. The lecturer gives a
// topic; what comes back is always saved as a draft for them to check, never published by itself.
import { z } from "zod";
import { usableWords } from "./assistant-orders";
import type { ChatMessage } from "./assistant";

export const LESSONS_AT_ONCE = 5;
export const LEVELS = { beginner: "Beginners: no experience needed", middle: "Some experience", advanced: "Advanced" } as const;
// Minutes to study, and about how many words that is.
export const LENGTHS = { "15": 300, "30": 550, "45": 750 } as const;

export const makerSchema = z.object({
  classId: z.string().min(1).max(60),
  topic: z.string().trim().min(3, "Write what the lesson is about.").max(200, "Keep the topic under 200 letters."),
  level: z.enum(Object.keys(LEVELS) as [keyof typeof LEVELS]),
  kind: z.enum(["ONLINE", "PRACTICAL"]),
  minutes: z.enum(Object.keys(LENGTHS) as [keyof typeof LENGTHS]),
  notes: z.string().trim().max(1000, "Keep the notes under 1,000 letters.").default(""),
});
export type MakerInput = z.infer<typeof makerSchema>;

const END = "END OF LESSON";

const about = (d: MakerInput, course: string) =>
  `Course: ${course}\nTopic: ${d.topic}\nStudents: ${LEVELS[d.level]}${d.notes ? `\nThe lecturer also asks: ${d.notes}` : ""}`;

export function planMessages(d: MakerInput, course: string, count: number): ChatMessage[] {
  return [
    { role: "system", content: `You plan lessons for lecturers at TIME, a technical institute in Liberia. Answer with exactly ${count} lesson titles, one on each line, in the order they should be taught, with no numbers and nothing else. Each title is short and clear, and no lesson repeats another.` },
    { role: "user", content: about(d, course) },
  ];
}

export function readTitles(raw: string, count: number): string[] | null {
  const titles = raw.replace(/```\w*/g, "").split("\n")
    .map((l) => l.replace(/^\s*(?:lesson\s*\d+\s*[:.)-]\s*|\d+\s*[.):-]\s*|[-*•#]+\s*)+/i, "").replace(/\*\*|^["“]|["”]$/g, "").trim())
    // A line such as "Here are the titles:" is not one.
    .filter((l) => l.length >= 3 && !l.endsWith(":"))
    .map((l) => l.slice(0, 140));
  const different = [...new Map(titles.map((t) => [t.toLowerCase(), t])).values()].slice(0, count);
  return different.length === count ? different : null;
}

export function lessonMessages(d: MakerInput, course: string, title: string | null, others: string[]): ChatMessage[] {
  const practical = d.kind === "PRACTICAL";
  return [
    {
      role: "system",
      content: [
        "You write lessons for students at TIME, a technical institute in Liberia. You write to the student, in simple, correct English, with short sentences and examples from daily life in Liberia.",
        practical
          ? "This is a practical lesson, done by hand with a lecturer or facilitator. Write these parts, each with its own heading: what you will learn; what you need; stay safe (only if there is a danger); the steps, numbered; what your finished work should look like; check yourself."
          : "Write these parts, each with its own heading: what you will learn; the main points, one heading for each, explained with examples; an activity the student can do with only a notebook or a phone; check yourself, with 3 to 5 questions; words to remember.",
        `Write about ${LENGTHS[d.minutes]} words.`,
        "Start each heading with # and a space, each bullet with - and a space, and each step with 1. 2. 3. Put ** around the few words that matter most. Use no tables, links, pictures or other signs.",
        "Write only what is generally known and correct. If you are not sure of a fact, a number, a law or a price, leave it out. Do not invent sources, people or rules of TIME.",
        `The first line is TITLE: and the title of the lesson. The last line is ${END}.`,
      ].join("\n"),
    },
    { role: "user", content: `${about(d, course)}${title ? `\nWrite the lesson: ${title}` : ""}${others.length ? `\nThese lessons are taught separately, so do not cover them here: ${others.join("; ")}` : ""}` },
  ];
}

export type Written = { title: string; body: string; cut: boolean };

export function readLesson(raw: string, title: string | null, topic: string): Written | null {
  let text = raw.replace(/\r/g, "").replace(/^\s*```\w*\n?|```\s*$/g, "").trim();
  const at = text.search(new RegExp(`^\\W*${END}`, "im"));
  const cut = at < 0;
  if (!cut) text = text.slice(0, at);
  const first = /^\W*TITLE:\s*(.+)$/im.exec(text);
  const own = first?.[1].replace(/\*\*|^["“]|["”]$/g, "").trim();
  if (first) text = text.slice(0, first.index) + text.slice(first.index + first[0].length);
  // Stopped in the middle: the unfinished last line goes.
  if (cut) text = text.slice(0, Math.max(0, text.lastIndexOf("\n")));
  const body = usableWords(text);
  if (!body || body.length < 200) return null;
  return { title: (title || own || topic).slice(0, 140), body: body.slice(0, 20000), cut };
}
