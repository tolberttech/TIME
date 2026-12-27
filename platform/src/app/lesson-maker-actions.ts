"use server";

// Generates lessons for a class with Grandpa AI and saves each as a draft. Called one lesson at a time,
// so every finished lesson is kept even if a later one fails.
import { revalidatePath } from "next/cache";
import { firstProblem } from "@/lib/action-helpers";
import { askGrandpa, type ChatMessage } from "@/lib/assistant";
import { reportRefusal } from "@/lib/assistant-alert";
import { takeQuestion } from "@/lib/assistant-share";
import { audit } from "@/lib/audit";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { LESSONS_AT_ONCE, lessonMessages, makerSchema, planMessages, readLesson, readTitles } from "@/lib/lesson-maker";

const SAID = {
  off: "Grandpa AI is not set up yet. Ask a system administrator.",
  limit: "You have asked Grandpa AI many questions in a short time. Wait ten minutes, then generate the rest.",
  busy: "Many people are asking Grandpa AI right now. Try again in a minute.",
  account: "Grandpa AI is not answering TIME's questions right now. You did nothing wrong: the administrators have been told. You can write the lesson yourself in the meantime.",
  unavailable: "Grandpa AI could not answer just now. Try again in a few minutes, or write the lesson yourself.",
  unclear: "Grandpa AI's answer could not be used. Say the topic another way and try again.",
} as const;
type Failed = { error: string };

async function ask(userId: string, messages: ChatMessage[], maxTokens: number): Promise<{ raw: string } | Failed> {
  if (!process.env.GRANDPA_API_KEY) return { error: SAID.off };
  if (!(await takeQuestion(userId))) return { error: SAID.limit };
  const got = await askGrandpa(messages, { maxTokens, maxChars: 20_000, seconds: 50 });
  if ("raw" in got) return { raw: got.raw };
  await reportRefusal(got);
  return { error: SAID[got.reason] };
}

export async function planLessonsAction(input: unknown, count: number): Promise<{ titles: string[] } | Failed> {
  const parsed = makerSchema.safeParse(input);
  if (!parsed.success) return { error: firstProblem(parsed.error) };
  const { user, cls } = await requireClassStaff(parsed.data.classId, "content.edit");
  const many = Math.min(LESSONS_AT_ONCE, Math.max(2, Math.floor(Number(count)) || 2));
  const got = await ask(user.id, planMessages(parsed.data, cls.course.title, many), 300);
  if ("error" in got) return got;
  const titles = readTitles(got.raw, many);
  return titles ? { titles } : { error: SAID.unclear };
}

export async function generateLessonAction(input: unknown, moduleTitle: string, title: string | null, others: string[]): Promise<{ id: string; title: string; cut: boolean } | Failed> {
  const parsed = makerSchema.safeParse(input);
  if (!parsed.success) return { error: firstProblem(parsed.error) };
  const d = parsed.data;
  const { user, cls } = await requireClassStaff(d.classId, "content.edit");
  const inModule = String(moduleTitle ?? "").trim().slice(0, 120);
  if (!inModule) return { error: "Choose a module, or name a new one." };
  const named = typeof title === "string" && title.trim() ? title.trim().slice(0, 140) : null;
  const rest = (Array.isArray(others) ? others : []).map((o) => String(o).slice(0, 140)).slice(0, LESSONS_AT_ONCE);

  const got = await ask(user.id, lessonMessages(d, cls.course.title, named, rest), 1400);
  if ("error" in got) return got;
  const lesson = readLesson(got.raw, named, d.topic);
  if (!lesson) return { error: SAID.unclear };

  // A new module is made only once there is a lesson to put in it.
  const mod = (await prisma.module.findFirst({ where: { courseId: cls.courseId, title: { equals: inModule, mode: "insensitive" } } }))
    ?? (await prisma.module.create({ data: { courseId: cls.courseId, title: inModule, sort: await prisma.module.count({ where: { courseId: cls.courseId } }) } }));
  const sort = await prisma.lesson.count({ where: { moduleId: mod.id } });
  const made = await prisma.lesson.create({ data: { moduleId: mod.id, title: lesson.title, body: lesson.body, kind: d.kind, minutes: Number(d.minutes), sort } });
  await audit({ actor: user, action: "content.lesson_created", summary: `${user.name} generated the lesson "${lesson.title}" in ${cls.course.title} with Grandpa AI (saved as a draft)`, entityType: "lesson", entityId: made.id });
  revalidatePath(`/teach/${d.classId}/content`);
  return { id: made.id, title: lesson.title, cut: lesson.cut };
}
