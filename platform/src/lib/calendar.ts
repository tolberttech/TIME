// Everything with a date in a person's classes, as a student or on the staff: sessions and work due.
import { dueFor } from "@/lib/due";
import { prisma } from "@/lib/db";
import { feeStatuses } from "@/lib/fees-data";

export type CalendarItem = { id: string; at: Date; kind: "session" | "work"; title: string; course: string; href: string; note: string };

const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR, AHEAD_DAYS = 60;

export async function calendarFor(user: { id: string; role: string }, now = new Date()): Promise<CalendarItem[]> {
  const teaching = user.role === "LECTURER" || user.role === "FACILITATOR";
  const [enrolments, staff] = await Promise.all([
    prisma.enrolment.findMany({ where: { userId: user.id, status: "ACTIVE", class: { status: { not: "ENDED" } } }, select: { id: true, classId: true } }),
    // As everywhere else, only assignments that match the person's current role count.
    teaching ? prisma.classStaff.findMany({ where: { userId: user.id, role: user.role as "LECTURER" | "FACILITATOR", class: { status: { not: "ENDED" } } }, select: { classId: true } }) : [],
  ]);
  // A class whose fees block access keeps its dates hidden, as on the home page.
  const fees = await feeStatuses(enrolments.map((e) => e.id));
  const studies = new Map(enrolments.filter((e) => fees.get(e.id)?.hasAccess).map((e) => [e.classId, e.id]));
  const teaches = new Set(staff.map((s) => s.classId));
  const classId = { in: [...studies.keys(), ...teaches] };
  if (!classId.in.length) return [];
  const until = new Date(now.getTime() + AHEAD_DAYS * DAY);
  const mine = { enrolmentId: { in: [...studies.values()] } };
  const [sessions, work] = await Promise.all([
    // A session stays for two hours after it starts.
    prisma.classSession.findMany({ where: { classId, startsAt: { gte: new Date(now.getTime() - 2 * HOUR), lt: until } }, orderBy: { startsAt: "asc" }, take: 200, include: { class: { select: { course: { select: { title: true } } } } } }),
    prisma.assessment.findMany({ where: { classId, status: "OPEN", OR: [{ dueAt: { gte: now, lt: until } }, { dueAt: { lt: now }, extraTime: { some: { ...mine, until: { gte: now, lt: until } } } }] }, orderBy: { dueAt: "asc" }, take: 200, include: { extraTime: { where: mine }, class: { select: { course: { select: { title: true } } } }, submissions: { where: { enrolmentId: { in: [...studies.values()] }, submittedAt: { not: null } }, select: { enrolmentId: true } } } }),
  ]);
  return [
    ...sessions.map((s): CalendarItem => ({ id: s.id, at: s.startsAt, kind: "session", title: s.title, course: s.class.course.title, note: s.kind === "PRACTICAL" ? "Practical session" : "Live class", href: teaches.has(s.classId) ? `/teach/${s.classId}/sessions` : `/learn/${s.classId}` })),
    ...work.map((a): CalendarItem => ({ id: a.id, at: dueFor(a.dueAt, a.extraTime)!, kind: "work", title: a.title, course: a.class.course.title, note: teaches.has(a.classId) ? "Students hand in" : a.submissions.length ? "Handed in" : "Hand in", href: teaches.has(a.classId) ? `/teach/${a.classId}/assessments/${a.id}` : `/learn/${a.classId}/assess/${a.id}` })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
}
