"use client";

// Pasting many questions from a document. What was understood is shown while typing, with what to put right,
// so nothing is sent until every question can be read.
import { useDeferredValue, useMemo, useState } from "react";
import { LIST_LENGTH, readList } from "@/lib/question-list";

const EXAMPLE = "1. Which book records cash?\nA) The ledger\nB) The cash book\nC) The diary\nAnswer: B\n\n2. Cash is an asset.\nAnswer: True\n\n3. Name the record of all accounts.\nAnswer: ledger; the ledger";

export function QuestionList({ most, marks = false }: { most: number; marks?: boolean }) {
  const [text, setText] = useState("");
  const later = useDeferredValue(text);
  const found = useMemo(() => readList(later), [later]);
  const wrong = found.filter((q) => "problem" in q).length;
  const tooMany = found.length > most;
  const count = (n: number) => (n === 1 ? "1 question" : `${n} questions`);
  return (
    <>
      <div className="field">
        <label htmlFor="q-list">Your questions</label>
        <textarea id="q-list" name="list" rows={12} required maxLength={LIST_LENGTH} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} aria-describedby="q-list-hint" />
        <span className="hint" id="q-list-hint">Paste them from Word or WhatsApp. Start each choice with A), B), C) and write the right one below as &quot;Answer: B&quot;. {marks ? "Add (2 marks) after a question that is worth more." : "Add \"Why:\" to explain an answer."}</span>
      </div>
      {marks && <div className="field"><label htmlFor="q-each">Marks for each question</label><input id="q-each" name="each" type="text" inputMode="numeric" required maxLength={3} defaultValue="1" style={{ maxWidth: 120 }} /></div>}
      <p role="status" className={`notice ${wrong || tooMany ? "error" : found.length ? "ok" : "info"}`}>
        {!found.length ? "What we understood will show here." : tooMany ? `You can add up to ${count(most)} here. This list has ${found.length}.` : wrong ? `${count(wrong)} of ${found.length} ${wrong === 1 ? "needs" : "need"} a change. See below.` : `${count(found.length)} ready to add. Check the answers below.`}
      </p>
      {found.length > 0 && (
        <ol className="stack" style={{ margin: 0, paddingLeft: 24, gap: 10 }} aria-label="What was understood">
          {found.slice(0, most).map((q, i) => (
            <li key={i}>
              {"problem" in q ? <><span>{q.about}</span><br /><span className="pill bad">{q.problem}</span></> : (
                <>
                  <span>{q.question.text}</span>{marks && q.points ? <span className="small muted"> · {q.points} {q.points === 1 ? "mark" : "marks"}</span> : null}<br />
                  <span className="small muted">{q.question.type === "SHORT" ? "Accepted: " : `${q.question.options.length} choices. Right answer: `}</span><span className="pill ok">{q.question.type === "SHORT" ? q.question.accepted.join(" or ") : q.question.options[q.question.correctIndex]}</span>
                </>
              )}
            </li>
          ))}
        </ol>
      )}
      <div><button className="btn" type="submit" disabled={!found.length || wrong > 0 || tooMany}>{found.length && !wrong && !tooMany ? `Add ${count(found.length)}` : "Add the questions"}</button></div>
    </>
  );
}
