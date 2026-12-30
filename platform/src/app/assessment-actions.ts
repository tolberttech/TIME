"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { back, firstProblem } from "@/lib/action-helpers";
import { classLabel } from "@/lib/academics";
import { audit } from "@/lib/audit";
import { classAccess } from "@/lib/class-access";
import { dueFor, isOver } from "@/lib/due";
import { formatDateTime } from "@/lib/format";
import { prisma } from "@/lib/db";
import { accessProblem, feeStatusOf } from "@/lib/fees-data";
import { CATEGORY_LABEL, computeMarks, isLate, missingParts, scoreQuiz } from "@/lib/grading";
import { Prisma } from "@/generated/prisma/client";
import { fileIds, FILES_PER_WORK } from "@/lib/lesson-media";
import { asGuide, readGuide, readParts, total } from "@/lib/marking-guide";
import { classMemberIds, notify } from "@/lib/notify";
import { classCan } from "@/lib/permissions";
import { readQuestion } from "@/lib/question-form";
import { LIST_MAX, readyList } from "@/lib/question-list";
import { requireUser } from "@/lib/session";

const value = (form: FormData, key: string) => { const v = form.get(key); return typeof v === "string" && v.trim() !== "" ? v : undefined; };
const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Keep this under ${max} characters.`);
const link = z.string().trim().max(500, "That link is too long.").refine((v) => { try { return new URL(v).protocol === "https:"; } catch { return false; } }, "Enter a full link that starts with https://");

// Staff actions check again that the person teaches this class.
async function requireMarker(classId: string) {
  const user = await requireUser();
  const access = await classAccess(user, classId);
  const cls = access ? await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } }) : null;
  if (!access || !cls || !classCan(access, "assessments.manage")) back("/dashboard", "error", "You do not teach that class, or your role does not allow that.");
  return { user, cls };
}

// Marks cannot change while results are waiting for approval, or after a student's result is published.
async function lockReason(classId: string, enrolmentId?: string): Promise<string | null> {
  const results = await prisma.result.findMany({ where: { enrolment: { classId } }, select: { enrolmentId: true, status: true } });
  if (results.some((r) => r.status === "IN_REVIEW")) return "Results for this class are waiting for approval, so marks are locked. Take the results back first.";
  if (enrolmentId && results.some((r) => r.enrolmentId === enrolmentId && r.status === "PUBLISHED")) return "This student's result is published. It can change only after an approved appeal.";
  return null;
}

// ---- Setting assessments ----

const assessmentSchema = z.object({
  title: text(140, "Give the assessment a title."),
  category: z.enum(["CONTINUOUS", "ASSIGNMENT", "MIDTERM", "FINAL"], "Choose which part of the grade this counts toward."),
  kind: z.enum(["WRITTEN", "QUIZ", "OFFLINE"], "Choose how students take it."),
  instructions: text(4000, "Write the instructions."),
  maxScore: z.coerce.number().int("Marks must be a whole number.").min(1, "Marks must be at least 1.").max(1000, "That is too many marks.").optional(),
  dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose a valid due date and time.").transform((v) => new Date(`${v}:00Z`)).optional(),
  timeLimitMinutes: z.coerce.number().int("Minutes must be a whole number.").min(1, "The time limit must be at least 1 minute.").max(300, "The time limit is too long.").optional(),
});

export async function createAssessmentAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/assessments`;
  const { user, cls } = await requireMarker(classId);
  const parsed = assessmentSchema.safeParse({
    title: value(form, "title"), category: value(form, "category"), kind: value(form, "kind"), instructions: value(form, "instructions"),
    maxScore: value(form, "maxScore"), dueAt: value(form, "dueAt"), timeLimitMinutes: value(form, "timeLimitMinutes"),
  });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const d = parsed.data;
  // A quiz's marks are the sum of its questions, so it starts at zero.
  if (d.kind !== "QUIZ" && !d.maxScore) back(returnTo, "error", "Enter the marks this assessment is out of.");
  const a = await prisma.assessment.create({
    data: {
      classId, title: d.title, category: d.category, kind: d.kind, instructions: d.instructions,
      maxScore: d.kind === "QUIZ" ? 0 : d.maxScore!, dueAt: d.dueAt ?? null, timeLimitMinutes: d.kind === "QUIZ" ? d.timeLimitMinutes ?? null : null,
    },
  });
  await audit({ actor: user, action: "assessment.created", summary: `${user.name} set "${a.title}" (${CATEGORY_LABEL[a.category]}) for ${classLabel(cls)}`, entityType: "assessment", entityId: a.id });
  back(`/teach/${classId}/assessments/${a.id}`, "ok", d.kind === "QUIZ" ? "Quiz created. Add its questions, then open it." : "Assessment created as a draft. Open it when students should see it.");
}

const ANSWERS_SEEN = "The answers of this quiz have been shown to students, so it cannot be taken again. Make a copy and change its questions instead.";

// Shows the right answers of a closed quiz to the students who handed it in, so they can learn from it.
// It cannot be taken back: from then on nobody can take the quiz.
export async function showAnswersAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user, cls } = await requireMarker(classId);
  const a = await prisma.assessment.findFirst({ where: { id, classId, kind: "QUIZ" }, include: { submissions: { include: { enrolment: { select: { userId: true } } } } } });
  if (!a) back(`/teach/${classId}/assessments`, "error", "That quiz is not in this class.");
  if (a.answersShownAt) back(returnTo, "ok", "Your students can already see the answers.");
  if (a.status !== "CLOSED") back(returnTo, "error", "Close the quiz first, then show the answers.");
  // Someone who started a timed quiz before it closed may still finish it.
  const now = new Date();
  if (a.timeLimitMinutes && a.submissions.some((s) => !s.submittedAt && !isLate(s.startedAt, a.timeLimitMinutes, now))) back(returnTo, "error", "A student is still taking this quiz. Show the answers when their time is up.");
  const shown = await prisma.assessment.updateMany({ where: { id, status: "CLOSED", answersShownAt: null }, data: { answersShownAt: now } });
  if (!shown.count) back(returnTo, "error", "The quiz has just been changed. Look at it again.");
  await audit({ actor: user, action: "assessment.answers_shown", summary: `${user.name} showed the answers of "${a.title}" to ${classLabel(cls)}`, entityType: "assessment", entityId: id });
  await notify(a.submissions.filter((s) => s.submittedAt).map((s) => s.enrolment.userId), { title: `Quiz answers: ${a.title}`, body: "Go through your answers and see what was right.", href: `/learn/${classId}/assess/${id}` });
  back(returnTo, "ok", "Students who handed in the quiz can now see the right answers. They have been told.");
}

