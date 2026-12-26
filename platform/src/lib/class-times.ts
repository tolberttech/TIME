// The coming classes of one person, as a student or on the staff, with when they want to be reminded.
import { prisma } from "./db";
import { feeStatuses } from "./fees-data";
import type { ClassTimes } from "./reminder-rules";

const AHEAD_MS = 60 * 24 * 60 * 60 * 1000;
const MOST = 60;

export async function classTimes(user: { id: string; role: string }): Promise<ClassTimes> {
  const [me, enrolments, staff] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { classReminders: true, classAlarm: true } }),
    prisma.enrolment.findMany({ where: { userId: user.id, status: "ACTIVE", class: { status: { not: "ENDED" } } }, select: { id: true, classId: true } }),
    // As everywhere else, only assignments that match the person's current role count.
    user.role === "LECTURER" || user.role === "FACILITATOR" ? prisma.classStaff.findMany({ where: { userId: user.id, role: user.role, class: { status: { not: "ENDED" } } }, select: { classId: true } }) : [],
  ]);
  const reminders = me.classReminders;
  if (!enrolments.length && !staff.length) return { reminders, alarm: me.classAlarm, sessions: [] };
  // A class whose fees block access keeps its sessions hidden, so it does not remind either.
  const fees = await feeStatuses(enrolments.map((e) => e.id));
  const studies = enrolments.filter((e) => fees.get(e.id)?.hasAccess).map((e) => e.classId);
  const teaches = staff.map((s) => s.classId);
  const sessions = await prisma.classSession.findMany({
    where: { classId: { in: [...studies, ...teaches] }, startsAt: { gt: new Date(), lt: new Date(Date.now() + AHEAD_MS) } },
    orderBy: { startsAt: "asc" }, take: MOST,
    select: { id: true, title: true, kind: true, startsAt: true, classId: true, class: { select: { course: { select: { title: true } } } } },
  });
  return {
    reminders, alarm: me.classAlarm,
    sessions: sessions.map((s) => ({ id: s.id, title: s.title, course: s.class.course.title, kind: s.kind, startsAt: s.startsAt.getTime(), href: studies.includes(s.classId) ? `/learn/${s.classId}` : `/teach/${s.classId}` })),
  };
}
