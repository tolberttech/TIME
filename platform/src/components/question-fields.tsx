import type { QuestionData } from "@/lib/question-form";

const QUESTION_TYPE = { CHOICE: "Multiple choice", TRUE_FALSE: "True or false", SHORT: "Short answer" } as const;

// A question's kind and its right answer, as staff see it.
export function QuestionAnswers({ question: q }: { question: Omit<QuestionData, "text"> }) {
  return (
    <>
      <p className="small muted">{QUESTION_TYPE[q.type]}</p>
      {q.type === "SHORT" ? (
        <p>Accepted: {q.accepted.map((x, n) => <span className="pill ok" key={n} style={{ marginRight: 6 }}>{x}</span>)}</p>
      ) : (
        <ol style={{ margin: 0, paddingLeft: 22 }}>{q.options.map((o, n) => <li key={n}>{o}{n === q.correctIndex && <span className="pill ok" style={{ marginLeft: 8 }}>Correct</span>}</li>)}</ol>
      )}
    </>
  );
}

// The fields of a question, read by lib/question-form.ts. Styles show only the part for the kind chosen.
export function QuestionFields({ marks = false, points = 1, question: q }: { marks?: boolean; points?: number; question?: QuestionData }) {
  return (
    <>
      <div className="grid">
        <div className="field"><label htmlFor="q-type">Kind of question</label>
          <select id="q-type" name="type" defaultValue={q?.type ?? "CHOICE"}>
            <option value="CHOICE">Multiple choice</option>
            <option value="TRUE_FALSE">True or false</option>
            <option value="SHORT">Short answer (the student types it)</option>
          </select>
        </div>
        {marks && <div className="field"><label htmlFor="q-points">Marks</label><input id="q-points" name="points" type="text" inputMode="numeric" required maxLength={3} defaultValue={points} /></div>}
      </div>
      <div className="field"><label htmlFor="q-text">Question</label><textarea id="q-text" name="text" required maxLength={1000} style={{ minHeight: 60 }} defaultValue={q?.text} /></div>
      <fieldset className="q-for q-choice">
        <legend className="label">For multiple choice</legend>
        <div className="field"><label htmlFor="q-options">Answers, one per line</label><textarea id="q-options" name="options" rows={4} aria-describedby="q-options-hint" defaultValue={q?.type === "CHOICE" ? q.options.join("\n") : undefined} /><span className="hint" id="q-options-hint">Between two and six answers.</span></div>
        <div className="field"><label htmlFor="q-correct">Number of the correct answer</label><input id="q-correct" name="correct" type="text" inputMode="numeric" maxLength={1} placeholder="1" defaultValue={q?.type === "CHOICE" ? q.correctIndex + 1 : undefined} /></div>
      </fieldset>
      <fieldset className="q-for q-truth">
        <legend className="label">For true or false</legend>
        <div className="field"><label htmlFor="q-truth">The statement is</label><select id="q-truth" name="truth" defaultValue={q?.type === "TRUE_FALSE" ? (q.correctIndex === 0 ? "TRUE" : "FALSE") : ""}><option value="" disabled>Choose…</option><option value="TRUE">True</option><option value="FALSE">False</option></select></div>
      </fieldset>
      <fieldset className="q-for q-short">
        <legend className="label">For short answer</legend>
        <div className="field"><label htmlFor="q-accepted">Accepted answers, one per line</label><textarea id="q-accepted" name="accepted" rows={3} aria-describedby="q-accepted-hint" defaultValue={q?.type === "SHORT" ? q.accepted.join("\n") : undefined} /><span className="hint" id="q-accepted-hint">List every answer you accept, for example &ldquo;LRD 500&rdquo; and &ldquo;500 Liberian dollars&rdquo;. Capitals, extra spaces and punctuation are ignored when marking.</span></div>
      </fieldset>
    </>
  );
}
