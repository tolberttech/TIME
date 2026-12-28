import { after } from "next/server";
import { prisma } from "@/lib/db";
import { feeStatuses } from "@/lib/fees-data";
import { alertPhones } from "@/lib/push";

// phone: false for news the phone is already told of in another way, such as a call.
type Message = { title: string; body: string; href?: string; phone?: boolean };

// Tells people something happened. It shows inside the platform and on the phones
// that have the TIME app; email and SMS will be sent from here once TIME has chosen providers.
export async function notify(userIds: string | (string | null | undefined)[], message: Message) {
  const ids = [...new Set((Array.isArray(userIds) ? userIds : [userIds]).filter((id): id is string => !!id))];
  if (!ids.length) return;
  const made = await prisma.notification.createManyAndReturn({ select: { id: true, userId: true }, data: ids.map((userId) => ({ userId, title: message.title.slice(0, 140), body: message.body.slice(0, 500), href: message.href ?? null })) });
  if (message.phone === false) return;
  const tell = () => alertPhones(made.map((n) => ({ userId: n.userId, type: "notice" as const, id: n.id })));
  // After the answer, so nobody waits for Google. Outside a request (a fault being written down) there is no "after".
  try { after(tell); } catch { void tell(); }
}

// The students attending a class: enrolled, with an account in use and fees that let them open it.
// News of a class (lessons, sessions, announcements, assessments) goes only to them, and never once it has ended.
export async function classMemberIds(classId: string): Promise<string[]> {
  const rows = await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE", user: { status: "ACTIVE" }, class: { status: { not: "ENDED" } } }, select: { id: true, userId: true } });
  const fees = await feeStatuses(rows.map((e) => e.id));
  return rows.filter((e) => fees.get(e.id)?.hasAccess).map((e) => e.userId);
}

// Everyone actively enrolled in a class, whether or not their fees let them open it. For their own results.
export async function classStudentIds(classId: string): Promise<string[]> {
  return (await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, select: { userId: true } })).map((e) => e.userId);
}

// The lecturers and facilitators assigned to a class.
export async function classStaffIds(classId: string, role?: "LECTURER" | "FACILITATOR"): Promise<string[]> {
  return (await prisma.classStaff.findMany({ where: { classId, ...(role ? { role } : {}) }, select: { userId: true } })).map((s) => s.userId);
}
