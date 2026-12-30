import Link from "next/link";
import { notFound } from "next/navigation";
import { addPracticeListAction, deletePracticeAction, savePracticeAction } from "@/app/practice-actions";
import { Notices } from "@/components/notice";
import { QuestionAnswers, QuestionFields } from "@/components/question-fields";
import { QuestionList } from "@/components/question-list";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { isHard, PRACTICE_MAX, share } from "@/lib/practice";
import { practiceResults } from "@/lib/practice-data";

export const metadata = { title: "Practice questions" };

export default async function PracticePage({ params, searchParams }: { params: Promise<{ id: string; lessonId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, lessonId } = await params;
  const { cls } = await requireClassStaff(id, "content.edit");
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, module: { courseId: cls.courseId } }, include: { practice: { orderBy: { sort: "asc" } } } });
  if (!lesson) notFound();
  const query = await searchParams;
  const results = await practiceResults(id, lesson.practice.map((q) => q.id));
  const editing = lesson.practice.find((q) => q.id === query.edit);
  const page = `/teach/${id}/content/${lessonId}/practice`;
  const hidden = <><input type="hidden" name="classId" value={id} /><input type="hidden" name="lessonId" value={lessonId} /></>;
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/content`}>Lessons</Link> · <Link href={`/teach/${id}/content/${lessonId}`}>{lesson.title}</Link></p>
        <h1>Practice questions</h1>
        <p className="muted">Students answer these at the end of the lesson and see the right answer at once. They never count toward the grade. Three to five short questions work best.</p>
        <Notices params={query} />
      </div>
      {!editing && lesson.practice.length > 0 && (
        <section className="stack" aria-labelledby="questions-h">
          <h2 id="questions-h">Questions ({lesson.practice.length})</h2>
          {lesson.practice.map((q, i) => {
            const t = results.get(q.id) ?? { tried: 0, first: 0 };
            return (
              <div className="card stack" key={q.id} style={{ gap: 6 }}>
                <h3>{i + 1}. {q.text}</h3>
                <QuestionAnswers question={q} />
                {q.reason ? <p className="small" style={{ whiteSpace: "pre-line" }}><strong>Why:</strong> {q.reason}</p> : <p className="small muted">No explanation yet. Choose Edit to add why the answer is right.</p>}
                <p className="small">{t.tried ? <>In your class: {t.first} of {t.tried} right on the first try ({share(t)}%).{isHard(t) && <span className="pill wait" style={{ marginLeft: 8 }}>Teach this again</span>}</> : <span className="muted">Nobody in your class has answered yet.</span>}</p>
                <div className="row">
                  <Link className="btn ghost sm" href={`${page}?edit=${q.id}#form`} aria-label={`Edit question ${i + 1}`}>Edit</Link>
                  <form action={deletePracticeAction}>{hidden}<input type="hidden" name="questionId" value={q.id} /><button className="btn ghost sm" type="submit" aria-label={`Remove question ${i + 1}`}>Remove</button></form>
                </div>
              </div>
            );
          })}
        </section>
      )}
      {!editing && lesson.practice.length < PRACTICE_MAX && (
        <details>
          <summary>Paste many questions at once</summary>
          <form className="card form" action={addPracticeListAction} style={{ marginTop: 10 }}>{hidden}<QuestionList key={lesson.practice.length} most={PRACTICE_MAX - lesson.practice.length} /></form>
        </details>
      )}
      {editing || lesson.practice.length < PRACTICE_MAX ? (
        <form className="card form" id="form" key={editing?.id ?? `new-${lesson.practice.length}`} action={savePracticeAction}>
          <h2>{editing ? "Edit the question" : "Add a question"}</h2>
          {hidden}{editing && <input type="hidden" name="questionId" value={editing.id} />}
          <QuestionFields question={editing} />
          <div className="field"><label htmlFor="q-reason">Why is that the answer? <span className="muted">(optional)</span></label><textarea id="q-reason" name="reason" rows={3} maxLength={600} defaultValue={editing?.reason} aria-describedby="q-reason-hint" /><span className="hint" id="q-reason-hint">Students read this after they answer. It is what helps them learn from a mistake.</span></div>
          {editing && <p className="small muted">If you change the answers, this question&apos;s results start again.</p>}
          <div className="row"><button className="btn" type="submit">{editing ? "Save changes" : "Add question"}</button>{editing && <Link className="btn ghost" href={page}>Cancel</Link>}</div>
        </form>
      ) : <p className="muted small">This lesson has {PRACTICE_MAX} practice questions, which is the most it can have.</p>}
    </div>
  );
}
