// The work waiting for office staff and leadership, for the home page: only what this person may do.
import { prisma } from "@/lib/db";
import { can, canDecide, supportCategoriesFor, visibleApprovalTypes, type Role } from "@/lib/permissions";

export type Waiting = { count: number; label: string; href: string };

export async function waitingFor(role: Role): Promise<Waiting[]> {
  const types = visibleApprovalTypes(role).filter((t) => canDecide(role, t));
  const topics = supportCategoriesFor(role);
  const none = Promise.resolve(0);
  const s = (n: number, one: string, many: string) => (n === 1 ? one : many);
  const [approvals, payments, refunds, help, lessons, noLecturer, reports, problems, passwords] = await Promise.all([
    types.length ? prisma.approvalRequest.count({ where: { status: "PENDING", type: { in: types } } }) : none,
    can(role, "finance.manage") ? prisma.payment.count({ where: { status: "SUBMITTED" } }) : none,
    can(role, "finance.manage") ? prisma.refund.count({ where: { status: "APPROVED" } }) : none,
    topics.length ? prisma.supportTicket.count({ where: { status: "OPEN", category: { in: topics } } }) : none,
    can(role, "content.review") ? prisma.lesson.count({ where: { status: "PUBLISHED", checkedAt: null } }) : none,
    // Students are enrolled, but nobody is assigned to teach them.
    can(role, "setup.manage") ? prisma.courseClass.count({ where: { status: { not: "ENDED" }, enrolments: { some: { status: "ACTIVE" } }, staff: { none: { role: "LECTURER" } } } }) : none,
    can(role, "people.moderate") ? prisma.personReport.count({ where: { handledAt: null } }) : none,
    can(role, "system.view") ? prisma.appError.count() : none,
    can(role, "users.resetPassword") ? prisma.user.count({ where: { passwordHelpAt: { not: null }, status: "ACTIVE" } }) : none,
  ]);
  return [
    { count: approvals, label: s(approvals, "request to decide", "requests to decide"), href: "/admin/approvals" },
    { count: payments, label: s(payments, "payment to check", "payments to check"), href: "/finance/payments" },
    { count: refunds, label: s(refunds, "refund to pay out", "refunds to pay out"), href: "/finance/refunds" },
    { count: help, label: s(help, "help request to answer", "help requests to answer"), href: "/admin/support" },
    { count: passwords, label: s(passwords, "person needs a new password", "people need a new password"), href: "/admin/users?show=password" },
    { count: noLecturer, label: s(noLecturer, "class with students but no lecturer", "classes with students but no lecturer"), href: "/admin/classes" },
    { count: lessons, label: s(lessons, "new lesson to check", "new lessons to check"), href: "/admin/content" },
    { count: reports, label: s(reports, "report about a person", "reports about people"), href: "/admin/conduct" },
    { count: problems, label: s(problems, "problem in System health", "problems in System health"), href: "/admin/system" },
  ].filter((i) => i.count > 0);
}
