// Reads the question form (components/question-fields.tsx), used for quizzes and for practice questions.
import { z } from "zod";
import { normaliseAnswer } from "./grading";

const lines = (v: string) => v.split("\n").map((o) => o.trim()).filter(Boolean);
const words = z.string({ error: "Write the question." }).trim().min(1, "Write the question.").max(1000, "Keep this under 1000 characters.");
const schema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("CHOICE"), text: words,
    options: z.string().transform(lines).pipe(z.array(z.string().max(300, "Keep each answer under 300 characters.")).min(2, "Give at least two answers, one per line.").max(6, "Give at most six answers.")),
    correct: z.coerce.number({ error: "Say which answer is correct." }).int().min(1, "Say which answer is correct."),
  }),
  z.object({ type: z.literal("TRUE_FALSE"), text: words, truth: z.enum(["TRUE", "FALSE"], "Say whether the statement is true or false.") }),
  z.object({
    type: z.literal("SHORT"), text: words,
    accepted: z.string().transform(lines).pipe(z.array(z.string().max(200, "Keep each accepted answer under 200 characters.")).min(1, "Give at least one accepted answer.").max(10, "Give at most ten accepted answers.")),
  }),
], { error: "Choose the kind of question." });

export type QuestionData = { text: string; type: "CHOICE" | "TRUE_FALSE" | "SHORT"; options: string[]; correctIndex: number; accepted: string[] };

export function readQuestion(form: FormData): { question: QuestionData } | { error: string } {
  const value = (key: string) => { const v = form.get(key); return typeof v === "string" && v.trim() !== "" ? v : undefined; };
  const parsed = schema.safeParse({ type: value("type") ?? "CHOICE", text: value("text"), options: form.get("options") ?? "", correct: value("correct"), truth: value("truth"), accepted: form.get("accepted") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  if (d.type === "CHOICE") {
    if (d.correct > d.options.length) return { error: `The correct answer must be a number from 1 to ${d.options.length}.` };
    return { question: { type: "CHOICE", text: d.text, options: d.options, correctIndex: d.correct - 1, accepted: [] } };
  }
  if (d.type === "TRUE_FALSE") return { question: { type: "TRUE_FALSE", text: d.text, options: ["True", "False"], correctIndex: d.truth === "TRUE" ? 0 : 1, accepted: [] } };
  // Two accepted answers that read the same once capitals and punctuation are ignored are one answer.
  const accepted = d.accepted.filter((x, i, all) => all.findIndex((y) => normaliseAnswer(y) === normaliseAnswer(x)) === i);
  if (accepted.some((x) => normaliseAnswer(x) === "")) return { error: "Each accepted answer needs at least one letter or number." };
  return { question: { type: "SHORT", text: d.text, options: [], correctIndex: -1, accepted } };
}
