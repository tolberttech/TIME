import Link from "next/link";
import { OfficeHome } from "@/components/home";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { can, ROLE_LABEL, ROLES, seesApprovals, supportCategoriesFor, type Role } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";
import { waitingFor } from "@/lib/todo";

export const metadata = { title: "Administration" };

// Every administration page this person may open, in groups, each with what it is for.
const pages = (role: Role): { title: string; links: [show: boolean, href: string, name: string, what: string][] }[] => [
  { title: "Classes and teaching", links: [
    [can(role, "enrolments.view"), "/admin/classes", "Classes", "Add people, assign lecturers, open or close applications"],
    [can(role, "classrooms.view"), "/admin/classrooms", "Classrooms", "Look inside any class: chat, lessons, files and marks"],
    [can(role, "content.review"), "/admin/content", "New lessons", "Check what lecturers have posted"],
    [can(role, "setup.manage"), "/admin/setup", "Intakes and centres", "Dates to register and places to study"],
    [can(role, "results.review"), "/admin/evaluations", "Evaluations", "What students say about their classes"],
  ] },
  { title: "People", links: [
    [can(role, "users.view"), "/admin/users", "Accounts", "Find anyone and see their role"],
    [seesApprovals(role), "/admin/approvals", "Approvals", "Accept or refuse requests"],
    [supportCategoriesFor(role).length > 0, "/admin/support", "Help desk", "Answer people who ask for help"],
    [can(role, "people.moderate"), "/admin/conduct", "Reported people", "Look into reports about someone"],
    [can(role, "sponsors.manage"), "/admin/sponsors", "Sponsors", "Who pays for which student"],
  ] },
  { title: "Records", links: [
    [can(role, "certificates.view"), "/admin/certificates", "Certificates", "Issue, find and check certificates"],
    [can(role, "records.view") || can(role, "finance.view"), "/admin/reports", "Reports", "Lists to download"],
    [can(role, "finance.view"), "/finance", "Finance", "Payments, balances and refunds"],
    [can(role, "activity.view"), "/admin/activity", "Activity", "Who did what, and when"],
    [can(role, "system.view"), "/admin/system", "System health", "Whether everything is working"],
  ] },
];

export default async function AdminOverview() {
  const user = await requireCapability("admin.area");
  const seeActivity = can(user.role, "activity.view");
  const [waiting, byRole, suspended, recent, classCount, enrolled] = await Promise.all([
    waitingFor(user.role),
    prisma.user.groupBy({ by: ["role"], _count: true }),
    prisma.user.count({ where: { status: "SUSPENDED" } }),
    seeActivity ? prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 5 }) : Promise.resolve([]),
    prisma.courseClass.count({ where: { enrolments: { some: { status: "ACTIVE" } } } }),
    prisma.enrolment.count({ where: { status: "ACTIVE" } }),
  ]);
  const count = new Map(byRole.map((r) => [r.role, r._count]));
  const total = byRole.reduce((n, r) => n + r._count, 0);
  return (
    <div className="stack lg">
      <h1>Administration</h1>
      <OfficeHome items={waiting} />
      <div className="directory">
        {pages(user.role).map((g) => ({ ...g, links: g.links.filter(([show]) => show) })).filter((g) => g.links.length > 0).map((g) => (
          <section className="card" key={g.title} aria-label={g.title}>
            <h2>{g.title}</h2>
            <ul>{g.links.map(([, href, name, what]) => <li key={href}><Link href={href}><b>{name}</b><span>{what}</span></Link></li>)}</ul>
          </section>
        ))}
      </div>
      <section className="stack" aria-labelledby="now-h">
        <h2 id="now-h">TIME today</h2>
        <p>{enrolled} {enrolled === 1 ? "student" : "students"} enrolled in {classCount} {classCount === 1 ? "class" : "classes"} · {total} {total === 1 ? "account" : "accounts"}{suspended ? `, ${suspended} suspended` : ""}</p>
        <details>
          <summary>Accounts by role</summary>
          <div tabIndex={0} className="table-wrap" style={{ marginTop: 10 }}><table>
            <thead><tr><th>Role</th><th>Accounts</th></tr></thead>
            <tbody>{ROLES.map((r) => <tr key={r}><td>{ROLE_LABEL[r]}</td><td>{count.get(r) ?? 0}</td></tr>)}</tbody>
          </table></div>
        </details>
      </section>
      {seeActivity && (
        <section className="stack" aria-labelledby="recent-h">
          <div className="row between"><h2 id="recent-h">Latest activity</h2><Link href="/admin/activity">See all activity</Link></div>
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>When</th><th>What happened</th></tr></thead>
            <tbody>{recent.map((a) => <tr key={a.id}><td className="nowrap">{formatDateTime(a.createdAt)}</td><td>{a.summary}</td></tr>)}</tbody>
          </table></div>
        </section>
      )}
    </div>
  );
}
