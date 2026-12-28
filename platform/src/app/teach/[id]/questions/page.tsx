import Link from "next/link";
import { answerLessonAction } from "@/app/lesson-question-actions";
import { TeachNav } from "@/components/learning";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { classCan } from "@/lib/permissions";

export const metadata = { title: "Questions about lessons" };

export default async function Questions({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { access, cls } = await requireClassStaff(id, "questions.answer");
  const include = { lesson: { select: { id: true, title: true } }, enrolment: { select: { user: { select: { name: true } } } }, answeredBy: { select: { name: true } } } as const;
  const [waiting, answered] = await Promise.all([
    prisma.lessonQuestion.findMany({ where: { enrolment: { classId: id }, answer: null }, orderBy: { createdAt: "asc" }, take: 100, include }),
    prisma.lessonQuestion.findMany({ where: { enrolment: { classId: id }, answer: { not: null } }, orderBy: { answeredAt: "desc" }, take: 30, include }),
  ]);
  // Lessons that several students find unclear.
  const byLesson = new Map<string, { title: string; n: number }>();
  for (const q of [...waiting, ...answered]) byLesson.set(q.lesson.id, { title: q.lesson.title, n: (byLesson.get(q.lesson.id)?.n ?? 0) + 1 });
  const unclear = [...byLesson.entries()].filter(([, l]) => l.n >= 3).sort((a, b) => b[1].n - a[1].n).slice(0, 3);
  const form = (q: (typeof waiting)[number]) => (
    <form className="form" action={answerLessonAction}>
      <input type="hidden" name="classId" value={id} /><input type="hidden" name="questionId" value={q.id} />
      <div className="field"><label htmlFor={`answer-${q.id}`}>Your answer</label><textarea id={`answer-${q.id}`} name="answer" rows={3} required minLength={3} maxLength={1500} defaultValue={q.answer ?? ""} /></div>
      <label className="check"><input type="checkbox" name="shared" value="yes" defaultChecked={q.shared} /> <span>Show the question and answer to the whole class, without the student&apos;s name</span></label>
      <div><button className="btn sm" type="submit">{q.answer ? "Change the answer" : "Send the answer"}</button></div>
    </form>
  );
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}`}>{cls.course.title}</Link></p>
        <h1>Questions about lessons</h1>
        <p className="muted">What students say they do not understand. The student is notified when you answer, and reads it under the lesson.</p>
        <TeachNav classId={id} access={access} />
        <Notices params={await searchParams} />
        {unclear.length > 0 && <p className="notice info">Explain again in your next class: {unclear.map(([, l]) => `${l.title} (${l.n} questions)`).join(", ")}.</p>}
      </div>
      <section className="stack" aria-labelledby="waiting-h">
        <h2 id="waiting-h">Waiting for an answer ({waiting.length})</h2>
        {waiting.length === 0 && <p className="card muted">No questions are waiting.</p>}
        {waiting.map((q) => (
          <article className="card stack" key={q.id}>
            <div className="small muted">{q.enrolment.user.name} · {classCan(access, "content.edit") ? <Link href={`/teach/${id}/content/${q.lesson.id}`}>{q.lesson.title}</Link> : q.lesson.title} · {formatDateTime(q.createdAt)}</div>
            <p style={{ whiteSpace: "pre-line" }}><strong>{q.text}</strong></p>
            {form(q)}
          </article>
        ))}
      </section>
      {answered.length > 0 && (
        <section className="stack" aria-labelledby="answered-h">
          <h2 id="answered-h">Answered</h2>
          {answered.map((q) => (
            <article className="card stack" key={q.id} style={{ gap: 6 }}>
              <p className="small muted">{q.enrolment.user.name} · {q.lesson.title}{q.shared ? " · shared with the class" : ""}</p>
              <p style={{ whiteSpace: "pre-line" }}><strong>{q.text}</strong></p>
              <p style={{ whiteSpace: "pre-line" }}>{q.answer}</p>
              <p className="small muted">{q.answeredBy?.name ?? "A removed account"} · {formatDateTime(q.answeredAt!)}</p>
              <details><summary className="small">Change the answer</summary><div style={{ marginTop: 10 }}>{form(q)}</div></details>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