export async function setAssessmentStatusAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user, cls } = await requireMarker(classId);
  const status = z.enum(["OPEN", "CLOSED"]).safeParse(form.get("status"));
  const a = await prisma.assessment.findFirst({ where: { id, classId }, include: { _count: { select: { questions: true } } } });
  if (!a || !status.success) back(`/teach/${classId}/assessments`, "error", "That assessment no longer exists.");
  if (status.data === "OPEN" && a.kind === "QUIZ" && a._count.questions === 0) back(returnTo, "error", "Add at least one question before opening the quiz.");
  // The condition is in the update itself, so a quiz can never be open with its answers shown.
  const changed = await prisma.assessment.updateMany({ where: { id, ...(status.data === "OPEN" ? { answersShownAt: null } : {}) }, data: { status: status.data } });
  if (!changed.count) back(returnTo, "error", ANSWERS_SEEN);
  await audit({ actor: user, action: "assessment.status", summary: `${user.name} ${status.data === "OPEN" ? "opened" : "closed"} "${a.title}" for ${classLabel(cls)}`, entityType: "assessment", entityId: id });
  if (status.data === "OPEN") await notify(await classMemberIds(classId), { title: `New assessment: ${a.title}`, body: `${cls.course.title}. ${a.dueAt ? "Check the due date and " : ""}open it from your class page.`, href: `/learn/${classId}/assess/${id}` });
  back(returnTo, "ok", status.data === "OPEN" ? "Students can now see and take this assessment." : "This assessment is closed to new work.");
}

// More time, a new date, or none. Students who can see the work are told.
export async function changeDueAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user, cls } = await requireMarker(classId);
  const a = await prisma.assessment.findFirst({ where: { id, classId } });
  if (!a) back(`/teach/${classId}/assessments`, "error", "That assessment no longer exists.");
  const parsed = assessmentSchema.shape.dueAt.safeParse(value(form, "dueAt"));
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const dueAt = parsed.data ?? null;
  if (dueAt && dueAt <= new Date()) back(returnTo, "error", "Choose a due date that is still to come. To stop new work now, close the assessment.");
  if (dueAt?.getTime() === a.dueAt?.getTime()) back(returnTo, "ok", "Nothing changed.");
  // The reminder before the due date is sent again for the new one.
  await prisma.assessment.update({ where: { id }, data: { dueAt, remindedAt: null } });
  const when = dueAt ? `due ${formatDateTime(dueAt)} (Liberia time)` : "with no due date";
  await audit({ actor: user, action: "assessment.due", summary: `${user.name} changed "${a.title}" for ${classLabel(cls)}: now ${when}`, entityType: "assessment", entityId: id });
  if (a.status === "OPEN") await notify(await classMemberIds(classId), { title: `New due date: ${a.title}`, body: `${cls.course.title}. It is now ${when}.`, href: `/learn/${classId}/assess/${id}` });
  back(returnTo, "ok", a.status === "OPEN" ? "Due date changed. Your students have been told." : "Due date changed.");
}

const questionPoints = z.coerce.number({ error: "Marks must be a whole number." }).int("Marks must be a whole number.").min(1, "A question is worth at least 1 mark.").max(100, "That is too many marks for one question.");

// The work a lecturer may still ask for: open, and handed in by the students themselves.
async function openWork(classId: string, id: string) {
  const a = await prisma.assessment.findFirst({ where: { id, classId } });
  if (!a) back(`/teach/${classId}/assessments`, "error", "That assessment no longer exists.");
  if (a.kind === "OFFLINE") back(`/teach/${classId}/assessments/${id}`, "error", "Students do not hand this in here.");
  if (a.status !== "OPEN") back(`/teach/${classId}/assessments/${id}`, "error", "Open it first. The due date still stops everyone who was not given more time.");
  return a;
}

