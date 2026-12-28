import Link from "next/link";
import { FindBox } from "@/components/find-box";
import { OfficeHome } from "@/components/home";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { adminPages } from "@/lib/admin-pages";
import { can, ROLE_LABEL, ROLES } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";
import { waitingFor } from "@/lib/todo";

export const metadata = { title: "Administration" };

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
      <FindBox />
      <OfficeHome items={waiting} />
      <div className="directory">
        {adminPages(user.role).map((g) => (
          <section className="card" key={g.title} aria-label={g.title}>
            <h2>{g.title}</h2>
            <ul>{g.links.map(({ href, name, what }) => <li key={href}><Link href={href}><b>{name}</b><span>{what}</span></Link></li>)}</ul>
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
