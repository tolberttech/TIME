"use server";

// In a live class the staff decide what is on the board and lower hands. Every action checks that
// the class is still on and that the person works with it.
import { openCall } from "@/lib/class-call";
import { noteBoard } from "@/lib/class-notes";
import { prisma } from "@/lib/db";
import { boardChanged, lowerHand } from "@/lib/livekit";
import { NOTE_MAX } from "@/lib/call-rules";
import { getCurrentUser } from "@/lib/session";

const OVER = "This class is over.";
type Result = { error: string } | { ok: true };

async function teaching(callId: unknown) {
  const user = await getCurrentUser();
  const call = user && typeof callId === "string" ? await openCall(user, callId) : null;
  return user && call?.classId && call.mayEnd ? { ...call, classId: call.classId, by: user.id } : null;
}

export async function showLessonAction(callId: string, lessonId: string): Promise<Result> {
  const call = await teaching(callId);
  if (!call) return { error: OVER };
  // Only a published lesson of this class's course.
  const lesson = lessonId ? await prisma.lesson.findFirst({ where: { id: String(lessonId), status: "PUBLISHED", module: { course: { classes: { some: { id: call.classId } } } } }, select: { id: true, title: true } }) : null;
  if (lessonId && !lesson) return { error: "That lesson is not published for this class." };
  await prisma.classCall.update({ where: { id: call.id }, data: { lessonId: lesson?.id ?? null } });
  if (lesson) await noteBoard(call.id, call.by, "LESSON", lesson.title);
  await boardChanged(call.room);
  return { ok: true };
}

export async function writeBoardAction(callId: string, text: string): Promise<Result> {
  const call = await teaching(callId);
  if (!call) return { error: OVER };
  const note = String(text).trim();
  if (note.length > NOTE_MAX) return { error: `Keep it under ${NOTE_MAX} characters.` };
  await prisma.classCall.update({ where: { id: call.id }, data: { note } });
  await noteBoard(call.id, call.by, "WROTE", note);
  await boardChanged(call.room);
  return { ok: true };
}

// Key points for the class chat: on from the start, and the class sees when they are switched off.
export async function keyPointsAction(callId: string, on: boolean): Promise<Result> {
  const call = await teaching(callId);
  if (!call) return { error: OVER };
  await prisma.classCall.update({ where: { id: call.id }, data: { notes: on === true } });
  await boardChanged(call.room);
  return { ok: true };
}

export async function lowerHandAction(callId: string, userId: string): Promise<void> {
  const call = await teaching(callId);
  if (call) await lowerHand(call.room, String(userId));
}