// More time for one student, for example after an illness. The class's due date stays.
export async function giveTimeAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const enrolmentId = String(form.get("enrolmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${assessmentId}`;
  const { user, cls } = await requireMarker(classId);
  const a = await openWork(classId, assessmentId);
  const enrolment = await prisma.enrolment.findFirst({ where: { id: enrolmentId, classId, status: "ACTIVE" }, include: { user: true, submissions: { where: { assessmentId } } } });
  if (!enrolment) back(returnTo, "error", "That student is not in this class.");
  if (enrolment.submissions.some((s) => s.submittedAt || s.score !== null)) back(returnTo, "error", `${enrolment.user.name} has already handed this in.`);
  if (!a.dueAt) back(returnTo, "error", "This has no due date, so nobody needs more time.");
  const until = assessmentSchema.shape.dueAt.safeParse(value(form, "until"));
  if (!until.success || !until.data) back(returnTo, "error", "Choose the date and time the student has until.");
  if (until.data <= new Date()) back(returnTo, "error", "Choose a time that is still to come.");
  if (until.data <= a.dueAt) back(returnTo, "error", `Choose a time after the class's due date, ${formatDateTime(a.dueAt)}.`);
  await prisma.extraTime.upsert({
    where: { assessmentId_enrolmentId: { assessmentId, enrolmentId } },
    create: { assessmentId, enrolmentId, until: until.data }, update: { until: until.data, remindedAt: null },
  });
  const when = `${formatDateTime(until.data)} (Liberia time)`;
  await audit({ actor: user, action: "assessment.extra_time", summary: `${user.name} gave ${enrolment.user.name} until ${when} to hand in "${a.title}" (${classLabel(cls)})`, entityType: "assessment", entityId: assessmentId });
  await notify(enrolment.userId, { title: `More time: ${a.title}`, body: `${cls.course.title}. You can hand it in until ${when}.`, href: `/learn/${classId}/assess/${assessmentId}` });
  back(returnTo, "ok", `${enrolment.user.name} has until ${when}, and has been told.`);
}

// Reminds the students who can still hand it in and have not. Once a day at most, so it stays worth reading.
export async function remindClassAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${assessmentId}`;
  const { user, cls } = await requireMarker(classId);
  const a = await openWork(classId, assessmentId);
  const sent = await prisma.auditLog.count({ where: { action: "assessment.reminded", entityId: assessmentId, createdAt: { gte: new Date(Date.now() - 20 * 60 * 60 * 1000) } } });
  if (sent) back(returnTo, "error", "They were reminded less than a day ago. You can remind them again tomorrow.");
  const [reach, enrolments] = await Promise.all([
    classMemberIds(classId),
    prisma.enrolment.findMany({ where: { classId, status: "ACTIVE", submissions: { none: { assessmentId, OR: [{ submittedAt: { not: null } }, { score: { not: null } }] } } }, select: { userId: true, extraTime: { where: { assessmentId } } } }),
  ]);
  const waiting = enrolments.filter((e) => reach.includes(e.userId) && !isOver(a.dueAt, e.extraTime));
  if (!waiting.length) back(returnTo, "error", "There is nobody to remind: everyone who still can has handed it in.");
  await audit({ actor: user, action: "assessment.reminded", summary: `${user.name} reminded ${waiting.length} ${waiting.length === 1 ? "student" : "students"} to hand in "${a.title}" (${classLabel(cls)})`, entityType: "assessment", entityId: assessmentId });
  for (const e of waiting) {
    const due = dueFor(a.dueAt, e.extraTime);
    await notify(e.userId, { title: `Please hand in: ${a.title}`, body: `${cls.course.title}. ${user.name} is waiting for your work.${due ? ` You have until ${formatDateTime(due)} (Liberia time).` : ""}`, href: `/learn/${classId}/assess/${assessmentId}` });
  }
  back(returnTo, "ok", `${waiting.length} ${waiting.length === 1 ? "student has" : "students have"} been reminded.`);
}

export async function addQuestionAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user } = await requireMarker(classId);
  const a = await prisma.assessment.findFirst({ where: { id, classId, kind: "QUIZ", status: "DRAFT" } });
  if (!a) back(returnTo, "error", "Questions can be changed only while the quiz is a draft.");
  const read = readQuestion(form);
  if ("error" in read) back(returnTo, "error", read.error);
  const points = questionPoints.safeParse(value(form, "points"));
  if (!points.success) back(returnTo, "error", firstProblem(points.error));
  await prisma.$transaction(async (tx) => {
    const sort = await tx.question.count({ where: { assessmentId: id } });
    await tx.question.create({ data: { assessmentId: id, points: points.data, sort, ...read.question } });
    await tx.assessment.update({ where: { id }, data: { maxScore: { increment: points.data } } });
  });
  await audit({ actor: user, action: "assessment.question_added", summary: `${user.name} added a question to "${a.title}"`, entityType: "assessment", entityId: id });
  back(returnTo, "ok", "Question added.");
}

// Adds a whole list of questions, pasted from a document.
export async function addQuestionListAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user } = await requireMarker(classId);
  const read = readyList(String(form.get("list") ?? ""), LIST_MAX);
  if ("error" in read) back(returnTo, "error", read.error);
  const each = questionPoints.safeParse(value(form, "each") ?? "1");
  if (!each.success) back(returnTo, "error", firstProblem(each.error));
  const list = read.list.map((q) => ({ ...q.question, points: q.points ?? each.data }));
  const a = await prisma.$transaction(async (tx) => {
    // Changing the quiz first keeps it a draft until the questions are in.
    const { count } = await tx.assessment.updateMany({ where: { id, classId, kind: "QUIZ", status: "DRAFT" }, data: { maxScore: { increment: list.reduce((n, q) => n + q.points, 0) } } });
    if (!count) return null;
    const last = await tx.question.aggregate({ where: { assessmentId: id }, _max: { sort: true } });
    await tx.question.createMany({ data: list.map((q, i) => ({ ...q, assessmentId: id, sort: (last._max.sort ?? -1) + 1 + i })) });
    return tx.assessment.findUnique({ where: { id }, select: { title: true } });
  });
  if (!a) back(returnTo, "error", "Questions can be changed only while the quiz is a draft.");
  const what = list.length === 1 ? "1 question" : `${list.length} questions`;
  await audit({ actor: user, action: "assessment.question_added", summary: `${user.name} added ${what} to "${a.title}"`, entityType: "assessment", entityId: id });
  back(returnTo, "ok", `${what} added. Read them once before you open the quiz.`);
}

// Holds the quiz still while its questions, or the marks that depend on them, are changed.
const holdQuiz = (tx: Prisma.TransactionClient, id: string) => tx.$queryRaw`SELECT id FROM assessment WHERE id = ${id} FOR UPDATE`;

// While the quiz is a draft, everything about a question can change.
export async function changeQuestionAction(form: FormData) {
  const classId = String(form.get("classId") ?? ""), id = String(form.get("assessmentId") ?? ""), questionId = String(form.get("questionId") ?? "");
  const quiz = `/teach/${classId}/assessments/${id}`, returnTo = `${quiz}/questions/${questionId}`;
  const { user } = await requireMarker(classId);
  const read = readQuestion(form);
  if ("error" in read) back(returnTo, "error", read.error);
  const points = questionPoints.safeParse(value(form, "points"));
  if (!points.success) back(returnTo, "error", firstProblem(points.error));
  const a = await prisma.$transaction(async (tx) => {
    await holdQuiz(tx, id);
    const q = await tx.question.findFirst({ where: { id: questionId, assessment: { id, classId, kind: "QUIZ", status: "DRAFT" } }, include: { assessment: true } });
    if (!q) return null;
    await tx.question.update({ where: { id: questionId }, data: { ...read.question, points: points.data } });
    await tx.assessment.update({ where: { id }, data: { maxScore: { increment: points.data - q.points } } });
    return q.assessment;
  });
  if (!a) back(quiz, "error", "Questions can be changed only while the quiz is a draft.");
  await audit({ actor: user, action: "assessment.question_changed", summary: `${user.name} changed a question of "${a.title}"`, entityType: "assessment", entityId: id });
  back(quiz, "ok", "Question changed.");
}

// Once the quiz has been opened only the right answer can be corrected. Everyone who handed it in is marked again.
export async function correctAnswerAction(form: FormData) {
  const classId = String(form.get("classId") ?? ""), id = String(form.get("assessmentId") ?? ""), questionId = String(form.get("questionId") ?? "");
  const quiz = `/teach/${classId}/assessments/${id}`, returnTo = `${quiz}/questions/${questionId}`;
  const { user } = await requireMarker(classId);
  const old = await prisma.question.findFirst({ where: { id: questionId, assessment: { id, classId, kind: "QUIZ", status: { not: "DRAFT" } } }, include: { assessment: true } });
  if (!old) back(quiz, "error", "That question is not in this quiz.");
  const locked = await lockReason(classId);
  if (locked) back(returnTo, "error", locked);
  // Read like any question, with everything but the right answer taken from the one the students saw.
  const all = new FormData();
  for (const [key, v] of Object.entries({ type: old.type, text: old.text, options: old.options.join("\n"), correct: String(form.get("correct") ?? ""), truth: String(form.get("correct") ?? "") === "1" ? "TRUE" : String(form.get("correct") ?? "") === "2" ? "FALSE" : "", accepted: String(form.get("accepted") ?? "") })) all.set(key, v);
  const read = readQuestion(all);
  if ("error" in read) back(returnTo, "error", read.error);
  const { correctIndex, accepted } = read.question;
  if (correctIndex === old.correctIndex && accepted.join("\n") === old.accepted.join("\n")) back(quiz, "ok", "Nothing changed.");
  const { changed, kept } = await prisma.$transaction(async (tx) => {
    await holdQuiz(tx, id);
    await tx.question.update({ where: { id: questionId }, data: { correctIndex, accepted } });
    const questions = await tx.question.findMany({ where: { assessmentId: id } });
    const work = await tx.submission.findMany({ where: { assessmentId: id, submittedAt: { not: null } }, include: { enrolment: { select: { userId: true, status: true, user: { select: { name: true } }, result: { select: { status: true } } } } } });
    const changed: { name: string; userId: string; from: number | null; score: number }[] = [];
    let kept = 0;
    for (const s of work) {
      // Handed in too late is still too late.
      if (isLate(s.startedAt, old.assessment.timeLimitMinutes, s.submittedAt!)) continue;
      const score = scoreQuiz(questions, (s.answers ?? {}) as Record<string, unknown>);
      if (score === s.score) continue;
      // A published result changes only through an appeal, so the mark under it stays too.
      if (s.enrolment.result?.status === "PUBLISHED") { kept++; continue; }
      await tx.submission.update({ where: { id: s.id }, data: { score, gradedAt: new Date() } });
      changed.push({ name: s.enrolment.user.name, userId: s.enrolment.userId, from: s.score, score });
    }
    return { changed, kept };
  }, { timeout: 20_000 });
  const say = (q: { type: string; options: string[]; correctIndex: number; accepted: string[] }) => q.type === "SHORT" ? q.accepted.join(" / ") : q.options[q.correctIndex];
  await audit({ actor: user, action: "assessment.answer_corrected", summary: `${user.name} corrected the right answer of a question in "${old.assessment.title}" from "${say(old)}" to "${say(read.question)}". Marks changed: ${changed.length}`, entityType: "assessment", entityId: id, meta: { questionId, marks: changed.map(({ name, from, score }) => ({ name, from, to: score })) } });
  const up = changed.filter((c) => c.score > (c.from ?? 0)).length, down = changed.length - up;
  if (changed.length) await notify(changed.map((c) => c.userId), { title: `Your mark changed: ${old.assessment.title}`, body: "The right answer to a question was corrected, so the quiz was marked again. Open it to see your mark.", href: `/learn/${classId}/assess/${id}` });
  const people = (n: number) => `${n} ${n === 1 ? "student" : "students"}`;
  back(quiz, "ok", `The right answer was corrected. ${changed.length ? `${[up && `${people(up)} went up`, down && `${people(down)} went down`].filter(Boolean).join(" and ")}. They have been told.` : "No mark changed."}${kept ? ` The marks of ${people(kept)} with a published result stay as they are.` : ""}`);
}

export async function deleteQuestionAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user } = await requireMarker(classId);
  const q = await prisma.question.findFirst({ where: { id: String(form.get("questionId") ?? ""), assessment: { id, classId, status: "DRAFT" } }, include: { assessment: true } });
  if (!q) back(returnTo, "error", "Questions can be changed only while the quiz is a draft.");
  await prisma.$transaction([
    prisma.question.delete({ where: { id: q.id } }),
    prisma.assessment.update({ where: { id }, data: { maxScore: { decrement: q.points } } }),
  ]);
  await audit({ actor: user, action: "assessment.question_removed", summary: `${user.name} removed a question from "${q.assessment.title}"`, entityType: "assessment", entityId: id });
  back(returnTo, "ok", "Question removed.");
}

// ---- Marking ----

// The marking guide for written, paper and practical work. The assessment is out of its total.
export async function saveGuideAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${id}`;
  const { user } = await requireMarker(classId);
  const a = await prisma.assessment.findFirst({ where: { id, classId, kind: { not: "QUIZ" } } });
  if (!a) back(`/teach/${classId}/assessments`, "error", "That assessment is not in this class.");
  if (await prisma.submission.count({ where: { assessmentId: id, score: { not: null } } })) back(returnTo, "error", "The guide cannot change now that marks have been given.");
  const read = readGuide(String(form.get("guide") ?? ""));
  if ("error" in read) back(returnTo, "error", read.error);
  const { guide } = read;
  await prisma.assessment.update({ where: { id }, data: guide.length ? { guide, maxScore: total(guide) } : { guide: Prisma.DbNull } });
  await audit({ actor: user, action: "assessment.guide_saved", summary: `${user.name} ${guide.length ? "set the marking guide" : "removed the marking guide"} for "${a.title}"`, entityType: "assessment", entityId: id });
  back(returnTo, "ok", guide.length ? `Marking guide saved. The assessment is out of ${total(guide)}.` : "Marking guide removed.");
}

