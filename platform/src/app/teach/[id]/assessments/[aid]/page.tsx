import Link from "next/link";
import { notFound } from "next/navigation";
import { changeDueAction, addQuestionAction, addQuestionListAction, copyAssessmentAction, deleteQuestionAction, giveTimeAction, remindClassAction, resetAttemptAction, saveGuideAction, showAnswersAction, setAssessmentStatusAction } from "@/app/assessment-actions";
import { GuideTable } from "@/components/marking-guide";
import { Notices } from "@/components/notice";
import { QuestionAnswers, QuestionFields } from "@/components/question-fields";
import { QuestionList } from "@/components/question-list";
import { LIST_MAX } from "@/lib/question-list";
import { classLabel } from "@/lib/academics";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { dueFor, isOver } from "@/lib/due";
import { formatDateTime } from "@/lib/format";
import { CATEGORY_LABEL, isCorrect } from "@/lib/grading";
import { asGuide, guideText } from "@/lib/marking-guide";

export const metadata = { title: "Assessment" };

const STATUS = { DRAFT: ["plain", "Draft"], OPEN: ["ok", "Open"], CLOSED: ["bad", "Closed"] } as const;

export default async function AssessmentPage({ params, searchParams }: { params: Promise<{ id: string; aid: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, aid } = await params;
  const { user, access } = await requireClassStaff(id, "assessments.manage");
  const a = await prisma.assessment.findFirst({ where: { id: aid, classId: id }, include: { questions: { orderBy: { sort: "asc" } }, submissions: true, extraTime: true } });
  if (!a) notFound();
  const enrolments = await prisma.enrolment.findMany({ where: { classId: id, status: "ACTIVE" }, include: { user: true }, orderBy: { user: { name: "asc" } } });
  // Where a copy can go: the classes this person teaches, or any class for an administrator.
  const places = await prisma.courseClass.findMany({ where: { status: { not: "ENDED" }, ...(access === "ADMIN" ? {} : { staff: { some: { userId: user.id, role: "LECTURER" } } }) }, include: { course: true, intake: true }, orderBy: { course: { title: "asc" } } });
  const guide = asGuide(a.guide);
  const begun = a.submissions.some((s) => s.score !== null);
  const subs = new Map(a.submissions.map((s) => [s.enrolmentId, s]));
  const handedIn = a.submissions.filter((s) => s.submittedAt);
  const unfinished = a.submissions.length - handedIn.length;
  const rightCount = (q: (typeof a.questions)[number]) => handedIn.filter((s) => isCorrect(q, ((s.answers ?? {}) as Record<string, unknown>)[q.id])).length;
  // Students who can still hand it in and have not; with more time where it was given.
  const extra = (enrolmentId: string) => a.extraTime.filter((x) => x.enrolmentId === enrolmentId);
  const asked = a.status === "OPEN" && a.kind !== "OFFLINE";
  const waiting = asked ? enrolments.filter((e) => { const s = subs.get(e.id); return !s?.submittedAt && (s?.score ?? null) === null; }) : [];
  const canStill = waiting.filter((e) => !isOver(a.dueAt, extra(e.id))).length;
  const hidden = <><input type="hidden" name="classId" value={id} /><input type="hidden" name="assessmentId" value={aid} /></>;
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/assessments`}>Assessments</Link></p>
        <div className="row between"><h1>{a.title}</h1><span className={`pill ${STATUS[a.status][0]}`}>{STATUS[a.status][1]}</span></div>
        <p className="muted">{CATEGORY_LABEL[a.category]} · out of {a.maxScore}{a.timeLimitMinutes ? ` · ${a.timeLimitMinutes} minute limit` : ""}{a.dueAt ? ` · due ${formatDateTime(a.dueAt)}` : ""}</p>
        <Notices params={await searchParams} />
        <p style={{ whiteSpace: "pre-line" }}>{a.instructions}</p>
        <div className="row">
          {a.status !== "OPEN" && !a.answersShownAt && <form action={setAssessmentStatusAction}>{hidden}<input type="hidden" name="status" value="OPEN" /><button className="btn sm" type="submit">{a.status === "DRAFT" ? "Open to students" : "Open again"}</button></form>}
          {a.status === "OPEN" && <form action={setAssessmentStatusAction}>{hidden}<input type="hidden" name="status" value="CLOSED" /><button className="btn ghost sm" type="submit">Close</button></form>}
        </div>
        {a.kind !== "OFFLINE" && !a.answersShownAt && (
          <details>
            <summary>Change the due date</summary>
            <form className="inline-form" action={changeDueAction} style={{ marginTop: 10 }}>
              {hidden}
              <label htmlFor="due">Due (Liberia time; empty for none)</label>
              <input id="due" name="dueAt" type="datetime-local" defaultValue={a.dueAt?.toISOString().slice(0, 16)} />
              <button className="btn sm" type="submit">Save</button>
            </form>
          </details>
        )}
      </div>

      {a.kind === "QUIZ" && (
        <section className="stack" aria-labelledby="questions-h">
          <h2 id="questions-h">Questions ({a.questions.length})</h2>
          {a.questions.map((q, i) => (
            <div className="card stack" key={q.id} style={{ gap: 6 }}>
              <div className="row between"><h3>{i + 1}. {q.text}</h3><span className="muted small">{q.points} {q.points === 1 ? "mark" : "marks"}</span></div>
              <QuestionAnswers question={q} />
              {handedIn.length > 0 && <p className="small muted">{rightCount(q)} of {handedIn.length} answered this correctly.</p>}
              <div className="row">
                <Link className="btn ghost sm" href={`/teach/${id}/assessments/${aid}/questions/${q.id}`} aria-label={`${a.status === "DRAFT" ? "Change" : "Correct the answer to"} question ${i + 1}`}>{a.status === "DRAFT" ? "Change" : "Correct the right answer"}</Link>
                {a.status === "DRAFT" && <form action={deleteQuestionAction}>{hidden}<input type="hidden" name="questionId" value={q.id} /><button className="btn ghost sm" type="submit">Remove question</button></form>}
              </div>
            </div>
          ))}
          {a.status === "DRAFT" && (
            <details>
              <summary>Paste many questions at once</summary>
              <form className="card form" action={addQuestionListAction} style={{ marginTop: 10 }}>{hidden}<QuestionList key={a.questions.length} most={LIST_MAX} marks /></form>
            </details>
          )}
          {a.status === "DRAFT" ? (
            <form className="card form" action={addQuestionAction}>
              <h3>Add a question</h3>
              {hidden}
              <QuestionFields marks />
              <div><button className="btn ghost" type="submit">Add question</button></div>
            </form>
          ) : <p className="muted small">Once the quiz has been opened, only the right answer to a question can be corrected.</p>}
          {a.answersShownAt ? <p className="notice ok">Students who handed in this quiz can see the right answers, since {formatDateTime(a.answersShownAt)}.</p> : a.status === "CLOSED" && handedIn.length > 0 && (
            <form className="card stack" action={showAnswersAction}>
              {hidden}
              <h3>Let students learn from it</h3>
              <p>Students who handed it in will see each question, their own answer and the right one. This cannot be undone: nobody can take this quiz afterwards.{unfinished > 0 ? ` ${unfinished} ${unfinished === 1 ? "student has" : "students have"} started and not handed in, and will not be able to.` : ""} If another class still has to take the same questions, wait until they have.</p>
              <div><button className="btn" type="submit">Show the answers to students</button></div>
            </form>
          )}
        </section>
      )}

      {a.kind !== "QUIZ" && (
        <section className="stack" aria-labelledby="guide-h">
          <h2 id="guide-h">Marking guide</h2>
          {guide ? <div className="card"><GuideTable guide={guide} /></div> : <p className="muted">Say what earns marks. Students see it before they start, and you mark each part.</p>}
          {begun ? <p className="muted small">The guide cannot change now that marks have been given.</p> : (
            <details>
              <summary>{guide ? "Change the marking guide" : "Add a marking guide"}</summary>
              <form className="card form" action={saveGuideAction} style={{ marginTop: 10 }}>
                {hidden}
                <div className="field"><label htmlFor="guide">One part on each line, with its marks</label><textarea id="guide" name="guide" rows={5} maxLength={3000} defaultValue={guide ? guideText(guide) : ""} placeholder={"Neat stitching = 5\nCorrect size = 10\nFinished on time = 5"} aria-describedby="guide-hint" /><span className="hint" id="guide-hint">The assessment will be out of the total. Leave it empty to have no guide.</span></div>
                <div><button className="btn ghost" type="submit">Save the guide</button></div>
              </form>
            </details>
          )}
        </section>
      )}

      <section className="stack" aria-labelledby="work-h">
        <h2 id="work-h">Students' work</h2>
        {a.kind === "OFFLINE" && !guide && enrolments.some((e) => (subs.get(e.id)?.score ?? null) === null) && <p><Link className="btn sm" href={`/teach/${id}/assessments/${aid}/marks`}>Enter marks for the whole class</Link></p>}
        {asked && enrolments.length > 0 && (
          <div className="row between">
            <p>{waiting.length === 0 ? "Everyone has handed it in." : `${enrolments.length - waiting.length} of ${enrolments.length} handed in.`}</p>
            {canStill > 0 && <form action={remindClassAction}>{hidden}<button className="btn ghost sm" type="submit">Remind {canStill === 1 ? "the 1 student" : `the ${canStill} students`} who can still hand in</button></form>}
          </div>
        )}
        <div tabIndex={0} className="table-wrap"><table>
          <thead><tr><th>Student</th><th>Handed in</th><th>Mark</th><th></th></tr></thead>
          <tbody>
            {enrolments.map((e) => {
              const s = subs.get(e.id);
              return (
                <tr key={e.id}>
                  <td>{e.user.name}<br /><span className="muted small">{e.user.studentNumber ?? ""}</span></td>
                  <td className="nowrap">{s?.submittedAt ? formatDateTime(s.submittedAt) : s ? "Started, not handed in" : "—"}{!s?.submittedAt && a.dueAt && dueFor(a.dueAt, extra(e.id))! > a.dueAt && <><br /><span className="small muted">Has until {formatDateTime(dueFor(a.dueAt, extra(e.id))!)}</span></>}</td>
                  <td className="nowrap">{s?.score !== null && s?.score !== undefined ? `${s.score} of ${a.maxScore}` : s?.submittedAt ? <span className="pill wait">To mark</span> : "—"}</td>
                  <td>
                    <div className="row">
                      {a.kind !== "QUIZ" && (a.kind === "OFFLINE" || s?.submittedAt) && <Link className="btn ghost sm" href={`/teach/${id}/assessments/${aid}/mark/${e.id}`}>{s?.score !== null && s?.score !== undefined ? "Change mark" : "Mark"}</Link>}
                      {asked && a.dueAt && waiting.includes(e) && (
                        <details>
                          <summary className="small">Give more time</summary>
                          <form className="inline-form" action={giveTimeAction} style={{ marginTop: 6 }}>
                            {hidden}<input type="hidden" name="enrolmentId" value={e.id} />
                            <label htmlFor={`until-${e.id}`}>Until (Liberia time)</label>
                            <input id={`until-${e.id}`} name="until" type="datetime-local" required defaultValue={extra(e.id)[0]?.until.toISOString().slice(0, 16)} />
                            <button className="btn ghost sm" type="submit">Save</button>
                          </form>
                        </details>
                      )}
                      {s && a.kind !== "OFFLINE" && !a.answersShownAt && (
                        <details>
                          <summary className="small">Let them take it again</summary>
                          <form className="inline-form" action={resetAttemptAction} style={{ marginTop: 6 }}>
                            {hidden}<input type="hidden" name="enrolmentId" value={e.id} />
                            <label className="skip" htmlFor={`reason-${e.id}`}>Reason</label>
                            <input id={`reason-${e.id}`} name="reason" type="text" required minLength={5} maxLength={500} placeholder="Reason" />
                            <button className="btn ghost sm" type="submit">Reset attempt</button>
                          </form>
                        </details>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {enrolments.length === 0 && <tr><td colSpan={4}>No students are enrolled yet.</td></tr>}
          </tbody>
        </table></div>
      </section>

      <section className="stack" aria-labelledby="copy-h">
        <h2 id="copy-h">Use it again</h2>
        <form className="card form" action={copyAssessmentAction}>
          {hidden}
          <p className="muted small">Makes a draft copy with its instructions{a.kind === "QUIZ" ? " and questions" : guide ? " and marking guide" : ""}. Students&apos; work and the due date are not copied.</p>
          <div className="field"><label htmlFor="to">Copy it to</label><select id="to" name="to" required defaultValue={id}>{places.map((c) => <option key={c.id} value={c.id}>{classLabel(c)}{c.id === id ? " (this class)" : ""}</option>)}</select></div>
          <div><button className="btn ghost" type="submit">Make a copy</button></div>
        </form>
      </section>
    </div>
  );
}
