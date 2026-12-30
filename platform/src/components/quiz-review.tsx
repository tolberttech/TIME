import { Icon } from "@/components/icons";
import { isCorrect, type QuizQuestion } from "@/lib/grading";

type Question = QuizQuestion & { text: string; options: string[] };

// A closed quiz, gone through again: what the student answered and what was right.
// Rendered only once the lecturer has shown the answers.
export function QuizReview({ questions, answers }: { questions: Question[]; answers: Record<string, unknown> }) {
  const right = questions.filter((q) => isCorrect(q, answers[q.id])).length;
  return (
    <section className="stack" aria-labelledby="review-h">
      <h2 id="review-h">Go through your answers</h2>
      <p className="muted">You answered {right} of {questions.length} correctly.</p>
      {questions.map((q, i) => {
        const given = answers[q.id];
        const ok = isCorrect(q, given);
        const blank = given === null || given === undefined || given === "";
        return (
          <article className="card stack" key={q.id} style={{ gap: 8 }}>
            <div className="row between"><h3>{i + 1}. {q.text}</h3><span className={`pill ${ok ? "ok" : "bad"}`}>{ok ? "Correct" : blank ? "Not answered" : "Not correct"}</span></div>
            {q.type === "SHORT" ? (
              <>
                {!blank && <p>Your answer: <strong>{String(given)}</strong></p>}
                {!ok && <p>Right answer: <strong>{(q.accepted ?? []).join(" or ")}</strong></p>}
              </>
            ) : q.options.map((o, n) => {
              const mine = !blank && String(given) === String(n);
              const answer = n === q.correctIndex;
              return (
                <p key={n} className={`practice-option seen${answer ? " right" : mine ? " wrong" : ""}`}>
                  <span>{o}</span>
                  {(answer || mine) && <span className="small">{answer && <Icon name="check" size={13} />}{answer && mine ? "Your answer, and right" : answer ? "Right answer" : "Your answer"}</span>}
                </p>
              );
            })}
          </article>
        );
      })}
    </section>
  );
}