// Copies an assessment, with its questions and guide, as a draft in a class this person teaches.
export async function copyAssessmentAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const id = String(form.get("assessmentId") ?? "");
  await requireMarker(classId);
  const a = await prisma.assessment.findFirst({ where: { id, classId }, include: { questions: { orderBy: { sort: "asc" } } } });
  if (!a) back(`/teach/${classId}/assessments`, "error", "That assessment is not in this class.");
  const to = String(form.get("to") ?? "");
  const { user, cls } = await requireMarker(to);
  const copy = await prisma.assessment.create({
    data: {
      classId: to, title: to === classId ? `${a.title.slice(0, 133)} (copy)` : a.title, category: a.category, kind: a.kind, instructions: a.instructions, maxScore: a.maxScore, timeLimitMinutes: a.timeLimitMinutes,
      ...(a.guide ? { guide: a.guide } : {}),
      questions: { create: a.questions.map(({ type, text, options, correctIndex, accepted, points, sort }) => ({ type, text, options, correctIndex, accepted, points, sort })) },
    },
  });
  await audit({ actor: user, action: "assessment.created", summary: `${user.name} copied "${a.title}" to ${classLabel(cls)}`, entityType: "assessment", entityId: copy.id });
  back(`/teach/${to}/assessments/${copy.id}`, "ok", `This is the copy for ${classLabel(cls)}. It is a draft: check it, then open it to students.`);
}

