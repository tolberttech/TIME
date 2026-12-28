import { askLessonAction } from "@/app/lesson-question-actions";
import { Icon } from "@/components/icons";

type Asked = { id: string; text: string; answer: string | null; mine: boolean };

// Under a lesson: ask what is not clear, and read the answers.
export function LessonQuestions({ classId, lessonId, asked, mayAsk }: { classId: string; lessonId: string; asked: Asked[]; mayAsk: boolean }) {
  if (!mayAsk && !asked.length) return null;
  return (
    <section className="stack" id="asked" aria-label="Questions about this lesson">
      {asked.length > 0 && <h2>Questions and answers</h2>}
      {asked.map((q) => (
        <article className="card stack" key={q.id} style={{ gap: 6 }}>
          <p className="small muted">{q.mine ? "You asked" : "A classmate asked"}</p>
          <p style={{ whiteSpace: "pre-line" }}><strong>{q.text}</strong></p>
          {q.answer ? <p style={{ whiteSpace: "pre-line" }}>{q.answer}</p> : <p className="small"><span className="pill wait">Waiting for your lecturer</span></p>}
        </article>
      ))}
      {mayAsk && (
        <details className="ask-lesson">
          <summary><Icon name="help" size={20} />I don&apos;t understand something</summary>
          <form className="card form" action={askLessonAction} style={{ marginTop: 10 }}>
            <input type="hidden" name="classId" value={classId} /><input type="hidden" name="lessonId" value={lessonId} />
            <div className="field"><label htmlFor="ask-text">What is not clear?</label><textarea id="ask-text" name="text" rows={3} required minLength={3} maxLength={1500} aria-describedby="ask-hint" /><span className="hint" id="ask-hint">Your classmates do not see who asked. If the answer can help others, your lecturer may share it without your name.</span></div>
            <div><button className="btn" type="submit">Ask my lecturer</button></div>
          </form>
        </details>
      )}
    </section>
  );
}
