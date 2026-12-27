// Writes the key points of a live class into the class chat once the class is over. Each person's own
// phone sends what they say while their microphone is on; only the text is kept, and it is deleted when
// the key points are written.
import { randomUUID } from "node:crypto";
import { askGrandpa, type GrandpaResult } from "@/lib/assistant";
import { audit } from "@/lib/audit";
import { CALL_HOURS } from "@/lib/call-rules";
import { announceChat } from "@/lib/class-chat";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { livekitKeys } from "@/lib/livekit";
import { isNothing, JOIN_RULES, NOTES_RULES, NOTES_TRIES, notesMessage, partsOf, scriptOf, WORDS_DAYS, type Word } from "@/lib/notes-rules";

export const notesPossible = () => Boolean(livekitKeys() && process.env.GRANDPA_API_KEY);
const wait = (ms: number) => new Promise((r) => { setTimeout(r, ms); });

// What the lecturer puts on the board belongs in the key points too.
export async function noteBoard(callId: string, userId: string, kind: "WROTE" | "LESSON", text: string) {
  if (!text || !notesPossible()) return;
  await prisma.classCallWord.create({ data: { id: randomUUID(), callId, userId, kind, text } });
}

async function pointsFrom(lines: string[]): Promise<{ points: string | null; cost: number } | null> {
  let cost = 0;
  const ask = async (rules: string, text: string) => {
    let got: GrandpaResult = await askGrandpa([{ role: "system", content: rules }, { role: "user", content: text }], { maxTokens: 700, maxChars: 2500, seconds: 45 });
    if ("reason" in got) { await wait(4000); got = await askGrandpa([{ role: "system", content: rules }, { role: "user", content: text }], { maxTokens: 700, maxChars: 2500, seconds: 45 }); }
    if ("reason" in got) return null;
    cost += got.cost;
    return isNothing(got.answer) ? "" : got.answer;
  };
  let parts = partsOf(lines), rules = NOTES_RULES;
  for (;;) {
    const answers: (string | null)[] = [];
    // A few at a time: Grandpa AI takes 20 requests a minute.
    for (let i = 0; i < parts.length; i += 3) answers.push(...(await Promise.all(parts.slice(i, i + 3).map((p) => ask(rules, p)))));
    if (answers.some((a) => a === null)) return null;
    const said = answers.filter(Boolean) as string[];
    if (said.length <= 1) return { points: said[0] ?? null, cost };
    parts = partsOf(said);
    rules = JOIN_RULES;
  }
}

// Writes and posts the key points of one class that is over. Safe to call twice: only one call does the work.
export async function writeNotes(callId: string) {
  const now = new Date();
  const mine = await prisma.classCall.updateMany({
    where: { id: callId, classId: { not: null }, notesDoneAt: null, notesTries: { lt: NOTES_TRIES }, OR: [{ notesTriedAt: null }, { notesTriedAt: { lt: new Date(now.getTime() - 5 * 60_000) } }] },
    data: { notesTriedAt: now, notesTries: { increment: 1 } },
  });
  if (!mine.count) return;
  // The last words are still on their way from the phones.
  await wait(4000);
  for (let i = 0; i < 10 && (await prisma.classCallWord.count({ where: { callId, text: null, createdAt: { gt: new Date(Date.now() - 60_000) } } })); i++) await wait(2000);

  const call = await prisma.classCall.findUnique({
    where: { id: callId },
    include: { class: { include: { course: { select: { title: true } }, staff: { select: { userId: true } } } }, startedBy: { select: { id: true, name: true } }, words: { orderBy: { at: "asc" } } },
  });
  if (!call?.class) return;
  const staff = new Set([...call.class.staff.map((s) => s.userId), ...(call.startedById ? [call.startedById] : [])]);
  const words: Word[] = call.words.filter((w) => w.text).map((w) => ({ kind: w.kind, text: w.text!, staff: staff.has(w.userId) }));
  const spoken = words.some((w) => w.kind === "SAID"), wanted = spoken || (call.notes && words.length > 0);
  const done = () => prisma.$transaction([
    prisma.classCallWord.deleteMany({ where: { callId } }),
    prisma.classCall.update({ where: { id: callId }, data: { notesDoneAt: new Date() } }),
  ]);
  if (!wanted || !call.startedBy) return void (await done());

  const got = spoken ? await pointsFrom(scriptOf(words)) : null;
  // Grandpa AI could not answer: the next person to open the class starts another try, and the last one uses the board alone.
  if (spoken && !got && call.notesTries < NOTES_TRIES) return;
  if (got?.cost) await prisma.classCall.update({ where: { id: callId }, data: { notesCost: { increment: got.cost } } });
  const board = [...new Set(words.filter((w) => w.kind !== "SAID").map((w) => `• ${w.kind === "LESSON" ? `Lesson: ${w.text}` : w.text}`))].join("\n");
  const points = got?.points || board;
  if (!points) return void (await done());

  const said = call.words.filter((w) => w.kind === "SAID" && w.text);
  const last = Math.max(...call.words.map((w) => w.at.getTime() + w.seconds * 1000));
  const end = call.endedAt?.getTime() ?? last;
  const body = notesMessage({ course: call.class.course.title, day: formatDate(call.startedAt), minutes: Math.max(1, Math.round((end - call.startedAt.getTime()) / 60_000)), points, ai: Boolean(got?.points) });
  // Posted for the person who held the class, who can correct or remove it.
  await prisma.$transaction([
    prisma.classChatMessage.create({ data: { classId: call.class.id, authorId: call.startedBy.id, body } }),
    prisma.classCallWord.deleteMany({ where: { callId } }),
    prisma.classCall.update({ where: { id: callId }, data: { notesDoneAt: new Date() } }),
  ]);
  await announceChat(call.class.id, call.startedBy.id, call.startedBy.name, "📝 Key points of our live class");
  const { notesCost } = await prisma.classCall.findUniqueOrThrow({ where: { id: callId }, select: { notesCost: true } });
  const minutes = Math.round(said.reduce((sum, w) => sum + w.seconds, 0) / 60);
  await audit({ actor: null, action: "class_call.key_points", summary: `Key points of a live class in ${call.class.course.title} were posted in the class chat (${minutes} minutes of speech, US$${notesCost.toFixed(2)} of Grandpa AI credit)`, entityType: "class", entityId: call.class.id });
}

// For when the work was cut short, or everyone lost their connection and nobody ended the class: done
// when someone next opens the class. Old words are deleted in any case.
export async function tidyNotes(classId: string) {
  if (!notesPossible()) return;
  const ago = (ms: number) => new Date(Date.now() - ms);
  await prisma.classCallWord.deleteMany({ where: { createdAt: { lt: ago(WORDS_DAYS * 86_400_000) } } });
  const left = await prisma.classCall.findFirst({
    where: { classId, notesDoneAt: null, notesTries: { lt: NOTES_TRIES }, startedAt: { gt: ago(WORDS_DAYS * 86_400_000) }, OR: [{ endedAt: { lt: ago(60_000) } }, { startedAt: { lt: ago(CALL_HOURS * 3_600_000) } }] },
    select: { id: true },
  });
  if (left) await writeNotes(left.id);
}