// A student is told their mark as soon as it is there: the page of the work already shows it.
async function tellMarked(marks: { userId: string; score: number }[], a: { id: string; classId: string; title: string; maxScore: number }, changed = false) {
  for (const m of marks) await notify(m.userId, { title: changed ? `Your mark was changed: ${a.title}` : `Your work was marked: ${a.title}`, body: `${m.score} of ${a.maxScore}. Open it to see your mark and any feedback.`, href: `/learn/${a.classId}/assess/${a.id}` });
}

// The marks of a paper exam or practical, for the whole class at once. All are saved, or none.
// A mark already given is changed on the student's own page, where a reason is asked for.
export async function saveMarksAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${assessmentId}/marks`;
  const { user } = await requireMarker(classId);
  const a = await prisma.assessment.findFirst({ where: { id: assessmentId, classId, kind: "OFFLINE" }, include: { submissions: true } });
  if (!a || a.guide) back(`/teach/${classId}/assessments`, "error", "Marks for that assessment are entered student by student.");
  const enrolments = await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, include: { user: true }, orderBy: { user: { name: "asc" } } });
  const done = new Set(a.submissions.filter((s) => s.score !== null).map((s) => s.enrolmentId));
  const marks: { e: (typeof enrolments)[number]; score: number }[] = [];
  for (const e of enrolments) {
    const given = value(form, `m-${e.id}`)?.trim().replace(",", ".");
    if (!given || done.has(e.id)) continue;
    if (!/^\d+(\.\d+)?$/.test(given) || Number(given) > a.maxScore) back(returnTo, "error", `Nothing was saved. Check the mark for ${e.user.name}: it must be a number from 0 to ${a.maxScore}.`);
    marks.push({ e, score: Number(given) });
  }
  if (!marks.length) back(returnTo, "error", "Enter at least one mark.");
  for (const m of marks) {
    const locked = await lockReason(classId, m.e.id);
    if (locked) back(returnTo, "error", `Nothing was saved. ${m.e.user.name}: ${locked}`);
  }
  const now = new Date();
  const data = (score: number) => ({ score, gradedById: user.id, gradedAt: now });
  // Two people entering marks at the same time: the first mark for a student stays.
  const saved = await prisma.$transaction(async (tx) => {
    const kept: typeof marks = [];
    for (const m of marks) {
      const made = await tx.submission.createMany({ data: { assessmentId, enrolmentId: m.e.id, submittedAt: now, ...data(m.score) }, skipDuplicates: true });
      const set = made.count || (await tx.submission.updateMany({ where: { assessmentId, enrolmentId: m.e.id, score: null }, data: { submittedAt: now, ...data(m.score) } })).count;
      if (set) kept.push(m);
    }
    return kept;
  });
  for (const m of saved) await audit({ actor: user, action: "grade.recorded", summary: `${user.name} gave ${m.e.user.name} ${m.score} of ${a.maxScore} for "${a.title}"`, entityType: "submission", entityId: `${assessmentId}:${m.e.id}`, meta: { from: null, to: m.score, reason: null } });
  await tellMarked(saved.map((m) => ({ userId: m.e.userId, score: m.score })), a);
  back(returnTo, "ok", `${saved.length} ${saved.length === 1 ? "mark" : "marks"} saved.${saved.length < marks.length ? " Someone else had already marked the others." : ""}`);
}

const markSchema = z.object({
  score: z.coerce.number("Enter the marks as a number.").min(0, "Marks cannot be below zero."),
  feedback: z.string().trim().max(2000, "Keep the feedback under 2,000 characters.").optional(),
  reason: z.string().trim().max(500, "Keep the reason under 500 characters.").optional(),
});

export async function markAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const enrolmentId = String(form.get("enrolmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${assessmentId}/mark/${enrolmentId}`;
  const { user } = await requireMarker(classId);
  const [a, enrolment] = await Promise.all([
    prisma.assessment.findFirst({ where: { id: assessmentId, classId } }),
    prisma.enrolment.findFirst({ where: { id: enrolmentId, classId, status: "ACTIVE" }, include: { user: true } }),
  ]);
  if (!a || !enrolment) back(`/teach/${classId}/assessments`, "error", "That assessment or student is not in this class.");
  if (a.kind === "QUIZ") back(returnTo, "error", "Quizzes are marked automatically. Reset the attempt if the student should take it again.");
  const locked = await lockReason(classId, enrolmentId);
  if (locked) back(returnTo, "error", locked);

  const guide = asGuide(a.guide);
  const given = guide ? readParts(guide, guide.map((_, i) => value(form, `part-${i}`))) : null;
  if (given && "error" in given) back(returnTo, "error", given.error);
  const parsed = markSchema.safeParse({ score: given ? given.score : value(form, "score"), feedback: value(form, "feedback"), reason: value(form, "reason") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const { score, feedback, reason } = parsed.data;
  if (score > a.maxScore) back(returnTo, "error", `Marks cannot be more than ${a.maxScore}.`);

  const existing = await prisma.submission.findUnique({ where: { assessmentId_enrolmentId: { assessmentId, enrolmentId } } });
  if (a.kind === "WRITTEN" && !existing?.submittedAt) back(returnTo, "error", "This student has not handed in any work to mark.");
  const changing = existing?.score !== null && existing?.score !== undefined && existing.score !== score;
  // Changing a mark that was already given needs a reason, and the reason is recorded.
  if (changing && (!reason || reason.length < 5)) back(returnTo, "error", "Give a reason for changing a mark that was already recorded.");

  const data = { score, parts: given ? given.parts : [], feedback: feedback ?? null, gradedById: user.id, gradedAt: new Date() };
  await prisma.submission.upsert({
    where: { assessmentId_enrolmentId: { assessmentId, enrolmentId } },
    create: { assessmentId, enrolmentId, submittedAt: new Date(), ...data },
    update: data,
  });
  await audit({
    actor: user, action: changing ? "grade.changed" : "grade.recorded",
    summary: changing
      ? `${user.name} changed ${enrolment.user.name}'s mark for "${a.title}" from ${existing!.score} to ${score} of ${a.maxScore}. Reason: ${reason}`
      : `${user.name} gave ${enrolment.user.name} ${score} of ${a.maxScore} for "${a.title}"`,
    entityType: "submission", entityId: `${assessmentId}:${enrolmentId}`, meta: { from: existing?.score ?? null, to: score, reason: reason ?? null },
  });
  if (changing || existing?.score === null || !existing) await tellMarked([{ userId: enrolment.userId, score }], a, changing);
  const saved = `${enrolment.user.name}: ${score} of ${a.maxScore} saved.`;
  // The work that has waited longest comes next.
  const next = form.get("next") === "yes" ? await prisma.submission.findFirst({ where: { assessmentId, submittedAt: { not: null }, score: null, enrolment: { status: "ACTIVE" } }, orderBy: { submittedAt: "asc" }, select: { enrolmentId: true } }) : null;
  if (next) back(`/teach/${classId}/assessments/${assessmentId}/mark/${next.enrolmentId}`, "ok", `${saved} Here is the next one.`);
  back(`/teach/${classId}/assessments/${assessmentId}`, "ok", saved);
}

export async function resetAttemptAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const enrolmentId = String(form.get("enrolmentId") ?? "");
  const returnTo = `/teach/${classId}/assessments/${assessmentId}`;
  const { user } = await requireMarker(classId);
  const reason = z.string().trim().min(5, "Give a reason for letting the student take it again.").max(500, "Keep the reason under 500 characters.").safeParse(form.get("reason"));
  if (!reason.success) back(returnTo, "error", firstProblem(reason.error));
  const locked = await lockReason(classId, enrolmentId);
  if (locked) back(returnTo, "error", locked);
  const sub = await prisma.submission.findFirst({ where: { assessmentId, enrolmentId, assessment: { classId } }, include: { assessment: true, enrolment: { include: { user: true } } } });
  if (!sub) back(returnTo, "error", "That student has no attempt to reset.");
  if (sub.assessment.answersShownAt) back(returnTo, "error", ANSWERS_SEEN);
  await prisma.submission.delete({ where: { id: sub.id } });
  await audit({
    actor: user, action: "assessment.attempt_reset",
    summary: `${user.name} let ${sub.enrolment.user.name} take "${sub.assessment.title}" again (previous mark: ${sub.score ?? "none"}). Reason: ${reason.data}`,
    entityType: "submission", entityId: `${assessmentId}:${enrolmentId}`, meta: { previousScore: sub.score, reason: reason.data },
  });
  back(returnTo, "ok", `${sub.enrolment.user.name} can take this assessment again.`);
}

