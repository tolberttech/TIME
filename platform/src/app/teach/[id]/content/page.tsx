import Link from "next/link";
import { changeModuleAction, createModuleAction, deleteLessonAction, publishDraftsAction, unpublishLessonAction } from "@/app/teaching-actions";
import { Icon } from "@/components/icons";
import { KindPill, TeachNav } from "@/components/learning";
import { MoveButtons } from "@/components/move-buttons";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { isHard, share } from "@/lib/practice";
import { practiceResults } from "@/lib/practice-data";

export const metadata = { title: "Lessons" };

const STATUS = { DRAFT: ["plain", "Draft"], IN_REVIEW: ["plain", "Draft"], PUBLISHED: ["ok", "Published"] } as const;

export default async function Content({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { access, cls } = await requireClassStaff(id, "content.edit");
  const modules = await prisma.module.findMany({ where: { courseId: cls.courseId }, orderBy: { sort: "asc" }, include: { lessons: { orderBy: { sort: "asc" }, include: { _count: { select: { files: true } }, practice: { select: { id: true } } } } } });
  const all = modules.flatMap((m) => m.lessons);
  const results = await practiceResults(id, all.flatMap((l) => l.practice.map((q) => q.id)));
  const drafts = all.filter((l) => l.status !== "PUBLISHED").length;
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}`}>{cls.course.title}</Link></p>
        <h1>Lessons</h1>
        <p className="muted">These lessons belong to the course, so every class of {cls.course.title} shares them. Students see a lesson as soon as you publish it. TIME checks new lessons afterwards and can remove one that is wrong.</p>
        <TeachNav classId={id} access={access} />
        <Notices params={await searchParams} />
        {drafts > 0 && <form action={publishDraftsAction}><input type="hidden" name="classId" value={id} /><button className="btn" type="submit">Publish {drafts === 1 ? "the draft lesson" : `all ${drafts} draft lessons`}</button></form>}
      </div>

      {modules.map((m, mi) => (
        <section className="stack" key={m.id} aria-label={m.title}>
          <div className="row between">
            <h2>{m.title}</h2>
            <div className="row">
              <MoveButtons classId={id} id={m.id} title={m.title} first={mi === 0} last={mi === modules.length - 1} />
              <details className="rename">
                <summary className="btn ghost sm">Rename</summary>
                <form className="inline-form" action={changeModuleAction}>
                  <input type="hidden" name="classId" value={id} /><input type="hidden" name="id" value={m.id} />
                  <label className="skip" htmlFor={`m-${m.id}`}>New title for {m.title}</label>
                  <input id={`m-${m.id}`} name="title" type="text" required maxLength={120} defaultValue={m.title} />
                  <button className="btn sm" type="submit">Save</button>
                  {m.lessons.length === 0 && <button className="btn danger sm" type="submit" name="remove" value="yes">Remove module</button>}
                </form>
              </details>
            </div>
          </div>
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>Lesson</th><th>Kind</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {m.lessons.map((l, li) => {
                const [cls2, label] = STATUS[l.status];
                const tried = l.practice.map((q) => results.get(q.id) ?? { tried: 0, first: 0 });
                const total = tried.reduce((n, t) => ({ tried: n.tried + t.tried, first: n.first + t.first }), { tried: 0, first: 0 });
                return (
                  <tr key={l.id}>
                    <td>{l.title}{l.minutes ? <span className="muted small"> · {l.minutes} min</span> : null}{l._count.files ? <span className="muted small"> · {l._count.files} {l._count.files === 1 ? "file" : "files"}</span> : null}
                      {total.tried > 0 && <><br /><span className="muted small">Practice: {share(total)}% right on the first try</span>{tried.some(isHard) && <span className="pill wait" style={{ marginLeft: 8 }}>Teach again</span>}</>}</td>
                    <td><KindPill kind={l.kind} /></td>
                    <td><span className={`pill ${cls2}`}>{label}</span></td>
                    <td>
                      <div className="row">
                        <MoveButtons classId={id} id={l.id} title={l.title} first={li === 0} last={li === m.lessons.length - 1} />
                        <Link className="btn ghost sm" href={`/teach/${id}/content/${l.id}`} aria-label={`Edit ${l.title}`}>Edit</Link>
                        <Link className="btn ghost sm" href={`/teach/${id}/content/${l.id}/practice`} aria-label={`Practice questions for ${l.title}`}>Practice ({l.practice.length})</Link>
                        {l.status === "DRAFT" && <form action={deleteLessonAction}><input type="hidden" name="classId" value={id} /><input type="hidden" name="lessonId" value={l.id} /><button className="btn ghost sm" type="submit">Delete</button></form>}
                        {l.status === "PUBLISHED" && <form action={unpublishLessonAction}><input type="hidden" name="classId" value={id} /><input type="hidden" name="lessonId" value={l.id} /><button className="btn ghost sm" type="submit">Take back to draft</button></form>}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {m.lessons.length === 0 && <tr><td colSpan={4}>No lessons in this module yet.</td></tr>}
            </tbody>
          </table></div>
        </section>
      ))}

      <div className="row">
        {modules.length > 0 && <Link className="btn" href={`/teach/${id}/content/new`}>Write a lesson</Link>}
        <Link className="btn ghost" href={`/teach/${id}/content/generate`}><Icon name="spark" size={18} />Generate lessons</Link>
      </div>
      <form className="card form" action={createModuleAction}>
        <h2>Add a module</h2>
        <p className="muted small">A module groups lessons, for example one week of the course.</p>
        <input type="hidden" name="classId" value={id} />
        <div className="field"><label htmlFor="module-title">Module title</label><input id="module-title" name="title" type="text" required maxLength={120} placeholder="Week 1: Getting started" /></div>
        <div><button className="btn ghost" type="submit">Add module</button></div>
      </form>
    </div>
  );
}
