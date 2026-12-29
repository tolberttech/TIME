"use server";

import { requireEnrolment } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { NOTE_MAX } from "@/lib/people-rules";

// Saves a student's own notes on a lesson. `version` is the one they started from (0 for none), so an
// old copy of the page, kept for offline or open on another phone, never writes over newer notes.
export async function saveNoteAction(classId: string, lessonId: string, text: string, version: number): Promise<{ version: number } | { error: string }> {
  const { enrolment, cls } = await requireEnrolment(String(classId));
  const words = String(text ?? "");
  if (words.length > NOTE_MAX) return { error: `Keep your notes under ${NOTE_MAX.toLocaleString("en")} characters.` };
  const lesson = await prisma.lesson.findFirst({ where: { id: String(lessonId), status: "PUBLISHED", module: { courseId: cls.courseId } }, select: { id: true } });
  if (!lesson) return { error: "This lesson is no longer available." };
  const from = Number.isInteger(version) ? version : -1;
  const key = { enrolmentId: enrolment.id, lessonId: lesson.id };
  const done = from === 0
    ? await prisma.lessonNote.createMany({ data: { ...key, text: words }, skipDuplicates: true })
    : await prisma.lessonNote.updateMany({ where: { ...key, version: from }, data: { text: words, version: from + 1 } });
  return done.count ? { version: from + 1 } : { error: "These notes were changed on another page. Copy what you wrote here, then open the lesson again." };
}