// ---- Results ----

export async function submitResultsAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/gradebook`;
  const { user, cls } = await requireMarker(classId);
  const [assessments, enrolments, pending] = await Promise.all([
    prisma.assessment.findMany({ where: { classId, status: { not: "DRAFT" } }, include: { submissions: true } }),
    prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, include: { result: true } }),
    prisma.approvalRequest.findFirst({ where: { type: "GRADES", status: "PENDING", payload: { path: ["classId"], equals: classId } } }),
  ]);
  if (pending) back(returnTo, "error", "Results for this class are already waiting for approval.");
  const missing = missingParts(assessments);
  if (missing.length) back(returnTo, "error", `Every part of the grade needs at least one assessment. Missing: ${missing.map((c) => CATEGORY_LABEL[c]).join(", ")}.`);
  const unmarked = assessments.flatMap((a) => a.submissions.filter((s) => s.submittedAt && s.score === null));
  if (unmarked.length) back(returnTo, "error", `${unmarked.length} piece${unmarked.length === 1 ? "" : "s"} of handed-in work ${unmarked.length === 1 ? "is" : "are"} not marked yet.`);
  // Students whose result is already published are left alone.
  const todo = enrolments.filter((e) => !e.result);
  if (!todo.length) back(returnTo, "error", "Every student in this class already has a published result.");

  await prisma.$transaction(async (tx) => {
    for (const e of todo) {
      const scores = new Map(assessments.flatMap((a) => a.submissions.filter((s) => s.enrolmentId === e.id && s.score !== null).map((s) => [a.id, s.score!] as const)));
      const { continuous, assignments, midterm, final, total, passed } = computeMarks(assessments, scores);
      await tx.result.create({ data: { enrolmentId: e.id, continuous, assignments, midterm, final, total, passed } });
    }
    await tx.approvalRequest.create({ data: { type: "GRADES", requestedById: user.id, payload: { classId, students: todo.length } } });
  });
  await audit({ actor: user, action: "approval.requested", summary: `${user.name} sent results for ${todo.length} ${todo.length === 1 ? "student" : "students"} in ${classLabel(cls)} for approval`, entityType: "class", entityId: classId, meta: { type: "GRADES", students: todo.length } });
  revalidatePath("/admin");
  back(returnTo, "ok", "Results sent for approval. Marks are locked until a decision is made.");
}

export async function withdrawResultsAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/gradebook`;
  const { user, cls } = await requireMarker(classId);
  const done = await prisma.$transaction(async (tx) => {
    const cancelled = await tx.approvalRequest.updateMany({ where: { type: "GRADES", status: "PENDING", payload: { path: ["classId"], equals: classId } }, data: { status: "CANCELLED" } });
    if (cancelled.count) await tx.result.deleteMany({ where: { status: "IN_REVIEW", enrolment: { classId } } });
    return cancelled.count;
  });
  if (!done) back(returnTo, "error", "No results are waiting for approval.");
  await audit({ actor: user, action: "approval.cancelled", summary: `${user.name} took back the results for ${classLabel(cls)} from approval`, entityType: "class", entityId: classId });
  back(returnTo, "ok", "Results taken back. Marks can be changed again.");
}

