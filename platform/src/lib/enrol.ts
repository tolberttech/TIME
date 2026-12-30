// Puts a student in a class: the same steps whether their application was approved or the office added them.
import { UserProblem } from "@/lib/action-helpers";
import { studentNumber } from "@/lib/academics";
import type { Prisma } from "@/generated/prisma/client";

export async function enrolStudent(tx: Prisma.TransactionClient, userId: string, classId: string, county?: string) {
  const cls = await tx.courseClass.findUnique({
    where: { id: classId },
    include: { course: true, intake: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
  });
  if (!cls) throw new UserProblem("That class no longer exists.");
  if (cls.capacity !== null && cls._count.enrolments >= cls.capacity) throw new UserProblem("That class is full. Raise its capacity or reject the application.");
  const before = await tx.enrolment.findUnique({ where: { userId_classId: { userId, classId } } });
  const enrolment = await tx.enrolment.upsert({ where: { userId_classId: { userId, classId } }, create: { userId, classId }, update: { status: "ACTIVE" } });
  // A new enrolment is charged the course's tuition. Re-joining a class is not charged twice.
  if (!before && cls.course.tuitionUsd) {
    await tx.charge.create({ data: { enrolmentId: enrolment.id, kind: "TUITION", description: `Tuition: ${cls.course.title}, ${cls.intake.name}`, amountCents: cls.course.tuitionUsd * 100 } });
  }
  const student = await tx.user.findUniqueOrThrow({ where: { id: userId } });
  let number = student.studentNumber;
  if (!number) {
    const [{ n }] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('student_number_seq') AS n`;
    number = studentNumber(new Date().getUTCFullYear(), Number(n));
  }
  await tx.user.update({ where: { id: userId }, data: { studentNumber: number, county: county ?? student.county } });
  return { student, number, cls };
}

// Takes out an enrolment that has nothing recorded on it, such as a student added by mistake, together
// with its charge. The condition is part of the deletion, so nothing recorded in the same moment is lost.
export async function deleteUnusedEnrolment(tx: Pick<Prisma.TransactionClient, "enrolment">, id: string): Promise<boolean> {
  const none = { none: {} };
  return (await tx.enrolment.deleteMany({ where: { id, evaluatedAt: null, payments: none, refunds: none, progress: none, attendance: none, submissions: none, result: null, certificate: null, sponsorship: null } })).count > 0;
}

// Moves a student to the same course's class on other days, in the same intake. It is the same enrolment, so
// lessons done, attendance, tuition and payments go with it and nothing is charged again. Work handed in and
// marks belong to the assessments of the class, so a student who has any stays where they are.
export async function moveEnrolment(tx: Prisma.TransactionClient, enrolmentId: string, fromId: string, toId: string) {
  const enrolment = await tx.enrolment.findFirst({ where: { id: enrolmentId, classId: fromId, status: "ACTIVE" }, include: { user: { select: { name: true } }, class: true } });
  if (!enrolment) throw new UserProblem("One student is no longer in this class.");
  const { name } = enrolment.user;
  // Moves into one class wait for each other, so its last place is given once.
  await tx.$queryRaw`SELECT 1 FROM course_class WHERE id = ${toId} FOR UPDATE`;
  const to = await tx.courseClass.findFirst({
    where: { id: toId, NOT: { id: fromId }, courseId: enrolment.class.courseId, intakeId: enrolment.class.intakeId, status: { not: "ENDED" } },
    include: { _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
  });
  if (!to) throw new UserProblem("Choose a class of the same course and intake that has not ended.");
  if (to.capacity !== null && to._count.enrolments >= to.capacity) throw new UserProblem("That class is full. Raise its places first.");
  if (await tx.enrolment.findUnique({ where: { userId_classId: { userId: enrolment.userId, classId: toId } } })) throw new UserProblem(`${name} is or was already a student in that class.`);
  if (await tx.classStaff.findUnique({ where: { classId_userId: { classId: toId, userId: enrolment.userId } } })) throw new UserProblem(`${name} teaches that class, so they cannot also be its student.`);
  // The conditions are part of the change, so work handed in at the same moment is not left behind.
  const moved = await tx.enrolment.updateMany({ where: { id: enrolmentId, classId: fromId, status: "ACTIVE", submissions: { none: {} }, result: null, certificate: null }, data: { classId: toId } });
  if (!moved.count) throw new UserProblem(`${name} has already handed in work in this class, so their marks would be lost.`);
  // More time given for this class's assessments means nothing in the other one.
  await tx.extraTime.deleteMany({ where: { enrolmentId } });
  return { userId: enrolment.userId, name };
}
