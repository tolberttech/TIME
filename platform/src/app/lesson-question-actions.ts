"use server";

import { z } from "zod";
import { back, firstProblem } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { requireClassStaff, requireEnrolment } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { classStaffIds, notify } from "@/lib/notify";

const DAY = 86_400_000, A_DAY = 10;
const words = (what: string) => z.string().trim().min(3, `Write your ${what}.`).max(1500, `Keep your ${what} under 1,500 characters.`);

// A student says what they do not understand in a lesson.
export async function askLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const { user, enrolment, cls } = await requireEnrolment(classId);
  const lesson = await prisma.lesson.findFirst({ where: { id: String(form.get("lessonId") ?? ""), status: "PUBLISHED", module: { courseId: cls.courseId } } });
  if (!lesson) back(`/learn/${classId}`, "error", "That lesson is not available.");
  const page = `/learn/${classId}/${lesson.id}`;
  if (enrolment.status !== "ACTIVE") back(page, "error", "You have finished this class. Use Messages to write to your lecturer.");
  const text = words("question").safeParse(form.get("text"));
  if (!text.success) back(page, "error", firstProblem(text.error));
  if ((await prisma.lessonQuestion.count({ where: { enrolmentId: enrolment.id, createdAt: { gte: new Date(Date.now() - DAY) } } })) >= A_DAY) back(page, "error", "You have asked many questions today. Please continue tomorrow.");
  await prisma.lessonQuestion.create({ data: { lessonId: lesson.id, enrolmentId: enrolment.id, text: text.data } });
  await notify(await classStaffIds(classId, "LECTURER"), { title: `Question about ${lesson.title}`, body: `${user.name}: ${text.data}`, href: `/teach/${classId}/questions` });
  back(page, "ok", "Your question is with your lecturer. The answer will appear on this page, and you will be notified.");
}

// Staff answer. Shared answers help the whole class, and never say who asked.
export async function answerLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const { user, cls } = await requireClassStaff(classId, "questions.answer");
  const page = `/teach/${classId}/questions`;
  const q = await prisma.lessonQuestion.findFirst({ where: { id: String(form.get("questionId") ?? ""), enrolment: { classId } }, include: { lesson: true, enrolment: true } });
  if (!q) back(page, "error", "That question is no longer there.");
  const answer = words("answer").safeParse(form.get("answer"));
  if (!answer.success) back(page, "error", firstProblem(answer.error));
  await prisma.lessonQuestion.update({ where: { id: q.id }, data: { answer: answer.data, shared: form.get("shared") === "yes", answeredById: user.id, answeredAt: new Date() } });
  await notify(q.enrolment.userId, { title: q.answer ? "The answer to your question was changed" : "Your question was answered", body: `${q.lesson.title}: ${answer.data}`, href: `/learn/${classId}/${q.lessonId}#asked` });
  await audit({ actor: user, action: "lesson.question_answered", summary: `${user.name} answered a student's question about "${q.lesson.title}" in ${cls.course.title}`, entityType: "lesson", entityId: q.lessonId });
  back(page, "ok", "Your answer was sent to the student.");
}
