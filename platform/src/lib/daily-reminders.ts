// The reminders sent each morning (api/reminders). Each is claimed before it is sent, so asking twice never reminds twice.
import { prisma } from "@/lib/db";
import { formatUsd } from "@/lib/fees";
import { dueFor } from "@/lib/due";
import { feeStatuses } from "@/lib/fees-data";
import { formatDate, formatDateTime } from "@/lib/format";
import { classMemberIds, notify } from "@/lib/notify";

const HOUR = 60 * 60 * 1000, DAY = 24 * HOUR;
// A balance: a week before it is due. Lessons: after a week away, at most weekly, and no longer after five weeks.
const FEE_DAYS = 7, AWAY_DAYS = 7, GONE_DAYS = 35;

// Work not handed in, about a day before it is due.
export async function remindOfWorkDue(now = new Date()): Promise<number> {
  const due = await prisma.assessment.findMany({
    where: { status: "OPEN", remindedAt: null, dueAt: { gt: now, lt: new Date(now.getTime() + 30 * HOUR) }, class: { status: { not: "ENDED" } } },
    include: { class: { include: { course: true } }, extraTime: { select: { until: true, enrolment: { select: { userId: true } } } }, submissions: { where: { submittedAt: { not: null } }, select: { enrolment: { select: { userId: true } } } } },
  });
  let told = 0;
  for (const a of due) {
    if (!(await prisma.assessment.updateMany({ where: { id: a.id, remindedAt: null }, data: { remindedAt: now } })).count) continue;
    // Whoever was given more time is reminded before their own date.
    const done = new Set([...a.submissions, ...a.extraTime.filter((x) => x.until > a.dueAt!)].map((s) => s.enrolment.userId));
    const waiting = (await classMemberIds(a.classId)).filter((id) => !done.has(id));
    await notify(waiting, { title: `Due soon: ${a.title}`, body: `${a.class.course.title}. Hand it in by ${formatDateTime(a.dueAt!)} (Liberia time).`, href: `/learn/${a.classId}/assess/${a.id}` });
    told += waiting.length;
  }
  const later = await prisma.extraTime.findMany({
    where: { remindedAt: null, until: { gt: now, lt: new Date(now.getTime() + 30 * HOUR) }, assessment: { status: "OPEN" }, enrolment: { status: "ACTIVE", user: { status: "ACTIVE" }, class: { status: { not: "ENDED" } } } },
    include: { enrolment: { select: { userId: true } }, assessment: { include: { class: { include: { course: true } }, submissions: { where: { submittedAt: { not: null } }, select: { enrolmentId: true } } } } },
  });
  for (const x of later) {
    const a = x.assessment;
    // The class's date was moved past theirs, or they have handed it in: nothing to say.
    if (dueFor(a.dueAt, [x]) !== x.until || a.submissions.some((s) => s.enrolmentId === x.enrolmentId)) continue;
    if (!(await prisma.extraTime.updateMany({ where: { assessmentId: a.id, enrolmentId: x.enrolmentId, remindedAt: null }, data: { remindedAt: now } })).count) continue;
    if (!(await classMemberIds(a.classId)).includes(x.enrolment.userId)) continue;
    await notify(x.enrolment.userId, { title: `Due soon: ${a.title}`, body: `${a.class.course.title}. Hand it in by ${formatDateTime(x.until)} (Liberia time).`, href: `/learn/${a.classId}/assess/${a.id}` });
    told++;
  }
  return told;
}

const running = { status: "ACTIVE" as const, user: { status: "ACTIVE" as const }, class: { status: { not: "ENDED" as const } } };

// A balance that is due within a week. The amount and the date are the ones on the student's Fees page.
export async function remindOfBalances(now = new Date()): Promise<number> {
  const enrolments = await prisma.enrolment.findMany({ where: running, select: { id: true, userId: true, arrangementUntil: true, class: { select: { course: { select: { title: true } } } } } });
  const fees = await feeStatuses(enrolments.map((e) => e.id), now);
  let told = 0;
  for (const e of enrolments) {
    const f = fees.get(e.id);
    const until = f?.state === "OWING" ? f.dueAt : f?.state === "ARRANGED" ? e.arrangementUntil : null;
    if (!f || !until || f.daysLeft === null || f.daysLeft > FEE_DAYS) continue;
    const mine = await prisma.enrolment.updateMany({ where: { id: e.id, OR: [{ feeReminderFor: null }, { feeReminderFor: { not: until } }] }, data: { feeReminderFor: until } });
    if (!mine.count) continue;
    await notify(e.userId, { title: "Your balance is due soon", body: `${e.class.course.title}: ${formatUsd(f.balanceCents)} is due by ${formatDate(until)}. Open Fees to see how to pay, or to ask the finance office a question.`, href: "/fees" });
    told += 1;
  }
  return told;
}

// Someone who has not been here for a week, and has a lesson waiting.
export async function inviteBack(now = new Date()): Promise<number> {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const enrolments = await prisma.enrolment.findMany({
    where: {
      ...running, enrolledAt: { lt: ago(AWAY_DAYS) },
      user: { status: "ACTIVE", lastSeenAt: { lt: ago(AWAY_DAYS), gt: ago(GONE_DAYS) } },
      class: { status: { not: "ENDED" }, intake: { startDate: { lt: ago(AWAY_DAYS) } } },
      OR: [{ invitedBackAt: null }, { invitedBackAt: { lt: ago(AWAY_DAYS) } }],
    },
    select: { id: true, userId: true, classId: true, class: { select: { courseId: true, course: { select: { title: true } } } } },
  });
  const fees = await feeStatuses(enrolments.map((e) => e.id), now);
  const invited = new Set<string>();
  for (const e of enrolments) {
    // One invitation for each person, also when they study in two classes.
    if (!fees.get(e.id)?.hasAccess || invited.has(e.userId)) continue;
    const next = await prisma.lesson.findFirst({ where: { status: "PUBLISHED", kind: "ONLINE", module: { courseId: e.class.courseId }, progress: { none: { enrolmentId: e.id } } }, orderBy: [{ module: { sort: "asc" } }, { sort: "asc" }], select: { id: true, title: true } });
    if (!next) continue;
    const mine = await prisma.enrolment.updateMany({ where: { id: e.id, OR: [{ invitedBackAt: null }, { invitedBackAt: { lt: ago(AWAY_DAYS) } }] }, data: { invitedBackAt: now } });
    if (!mine.count) continue;
    invited.add(e.userId);
    await notify(e.userId, { title: `Your next lesson is ready: ${next.title}`, body: `${e.class.course.title}. Go on where you stopped. If something is difficult, ask your lecturer under the lesson.`, href: `/learn/${e.classId}/${next.id}` });
  }
  return invited.size;
}