// ---- Students: handing in work, quizzes and appeals ----

async function requireStudent(classId: string) {
  const user = await requireUser();
  const enrolment = await prisma.enrolment.findUnique({ where: { userId_classId: { userId: user.id, classId } }, include: { class: { include: { course: true, intake: true } }, result: true } });
  if (!enrolment || enrolment.status !== "ACTIVE") back("/my-classes", "error", "You are not enrolled in that class.");
  const paused = accessProblem(await feeStatusOf(enrolment.id));
  if (paused) back("/fees", "error", paused);
  return { user, enrolment };
}

async function openAssessment(classId: string, enrolmentId: string, assessmentId: string, kind: "WRITTEN" | "QUIZ", returnTo: string) {
  const a = await prisma.assessment.findFirst({ where: { id: assessmentId, classId, kind }, include: { questions: true, extraTime: { where: { enrolmentId } } } });
  if (!a || a.status === "DRAFT") back(`/learn/${classId}`, "error", "That assessment is not available.");
  if (a.status === "CLOSED") back(returnTo, "error", "This assessment is closed.");
  if (isOver(a.dueAt, a.extraTime)) back(returnTo, "error", "The due date for this assessment has passed.");
  return a;
}

const writtenSchema = z.object({
  text: z.string().trim().max(20000, "Keep your answer under 20,000 characters."),
  link: link.optional(),
});

