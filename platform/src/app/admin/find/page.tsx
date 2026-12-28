import Link from "next/link";
import { FindBox } from "@/components/find-box";
import { classLabel } from "@/lib/academics";
import { adminPages } from "@/lib/admin-pages";
import { prisma } from "@/lib/db";
import { can, ROLE_LABEL } from "@/lib/permissions";
import { contactOf, normalisePhone } from "@/lib/phone";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Find" };
const MOST = 12;

export default async function Find({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("admin.area");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const has = (field: string) => ({ [field]: { contains: q, mode: "insensitive" as const } });
  const seePeople = can(me.role, "users.view"), seeFees = can(me.role, "finance.view");
  const [people, classes] = q ? await Promise.all([
    seePeople || seeFees ? prisma.user.findMany({
      where: { ...(seePeople ? {} : { enrolments: { some: {} } }), OR: [has("name"), ...(seePeople ? [has("email")] : []), has("studentNumber"), ...(normalisePhone(q) ? [{ phoneKey: normalisePhone(q) }] : [])] },
      orderBy: { name: "asc" }, take: MOST + 1,
      include: { enrolments: { where: { status: "ACTIVE" }, select: { class: { select: { course: { select: { title: true } } } } } } },
    }) : [],
    can(me.role, "enrolments.view") ? prisma.courseClass.findMany({
      // Every word must be somewhere in the class: "quickbooks saturday" is not looked for as one phrase.
      where: { AND: q.split(/\s+/).map((w) => { const c = { contains: w, mode: "insensitive" as const }; return { OR: [{ course: { title: c } }, { intake: { name: c } }, { staff: { some: { user: { name: c } } } }] }; }) },
      orderBy: { intake: { startDate: "desc" } }, take: MOST + 1,
      include: { course: true, intake: true, _count: { select: { enrolments: { where: { status: "ACTIVE" } } } } },
    }) : [],
  ]) : [[], []];
  const words = q.toLowerCase();
  const pages = words ? adminPages(me.role).flatMap((g) => g.links).filter((l) => `${l.name} ${l.what}`.toLowerCase().includes(words)) : [];
  const personHref = (p: { id: string; name: string }) => can(me.role, "people.control") ? `/admin/users/${p.id}` : seePeople ? `/admin/users?${new URLSearchParams({ q: p.name })}` : `/finance/students?${new URLSearchParams({ q: p.name })}`;
  const more = <p className="small muted">There are more. Write a longer name to narrow it down.</p>;
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Find</h1>
        <FindBox q={q} />
        {q && !people.length && !classes.length && !pages.length && <p className="card">Nothing was found for “{q}”. Try part of a name, a phone number or a student number.</p>}
      </div>
      {people.length > 0 && (
        <section className="card directory-list" aria-label="People">
          <h2>People</h2>
          <ul>{people.slice(0, MOST).map((p) => (
            <li key={p.id}><Link href={personHref(p)}><b>{p.name}</b><span>{[ROLE_LABEL[p.role], p.studentNumber, seePeople ? contactOf(p) : null, p.enrolments.map((e) => e.class.course.title).join(", "), p.status === "SUSPENDED" ? "suspended" : null].filter(Boolean).join(" · ")}</span></Link></li>
          ))}</ul>
          {people.length > MOST && more}
        </section>
      )}
      {classes.length > 0 && (
        <section className="card directory-list" aria-label="Classes">
          <h2>Classes</h2>
          <ul>{classes.slice(0, MOST).map((c) => (
            <li key={c.id}><Link href={`/admin/classes/${c.id}`}><b>{classLabel(c)}</b><span>{c._count.enrolments} {c._count.enrolments === 1 ? "student" : "students"}</span></Link></li>
          ))}</ul>
          {classes.length > MOST && more}
        </section>
      )}
      {pages.length > 0 && (
        <section className="card directory-list" aria-label="Pages">
          <h2>Pages</h2>
          <ul>{pages.map((l) => <li key={l.href}><Link href={l.href}><b>{l.name}</b><span>{l.what}</span></Link></li>)}</ul>
        </section>
      )}
    </div>
  );
}
