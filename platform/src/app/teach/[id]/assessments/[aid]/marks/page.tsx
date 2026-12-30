import Link from "next/link";
import { notFound } from "next/navigation";
import { saveMarksAction } from "@/app/assessment-actions";
import { KeepDraft } from "@/components/keep-draft";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";

export const metadata = { title: "Enter marks" };

// One sheet for the whole class: the marks of a paper exam or practical, typed in one go.
export default async function MarkSheet({ params, searchParams }: { params: Promise<{ id: string; aid: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, aid } = await params;
  const { user } = await requireClassStaff(id, "assessments.manage");
  const a = await prisma.assessment.findFirst({ where: { id: aid, classId: id, kind: "OFFLINE" }, include: { submissions: true } });
  if (!a || a.guide) notFound();
  const enrolments = await prisma.enrolment.findMany({ where: { classId: id, status: "ACTIVE" }, include: { user: true }, orderBy: { user: { name: "asc" } } });
  const given = new Map(a.submissions.filter((s) => s.score !== null).map((s) => [s.enrolmentId, s.score!]));
  const left = enrolments.filter((e) => !given.has(e.id)).length;
  return (
    <div className="stack lg" style={{ maxWidth: 640 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/assessments/${aid}`}>{a.title}</Link></p>
        <h1>Enter marks</h1>
        <p className="muted">{a.title} · out of {a.maxScore}. Leave a box empty for a student who has no mark yet.</p>
        <Notices params={await searchParams} />
      </div>
      {enrolments.length === 0 ? <p className="card">No students are enrolled in this class yet.</p> : (
        <form className="card form" action={saveMarksAction}>
          <input type="hidden" name="classId" value={id} /><input type="hidden" name="assessmentId" value={aid} />
          <ul className="mark-sheet">
            {enrolments.map((e) => (
              <li key={e.id}>
                <label htmlFor={`m-${e.id}`}>{e.user.name}<br /><span className="muted small">{e.user.studentNumber ?? ""}</span></label>
                {given.has(e.id)
                  ? <span><strong>{given.get(e.id)}</strong> <Link className="small" href={`/teach/${id}/assessments/${aid}/mark/${e.id}`} aria-label={`Change the mark of ${e.user.name}`}>Change</Link></span>
                  : <input id={`m-${e.id}`} name={`m-${e.id}`} type="text" inputMode="decimal" maxLength={6} autoComplete="off" />}
              </li>
            ))}
          </ul>
          {left > 0 ? <><KeepDraft userId={user.id} id={`marks:${aid}`} base={String(given.size)} done="saved" /><div><button className="btn" type="submit">Save marks</button></div></> : <p className="notice ok">Every student has a mark.</p>}
        </form>
      )}
    </div>
  );
}
