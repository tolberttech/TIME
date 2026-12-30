"use server";

import { back } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { requireClassStaff, requireEnrolment } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { isCorrect } from "@/lib/grading";
import { PRACTICE_MAX, rightAnswer } from "@/lib/practice";
import { readQuestion } from "@/lib/question-form";
import { readyList } from "@/lib/question-list";

// The lecturer's lesson, checked to belong to this class's course.
async function staffLesson(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const lessonId = String(form.get("lessonId") ?? "");
  const { user, cls } = await requireClassStaff(classId, "content.edit");
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, module: { courseId: cls.courseId } } });
  if (!lesson) back(`/teach/${classId}/content`, "error", "That lesson no longer exists.");
  return { user, cls, lesson, page: `/teach/${classId}/content/${lessonId}/practice` };
}
// A changed lesson is read again by academic leadership.
const changed = (lessonId: string) => prisma.lesson.update({ where: { id: lessonId }, data: { checkedAt: null } });

// Adds a practice question, or saves changes to one.
export async function savePracticeAction(form: FormData) {
  const { user, cls, lesson, page } = await staffLesson(form);
  const id = String(form.get("questionId") ?? "");
  const again = id ? `${page}?edit=${encodeURIComponent(id)}` : page;
  const read = readQuestion(form);
  if ("error" in read) back(again, "error", read.error);
  const reason = String(form.get("reason") ?? "").trim();
  if (reason.length > 600) back(again, "error", "Keep the explanation under 600 characters.");
  const data = { ...read.question, reason };
  if (id) {
    const before = await prisma.practiceQuestion.findFirst({ where: { id, lessonId: lesson.id } });
    if (!before) back(page, "error", "That question is no longer there.");
    // Earlier answers say nothing about a question whose answers are now different.
    const same = (q: typeof data) => JSON.stringify([q.type, q.options, q.correctIndex, q.accepted]);
    await prisma.$transaction([
      prisma.practiceQuestion.update({ where: { id }, data }),
      ...(same(before) === same(data) ? [] : [prisma.practiceAnswer.deleteMany({ where: { questionId: id } })]),
    ]);
  } else {
    const last = await prisma.practiceQuestion.aggregate({ where: { lessonId: lesson.id }, _count: true, _max: { sort: true } });
    if (last._count >= PRACTICE_MAX) back(page, "error", `A lesson can have up to ${PRACTICE_MAX} practice questions.`);
    await prisma.practiceQuestion.create({ data: { ...data, lessonId: lesson.id, sort: (last._max.sort ?? -1) + 1 } });
  }
  await changed(lesson.id);
  await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} ${id ? "changed" : "added"} a practice question in the lesson "${lesson.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(page, "ok", `${id ? "Question changed." : "Question added."}${lesson.status === "PUBLISHED" ? " Students can see it now." : " Students see it when you publish the lesson."}`);
}

// Adds a list of practice questions, pasted from a document.
export async function addPracticeListAction(form: FormData) {
  const { user, cls, lesson, page } = await staffLesson(form);
  const last = await prisma.practiceQuestion.aggregate({ where: { lessonId: lesson.id }, _count: true, _max: { sort: true } });
  const room = PRACTICE_MAX - last._count;
  if (room < 1) back(page, "error", `A lesson can have up to ${PRACTICE_MAX} practice questions.`);
  const read = readyList(String(form.get("list") ?? ""), room);
  if ("error" in read) back(page, "error", read.error);
  await prisma.practiceQuestion.createMany({ data: read.list.map((q, i) => ({ ...q.question, reason: q.reason, lessonId: lesson.id, sort: (last._max.sort ?? -1) + 1 + i })) });
  await changed(lesson.id);
  const what = read.list.length === 1 ? "1 question" : `${read.list.length} questions`;
  await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} added ${what} for practice to the lesson "${lesson.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(page, "ok", `${what} added.${lesson.status === "PUBLISHED" ? " Students can see them now." : " Students see them when you publish the lesson."}`);
}

export async function deletePracticeAction(form: FormData) {
  const { user, cls, lesson, page } = await staffLesson(form);
  const gone = await prisma.practiceQuestion.deleteMany({ where: { id: String(form.get("questionId") ?? ""), lessonId: lesson.id } });
  if (!gone.count) back(page, "error", "That question is no longer there.");
  await changed(lesson.id);
  await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} removed a practice question from the lesson "${lesson.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(page, "ok", "Question removed.");
}

export type Checked = { right: boolean; answer: string; reason: string };

// A student answers one practice question and learns the right answer. Nothing here touches a grade.
export async function checkPracticeAction(classId: string, questionId: string, answer: string): Promise<Checked | { error: string }> {
  const { enrolment, cls } = await requireEnrolment(String(classId));
  const given = String(answer ?? "").slice(0, 200);
  if (!given.trim()) return { error: "Choose or type an answer first." };
  const q = await prisma.practiceQuestion.findFirst({ where: { id: String(questionId), lesson: { status: "PUBLISHED", module: { courseId: cls.courseId } } } });
  if (!q) return { error: "This question has changed. Open the lesson again." };
  const right = isCorrect({ ...q, points: 1 }, given);
  await prisma.practiceAnswer.upsert({
    where: { questionId_enrolmentId: { questionId: q.id, enrolmentId: enrolment.id } },
    create: { questionId: q.id, enrolmentId: enrolment.id, firstRight: right, right },
    update: { tries: { increment: 1 }, answeredAt: new Date(), ...(right ? { right: true } : {}) },
  });
  return { right, answer: rightAnswer(q), reason: q.reason };
}