export async function submitWrittenAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const returnTo = `/learn/${classId}/assess/${assessmentId}`;
  const { user, enrolment } = await requireStudent(classId);
  const a = await openAssessment(classId, enrolment.id, assessmentId, "WRITTEN", returnTo);
  const parsed = writtenSchema.safeParse({ text: form.get("text"), link: value(form, "link") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const files = fileIds(value(form, "files")).slice(0, FILES_PER_WORK);
  if (parsed.data.text.length < 20 && !files.length) back(returnTo, "error", "Write your answer (at least 20 characters), or add a photo or file.");
  const existing = await prisma.submission.findUnique({ where: { assessmentId_enrolmentId: { assessmentId, enrolmentId: enrolment.id } } });
  if (existing?.score !== null && existing?.score !== undefined) back(returnTo, "error", "This work has been marked and can no longer be changed.");
  const data = { text: parsed.data.text || null, link: parsed.data.link ?? null, submittedAt: new Date() };
  const missing = await prisma.$transaction(async (tx) => {
    // The files must be this student's own: new ones, or those already in this work.
    const mine = await tx.lessonFile.findMany({ where: { id: { in: files }, uploaderId: user.id, ready: true, lessonId: null, OR: [{ submissionId: null }, ...(existing ? [{ submissionId: existing.id }] : [])] }, select: { id: true } });
    if (mine.length !== files.length) return true;
    const sub = await tx.submission.upsert({
      where: { assessmentId_enrolmentId: { assessmentId, enrolmentId: enrolment.id } },
      create: { assessmentId, enrolmentId: enrolment.id, ...data },
      update: data,
    });
    await tx.lessonFile.deleteMany({ where: { submissionId: sub.id, id: { notIn: files } } });
    for (const [sort, id] of files.entries()) await tx.lessonFile.update({ where: { id }, data: { submissionId: sub.id, sort } });
    return false;
  });
  if (missing) back(returnTo, "error", "One of your files is no longer here. Please add it again.");
  await audit({ actor: user, action: "assessment.submitted", summary: `${user.name} handed in "${a.title}" (${enrolment.class.course.title})`, entityType: "assessment", entityId: assessmentId });
  back(returnTo, "ok", "Your work has been handed in. You can change it until it is marked or the assessment closes.");
}

export async function startQuizAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const returnTo = `/learn/${classId}/assess/${assessmentId}`;
  const { user, enrolment } = await requireStudent(classId);
  const a = await openAssessment(classId, enrolment.id, assessmentId, "QUIZ", returnTo);
  const existing = await prisma.submission.findUnique({ where: { assessmentId_enrolmentId: { assessmentId, enrolmentId: enrolment.id } } });
  if (!existing) {
    // The clock starts on the server, so it cannot be changed from the phone.
    await prisma.submission.create({ data: { assessmentId, enrolmentId: enrolment.id } });
    await audit({ actor: user, action: "assessment.quiz_started", summary: `${user.name} started the quiz "${a.title}" (${enrolment.class.course.title})`, entityType: "assessment", entityId: assessmentId });
  }
  back(returnTo, "ok", a.timeLimitMinutes ? `Your ${a.timeLimitMinutes} minutes have started.` : "Quiz started.");
}

export async function submitQuizAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const assessmentId = String(form.get("assessmentId") ?? "");
  const returnTo = `/learn/${classId}/assess/${assessmentId}`;
  const { user, enrolment } = await requireStudent(classId);
  const a = await prisma.assessment.findFirst({ where: { id: assessmentId, classId, kind: "QUIZ" }, include: { questions: true } });
  if (!a || a.status === "DRAFT") back(`/learn/${classId}`, "error", "That quiz is not available.");
  const sub = await prisma.submission.findUnique({ where: { assessmentId_enrolmentId: { assessmentId, enrolmentId: enrolment.id } } });
  if (!sub) back(returnTo, "error", "Start the quiz first.");
  if (sub.submittedAt) back(returnTo, "error", "You have already handed in this quiz.");
  if (a.answersShownAt) back(returnTo, "error", "The answers of this quiz have been shown, so it can no longer be handed in.");

  const answers = Object.fromEntries(a.questions.map((q) => [q.id, value(form, `q-${q.id}`) ?? null]));
  const late = isLate(sub.startedAt, a.timeLimitMinutes, new Date());
  // The "not yet handed in" check in the update stops a second hand-in from another tab.
  const { saved, score } = await prisma.$transaction(async (tx) => {
    // If a right answer is being corrected just now, wait for it, and mark with the corrected one.
    await tx.$queryRaw`SELECT id FROM assessment WHERE id = ${assessmentId} FOR SHARE`;
    const score = late ? 0 : scoreQuiz(await tx.question.findMany({ where: { assessmentId } }), answers);
    const saved = await tx.submission.updateMany({
      where: { id: sub.id, submittedAt: null, assessment: { answersShownAt: null } },
      data: { answers, submittedAt: new Date(), score, gradedAt: new Date(), feedback: late ? "Handed in after the time limit, so no marks were given. Ask your lecturer if your connection failed." : null },
    });
    return { saved, score };
  });
  if (!saved.count) back(returnTo, "error", "This quiz has already been handed in or is over.");
  await audit({ actor: user, action: "assessment.submitted", summary: `${user.name} handed in the quiz "${a.title}" (${enrolment.class.course.title}): ${score} of ${a.maxScore}${late ? ", after the time limit" : ""}`, entityType: "assessment", entityId: assessmentId, meta: { score, late } });
  back(returnTo, late ? "error" : "ok", late ? "Your time had run out, so no marks were given. Ask your lecturer if your connection failed." : `Quiz handed in. You scored ${score} of ${a.maxScore}.`);
}

export async function requestAppealAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/learn/${classId}`;
  const { user, enrolment } = await requireStudent(classId);
  const reason = z.string().trim().min(20, "Explain what you think is wrong with your result (at least 20 characters).").max(1000, "Keep your reason under 1,000 characters.").safeParse(form.get("reason"));
  if (!reason.success) back(returnTo, "error", firstProblem(reason.error));
  if (enrolment.result?.status !== "PUBLISHED") back(returnTo, "error", "You can appeal only a published result.");
  const pending = await prisma.approvalRequest.findFirst({ where: { requestedById: user.id, type: "GRADE_APPEAL", status: "PENDING", payload: { path: ["enrolmentId"], equals: enrolment.id } } });
  if (pending) back(returnTo, "error", "You already have an appeal waiting for a decision.");
  const request = await prisma.approvalRequest.create({ data: { type: "GRADE_APPEAL", requestedById: user.id, payload: { enrolmentId: enrolment.id, classId, total: enrolment.result.total }, note: reason.data } });
  await audit({ actor: user, action: "approval.requested", summary: `${user.name} appealed their result of ${enrolment.result.total} in ${classLabel(enrolment.class)}`, entityType: "approval", entityId: request.id, meta: { type: "GRADE_APPEAL" } });
  revalidatePath("/admin");
  back(returnTo, "ok", "Your appeal has been sent to academic leadership.");
}
