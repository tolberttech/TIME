// Reminds students once, about a day before, of work they have not handed in.
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { classMemberIds, notify } from "@/lib/notify";

const HOUR = 60 * 60 * 1000;

export async function remindOfWorkDue(now = new Date()): Promise<number> {
  const due = await prisma.assessment.findMany({
    where: { status: "OPEN", remindedAt: null, dueAt: { gt: now, lt: new Date(now.getTime() + 30 * HOUR) }, class: { status: { not: "ENDED" } } },
    include: { class: { include: { course: true } }, submissions: { where: { submittedAt: { not: null } }, select: { enrolment: { select: { userId: true } } } } },
  });
  let told = 0;
  for (const a of due) {
    // Whoever marks it first sends the reminder, so asking twice never reminds twice.
    if (!(await prisma.assessment.updateMany({ where: { id: a.id, remindedAt: null }, data: { remindedAt: now } })).count) continue;
    const done = new Set(a.submissions.map((s) => s.enrolment.userId));
    const waiting = (await classMemberIds(a.classId)).filter((id) => !done.has(id));
    await notify(waiting, { title: `Due soon: ${a.title}`, body: `${a.class.course.title}. Hand it in by ${formatDateTime(a.dueAt!)} (Liberia time).`, href: `/learn/${a.classId}/assess/${a.id}` });
    told += waiting.length;
  }
  return told;
}
