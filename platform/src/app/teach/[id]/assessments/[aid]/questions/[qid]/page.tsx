import Link from "next/link";
import { notFound } from "next/navigation";
import { changeQuestionAction, correctAnswerAction } from "@/app/assessment-actions";
import { Notices } from "@/components/notice";
import { QuestionFields } from "@/components/question-fields";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";

export const metadata = { title: "Question" };

export default async function QuestionPage({ params, searchParams }: { params: Promise<{ id: string; aid: string; qid: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, aid, qid } = await params;
  await requireClassStaff(id, "assessments.manage");
  const q = await prisma.question.findFirst({ where: { id: qid, assessment: { id: aid, classId: id, kind: "QUIZ" } }, include: { assessment: { include: { _count: { select: { submissions: { where: { submittedAt: { not: null } } } } } } } } });
  if (!q) notFound();
  const draft = q.assessment.status === "DRAFT", taken = q.assessment._count.submissions;
  const hidden = <><input type="hidden" name="classId" value={id} /><input type="hidden" name="assessmentId" value={aid} /><input type="hidden" name="questionId" value={qid} /></>;
  const buttons = (say: string) => <div className="row"><button className="btn" type="submit">{say}</button><Link className="btn ghost" href={`/teach/${id}/assessments/${aid}`}>Go back</Link></div>;
  return (
    <div className="stack lg" style={{ maxWidth: 680 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/assessments/${aid}`}>{q.assessment.title}</Link></p>
        <h1>{draft ? "Change the question" : "Correct the right answer"}</h1>
        <Notices params={await searchParams} />
      </div>
      {draft ? (
        <form className="card form" action={changeQuestionAction}>{hidden}<QuestionFields marks points={q.points} question={q} />{buttons("Save the question")}</form>
      ) : (
        <form className="card form" action={correctAnswerAction}>
          {hidden}
          <h2 style={{ fontSize: "1.15rem" }}>{q.text}</h2>
          {q.type === "SHORT" ? (
            <div className="field"><label htmlFor="accepted">Accepted answers, one per line</label><textarea id="accepted" name="accepted" rows={4} required defaultValue={q.accepted.join("\n")} aria-describedby="accepted-hint" /><span className="hint" id="accepted-hint">Add another way of writing it that is right too. Capitals and punctuation do not matter.</span></div>
          ) : (
            <fieldset className="stack" style={{ gap: 10 }}>
              <legend className="label">The right answer is</legend>
              {q.options.map((o, n) => <label className="check" key={n}><input type="radio" name="correct" value={n + 1} defaultChecked={n === q.correctIndex} required /><span>{o}</span></label>)}
            </fieldset>
          )}
          <p className="small muted">{taken ? `${taken === 1 ? "The 1 student" : `All ${taken} students`} who handed in this quiz will be marked again at once. A mark can go up or down, and each student whose mark changes is told.` : "Nobody has handed in this quiz yet."}</p>
          {buttons("Save and mark again")}
        </form>
      )}
    </div>
  );
}
