// Reads a list of questions pasted from a document, the way teachers write them:
//
//   1. Which book records cash? (2 marks)      2. Cash is an asset.      3. Name the record of all accounts.
//   A) The ledger                              Answer: True              Answer: ledger; the ledger
//   B) The cash book
//   Answer: B
//
// Numbers may be missing if questions are separated by an empty line or an answer. A star marks a right answer
// too, and the answers may come together at the end ("Answers: 1. B 2. True"). Used in the browser to show what
// was understood, and again on the server.
import { normaliseAnswer } from "./grading";
import type { QuestionData } from "./question-form";

export type Listed = { question: QuestionData; points: number | null; reason: string } | { problem: string; about: string };
export const LIST_MAX = 50;
export const LIST_LENGTH = 40_000;

type Draft = { no: number | null; text: string; options: string[]; star: number | null; inline: boolean; answer: string; reason: string; last: "text" | "option" | "reason" | "answer" };

const NUMBERED = /^(?:q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*[.):]\s*(\S.*)$/i;
const OPTION = /^[([]?([a-h])\s*([.)\]:])\s*(\S.*)$/i;
const ANSWER = /^(?:the\s+)?(?:correct\s+)?ans(?:wers?)?(?:\s+is)?\s*[:=.\u2013-]\s*(\S.*)$/i;
const KEY = /^(?:correct\s+)?answers?(?:\s+(?:key|sheet))?\s*[:.]?$|^(?:correct\s+)?answers?(?:\s+key)?\s*[:.]?\s*(?=\d{1,3}\s*[.):\u2013-]?\s*(?:[a-h]|true|false)\b)/i;
const WHY = /^(?:why|reason|explanation|because)\s*[:=\u2013-]\s*(\S.*)$/i;
const MARKS = /\s*[([]\s*(\d{1,3})\s*(?:marks?|points?|pts?)\s*[)\]]\s*\.?$/i;
const TRUTH = /^(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[:.?\u2013-]*\s*/i;
const TRUTH_END = /\s*[([]?\s*(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[)\]]?\s*[?.]?$/i;

// "A) one  B) two  C) three" on one line. Only letters that follow on, written the same way, start a new answer.
function split(line: string): string[] {
  const parts: string[] = [];
  let rest = line;
  for (;;) {
    const m = OPTION.exec(rest);
    if (!m) break;
    const next = String.fromCharCode(m[1].charCodeAt(0) + 1), close = `\\${m[2]}`;
    const cut = new RegExp(`\\s[([]?${next}\\s*${close}\\s*\\S`).exec(rest);
    if (!cut) break;
    parts.push(rest.slice(0, cut.index).trim());
    rest = rest.slice(cut.index).trim();
  }
  return [...parts, rest];
}

export function readList(text: string): Listed[] {
  const lines = text.slice(0, LIST_LENGTH).replace(/\r/g, "").replace(/[^\S\n]+/g, " ").split("\n").map((l) => l.replace(/^[\u2022\u00b7\u25cf]\s*/, "").trim());
  const drafts: Draft[] = [], key = new Map<number, string>();
  let now: Draft | null = null, blank = false;
  const start = (no: number | null, t: string) => { now = { no, text: t, options: [], star: null, inline: false, answer: "", reason: "", last: "text" }; drafts.push(now); };
  const option = (d: Draft, raw: string) => {
    const star = /^\*\s*|\s*\*$|\s*\((?:correct|right)\)$/i;
    if (star.test(raw)) d.star = d.options.length;
    d.options.push(raw.replace(star, "").trim());
    d.last = "option";
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) { blank = true; continue; }
    // The answers to all of them, together at the end.
    const head = KEY.exec(line);
    if (head && drafts.length > 0) {
      const all = [line.slice(head[0].length), ...lines.slice(i + 1)].join("\n");
      const found = [...all.matchAll(/(\d{1,3})\s*[.):\u2013-]?\s*\(?(true|false|[a-h])\b/gi)];
      if (found.length) { for (const m of found) key.set(Number(m[1]), m[2]); break; }
    }
    const d = now as Draft | null;
    const starred = /^\*\s*(?=[([]?[a-h]\s*[.)\]:])/i.test(line);
    const opt = d ? OPTION.exec(starred ? line.replace(/^\*\s*/, "") : line) : null;
    const answer = ANSWER.exec(line), why = WHY.exec(line), numbered = NUMBERED.exec(line);
    if (d && opt) {
      const next = lines.slice(i + 1).find(Boolean) ?? "";
      const own = OPTION.exec(next)?.[1].toLowerCase() === String.fromCharCode(opt[1].toLowerCase().charCodeAt(0) + 1);
      // Choices share a line from the first one on, or not at all: "B. Vitamin C. pills" is one choice.
      const parts = own || (d.options.length > 0 && !d.inline) ? [opt[0]] : split(opt[0]);
      if (parts.length > 1) d.inline = true;
      for (const part of parts) option(d, `${starred ? "* " : ""}${OPTION.exec(part)?.[3] ?? part}`);
    } else if (d && answer) { d.answer = answer[1].trim(); d.last = "answer"; }
    else if (d && why) { d.reason = why[1].trim(); d.last = "reason"; }
    else if (numbered) start(Number(numbered[1]), numbered[2]);
    else if (!d || (d.last === "reason" ? blank : d.last === "answer" || (blank && d.options.length > 0))) start(null, line);
    else if (d.last === "option") d.options[d.options.length - 1] += ` ${line}`;
    else if (d.last === "reason") d.reason += ` ${line}`;
    else d.text += `\n${line}`;
    blank = false;
  }
  return drafts.map((d, i) => read(d, d.answer || key.get(d.no ?? i + 1) || ""));
}

function read(d: Draft, answer: string): Listed {
  const marks = MARKS.exec(d.text);
  let text = d.text.replace(MARKS, "").trim();
  const bad = (problem: string): Listed => ({ problem, about: text.slice(0, 80) });
  const points = marks ? Number(marks[1]) : null;
  if (points !== null && (points < 1 || points > 100)) return bad("A question is worth 1 to 100 marks.");
  if (d.reason.length > 600) return bad("Keep the explanation under 600 characters.");
  const done = (q: Omit<QuestionData, "text">): Listed => !text ? bad("Write the question.") : text.length > 1000 ? bad("Keep the question under 1000 characters.") : { question: { text, ...q }, points, reason: d.reason };
  const same = (a: string, b: string) => normaliseAnswer(a) === normaliseAnswer(b);
  const truth = (a: string) => (/^t(?:rue)?\.?$/i.test(a) ? 0 : /^f(?:alse)?\.?$/i.test(a) ? 1 : -1);

  if (d.options.length) {
    if (d.options.length < 2) return bad("Give at least two answers to choose from.");
    if (d.options.length > 6) return bad("Give at most six answers to choose from.");
    if (d.options.some((o) => !o || o.length > 300)) return bad("Keep each answer between 1 and 300 characters.");
    const letter = /^\(?([a-h])\s*(?:[.)]|$)/i.exec(answer);
    let right = answer ? d.options.findIndex((o) => same(o, answer)) : d.star ?? -1;
    if (right < 0 && letter) right = letter[1].toLowerCase().charCodeAt(0) - 97;
    if (right < 0) return bad(answer ? `The answer "${answer.slice(0, 40)}" is not one of its choices.` : "Say which answer is right, for example: Answer: B");
    if (right >= d.options.length) return bad(`The answer ${answer.slice(0, 10)} is not one of its choices.`);
    if (d.options.length === 2 && same(d.options[0], "true") && same(d.options[1], "false")) return done({ type: "TRUE_FALSE", options: ["True", "False"], correctIndex: right, accepted: [] });
    return done({ type: "CHOICE", options: d.options, correctIndex: right, accepted: [] });
  }
  if (!answer) return bad("Its answer is missing. Add a line below it, for example: Answer: True");
  if (truth(answer) >= 0) {
    text = text.replace(TRUTH, "").replace(TRUTH_END, "").trim();
    return done({ type: "TRUE_FALSE", options: ["True", "False"], correctIndex: truth(answer), accepted: [] });
  }
  if (/^[a-h][.)]?$/i.test(answer)) return bad("Its choices are missing. Write each on its own line, starting with A), B), C).");
  const accepted = answer.split(/\s*;\s*|\s+\/\s+/).map((x) => x.trim()).filter(Boolean).filter((x, i, all) => all.findIndex((y) => same(y, x)) === i);
  if (accepted.length > 10) return bad("Give at most ten accepted answers.");
  if (!accepted.length || accepted.some((x) => normaliseAnswer(x) === "" || x.length > 200)) return bad("Each accepted answer needs at least one letter or number, and at most 200 characters.");
  return done({ type: "SHORT", options: [], correctIndex: -1, accepted });
}

// What to save, or the first thing to put right.
export function readyList(text: string, most: number): { list: { question: QuestionData; points: number | null; reason: string }[] } | { error: string } {
  if (text.length > LIST_LENGTH) return { error: "That is too much text at once. Paste fewer questions." };
  const all = readList(text);
  if (!all.length) return { error: "Paste your questions first." };
  if (all.length > most) return { error: `You can add up to ${most} ${most === 1 ? "question" : "questions"} here. This list has ${all.length}.` };
  const list = [];
  for (const [i, q] of all.entries()) {
    if ("problem" in q) return { error: `Question ${i + 1} (${q.about}): ${q.problem}` };
    list.push(q);
  }
  return { list };
}
