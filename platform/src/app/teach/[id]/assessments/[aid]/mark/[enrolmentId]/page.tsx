import Link from "next/link";
import { notFound } from "next/navigation";
import { markAction } from "@/app/assessment-actions";
import { CommentsAgain } from "@/components/comments-again";
import { KeepDraft } from "@/components/keep-draft";
import { LessonBody } from "@/components/learning";
import { LessonFiles } from "@/components/lesson-files";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { commentsAgain } from "@/lib/comments";
import { prisma } from "@/lib/db";
import { asRefs, withFiles } from "@/lib/lesson-files";
import { asGuide } from "@/lib/marking-guide";

export const metadata = { title: "Mark work" };

export default async function Mark({ params, searchParams }: { params: Promise<{ id: string; aid: string; enrolmentId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, aid, enrolmentId } = await params;
  const { user } = await requireClassStaff(id, "assessments.manage");
  const [a, enrolment] = await Promise.all([
    prisma.assessment.findFirst({ where: { id: aid, classId: id, kind: { not: "QUIZ" } } }),
    prisma.enrolment.findFirst({ where: { id: enrolmentId, classId: id, status: "ACTIVE" }, include: { user: true } }),
  ]);
  if (!a || !enrolment) notFound();
  const sub = await prisma.submission.findUnique({ where: { assessmentId_enrolmentId: { assessmentId: aid, enrolmentId } }, include: withFiles });
  const guide = asGuide(a.guide);
  // The next student whose work is waiting, so a lecturer can go straight on.
  const waiting = await prisma.submission.count({ where: { assessmentId: aid, submittedAt: { not: null }, score: null, enrolment: { status: "ACTIVE" }, enrolmentId: { not: enrolmentId } } });
  // Only what this lecturer wrote, to other students, on any of their work.
  const wrote = await prisma.submission.findMany({ where: { gradedById: user.id, feedback: { not: null }, enrolmentId: { not: enrolmentId } }, orderBy: { gradedAt: "desc" }, take: 200, select: { feedback: true, assessmentId: true, enrolment: { select: { user: { select: { name: true } } } } } });
  const comments = commentsAgain(wrote.map((w) => ({ feedback: w.feedback ?? "", student: w.enrolment.user.name, here: w.assessmentId === aid })));
  const marked = sub?.score !== null && sub?.score !== undefined;
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/assessments/${aid}`}>{a.title}</Link></p>
        <h1>{enrolment.user.name}</h1>
        <p className="muted">{enrolment.user.studentNumber ?? ""} · {a.title} · out of {a.maxScore} · <Link href={`/teach/${id}/students/${enrolmentId}`}>Their progress</Link></p>
        <Notices params={await searchParams} />
      </div>
      {a.kind === "WRITTEN" && (
        <section className="card stack" aria-labelledby="answer-h">
          <h2 id="answer-h">The student's answer</h2>
          {sub?.text ? <LessonBody text={sub.text} /> : !sub?.files.length && !sub?.link && <p className="muted">Nothing has been handed in.</p>}
          <LessonFiles files={asRefs(sub?.files ?? [])} label="Files the student handed in" voice="Recording from the student" />
          {sub?.link && <p className="small">Link from the student: <a href={sub.link} target="_blank" rel="noopener noreferrer">{sub.link}</a></p>}
        </section>
      )}
      <form className="card form" action={markAction}>
        <input type="hidden" name="classId" value={id} /><input type="hidden" name="assessmentId" value={aid} /><input type="hidden" name="enrolmentId" value={enrolmentId} />
        {guide ? (
          <fieldset className="stack">
            <legend>Marks for each part, out of {a.maxScore} in all</legend>
            {guide.map((g, i) => <div className="field" key={i}><label htmlFor={`part-${i}`}>{g.label} <span className="muted">(0 to {g.points})</span></label><input id={`part-${i}`} name={`part-${i}`} type="text" inputMode="decimal" required maxLength={6} defaultValue={sub?.parts[i] ?? ""} /></div>)}
            <p className="hint">The total is added up for you.</p>
          </fieldset>
        ) : <div className="field"><label htmlFor="score">Marks out of {a.maxScore}</label><input id="score" name="score" type="text" inputMode="decimal" required maxLength={6} defaultValue={marked ? String(sub!.score) : ""} /></div>}
        <div className="field"><label htmlFor="feedback">Feedback for the student <span className="muted">(optional)</span></label><textarea id="feedback" name="feedback" maxLength={2000} defaultValue={sub?.feedback ?? ""} /></div>
        {comments.length > 0 && <CommentsAgain key={`c-${enrolmentId}`} comments={comments} field="feedback" />}
        {marked && <div className="field"><label htmlFor="reason">Reason for changing the mark</label><input id="reason" name="reason" type="text" maxLength={500} aria-describedby="reason-hint" /><span className="hint" id="reason-hint">Needed if the mark changes. It is recorded in the activity log.</span></div>}
        <KeepDraft key={enrolmentId} userId={user.id} id={`mark:${aid}:${enrolmentId}`} base={sub?.gradedAt?.toISOString() ?? ""} done="saved" />
        <div className="row"><button className="btn" type="submit">Save mark</button>{waiting > 0 && <button className="btn ghost" type="submit" name="next" value="yes">Save and mark the next ({waiting} waiting)</button>}</div>
      </form>
    </div>
  );
}
