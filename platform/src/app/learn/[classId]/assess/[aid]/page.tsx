import Link from "next/link";
import { notFound } from "next/navigation";
import { startQuizAction, submitQuizAction, submitWrittenAction } from "@/app/assessment-actions";
import { HandInFields } from "@/components/hand-in";
import { KeepDraft } from "@/components/keep-draft";
import { LessonFiles } from "@/components/lesson-files";
import { GuideTable } from "@/components/marking-guide";
import { Notices } from "@/components/notice";
import { QuizReview } from "@/components/quiz-review";
import { TimeLeft } from "@/components/time-left";
import { requireEnrolment } from "@/lib/class-access";
import { dueFor } from "@/lib/due";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { CATEGORY_LABEL, quizDeadline } from "@/lib/grading";
import { asRefs, withFiles } from "@/lib/lesson-files";
import { asGuide } from "@/lib/marking-guide";

export const metadata = { title: "Assessment" };

export default async function TakeAssessment({ params, searchParams }: { params: Promise<{ classId: string; aid: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { classId, aid } = await params;
  const { user, enrolment, cls } = await requireEnrolment(classId);
  // Drafts are invisible to students. The correct answers are not selected here.
  const a = await prisma.assessment.findFirst({
    where: { id: aid, classId, status: { not: "DRAFT" } },
    include: { questions: { orderBy: { sort: "asc" }, select: { id: true, type: true, text: true, options: true, points: true } }, extraTime: { where: { enrolmentId: enrolment.id } } },
  });
  if (!a) notFound();
  const sub = await prisma.submission.findUnique({ where: { assessmentId_enrolmentId: { assessmentId: aid, enrolmentId: enrolment.id } }, include: withFiles });
  const guide = asGuide(a.guide);
  const due = dueFor(a.dueAt, a.extraTime), moreTime = due !== null && due > a.dueAt!;
  const open = a.status === "OPEN" && (!due || due > new Date()) && enrolment.status === "ACTIVE";
  const marked = sub?.score !== null && sub?.score !== undefined;
  const deadline = sub && !sub.submittedAt ? quizDeadline(sub.startedAt, a.timeLimitMinutes) : null;
  // The one place where the right answers reach a student: the quiz is closed, the lecturer has shown them, and this student handed it in.
  const review = a.kind === "QUIZ" && a.status === "CLOSED" && a.answersShownAt && sub?.submittedAt ? await prisma.question.findMany({ where: { assessmentId: aid }, orderBy: { sort: "asc" } }) : null;
  const hidden = <><input type="hidden" name="classId" value={classId} /><input type="hidden" name="assessmentId" value={aid} /></>;
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/learn/${classId}`}>{cls.course.title}</Link></p>
        <h1>{a.title}</h1>
        <p className="muted">{CATEGORY_LABEL[a.category]} · out of {a.maxScore}{due ? ` · due ${formatDateTime(due)} (Liberia time)` : ""}{a.timeLimitMinutes ? ` · ${a.timeLimitMinutes} minute time limit` : ""}</p>
        <Notices params={await searchParams} />
        {moreTime && open && !sub?.submittedAt && <p className="notice info">Your lecturer gave you more time for this.</p>}
        <p style={{ whiteSpace: "pre-line" }}>{a.instructions}</p>
      </div>

      {marked && (
        <section className="card stack" aria-labelledby="mark-h">
          <h2 id="mark-h">Your mark: {sub!.score} of {a.maxScore}</h2>
          {guide && sub!.parts.length === guide.length && <GuideTable guide={guide} parts={sub!.parts} />}
          {sub!.feedback && <p style={{ whiteSpace: "pre-line" }}>{sub!.feedback}</p>}
        </section>
      )}

      {guide && !marked && <section className="card stack" aria-labelledby="guide-h"><h2 id="guide-h">What earns marks</h2><GuideTable guide={guide} /></section>}

      {a.kind === "OFFLINE" && !marked && <p className="card">This assessment is taken on paper or in person. Your lecturer enters your mark afterwards.</p>}

      {a.kind === "WRITTEN" && !marked && (open ? (
        <form className="card form" action={submitWrittenAction}>
          {hidden}
          <HandInFields assessmentId={aid} text={sub?.text ?? ""} link={sub?.link ?? ""} files={asRefs(sub?.files ?? [])} again={!!sub?.submittedAt} />
          <KeepDraft userId={user.id} id={aid} base={sub?.submittedAt?.toISOString() ?? ""} />
          {sub?.submittedAt && <p className="small muted">Handed in {formatDateTime(sub.submittedAt)}. You can change it until it is marked.</p>}
        </form>
      ) : <p className="card">{sub?.submittedAt ? `You handed this in on ${formatDateTime(sub.submittedAt)}. It is waiting to be marked.` : "This assessment is closed."}</p>)}

      {sub && sub.files.length > 0 && (marked || !open) && <section className="stack" aria-labelledby="files-h"><h2 id="files-h">What you handed in</h2><LessonFiles files={asRefs(sub.files)} label="Files you handed in" voice="Your recording" /></section>}

      {a.kind === "QUIZ" && !sub && (open ? (
        <form className="card form" action={startQuizAction}>
          {hidden}
          <p>{a.questions.length} {a.questions.length === 1 ? "question" : "questions"}. You can take this quiz once.{a.timeLimitMinutes ? ` When you start, you have ${a.timeLimitMinutes} minutes to hand it in.` : ""}</p>
          <div><button className="btn" type="submit">Start the quiz</button></div>
        </form>
      ) : <p className="card">This quiz is closed.</p>)}

      {review && <QuizReview questions={review} answers={(sub!.answers ?? {}) as Record<string, unknown>} />}

      {a.kind === "QUIZ" && sub && !sub.submittedAt && a.answersShownAt && <p className="card">This quiz is over. You did not hand it in.</p>}

      {a.kind === "QUIZ" && sub && !sub.submittedAt && !a.answersShownAt && (
        <form className="form" action={submitQuizAction}>
          {hidden}
          {deadline && <p className="notice info">Hand in by {formatDateTime(deadline)} (Liberia time). Answers handed in late get no marks. When the time runs out, the answers you have given are handed in for you if this page is open and connected.</p>}
          {deadline && <TimeLeft seconds={Math.floor((deadline.getTime() - new Date().getTime()) / 1000)} />}
          {a.questions.map((q, i) => (
            <fieldset className="card stack" key={q.id} style={{ gap: 8 }}>
              <legend className="label">{i + 1}. {q.text} <span className="muted small">({q.points} {q.points === 1 ? "mark" : "marks"})</span></legend>
              {q.type === "SHORT" ? (
                <>
                  <label className="skip" htmlFor={`q-${q.id}`}>Your answer to question {i + 1}</label>
                  <input id={`q-${q.id}`} name={`q-${q.id}`} type="text" maxLength={200} autoComplete="off" placeholder="Type your answer" />
                </>
              ) : q.options.map((o, n) => (
                <label key={n} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}><input type="radio" name={`q-${q.id}`} value={n} /> <span>{o}</span></label>
              ))}
            </fieldset>
          ))}
          <KeepDraft userId={user.id} id={aid} base={sub.startedAt.toISOString()} />
          <div><button className="btn" type="submit">Hand in quiz</button></div>
        </form>
      )}
    </div>
  );
}
