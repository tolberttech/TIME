"use client";

import Link from "next/link";
import { useState } from "react";
import { checkPracticeAction, type Checked } from "@/app/practice-actions";
import { Icon } from "@/components/icons";

type Question = { id: string; type: "CHOICE" | "TRUE_FALSE" | "SHORT"; text: string; options: string[]; done: boolean; lesson?: { id: string; title: string } };

// Practice questions at the end of a lesson. The right answer comes only after the student has tried.
export function Practice({ classId, questions, title = "Practice questions", intro = "See what you remember. These do not count toward your grade, and you can try as often as you like." }: { classId: string; questions: Question[]; title?: string; intro?: string }) {
  const [right, setRight] = useState(() => new Set(questions.filter((q) => q.done).map((q) => q.id)));
  const all = right.size === questions.length;
  return (
    <section className="stack practice" aria-labelledby="practice-h">
      <div className="stack" style={{ gap: 4 }}>
        <h2 id="practice-h">{title}</h2>
        <p className="muted small">{intro}</p>
      </div>
      {questions.map((q, i) => <One key={q.id} classId={classId} q={q} n={i + 1} onRight={() => setRight((s) => new Set(s).add(q.id))} />)}
      <p className={all ? "notice ok" : "muted small"} role="status">{all ? "Well done! You have answered every question correctly." : `${right.size} of ${questions.length} answered correctly so far.`}</p>
    </section>
  );
}

function One({ classId, q, n, onRight }: { classId: string; q: Question; n: number; onRight: () => void }) {
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<Checked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!answer.trim()) { setProblem(q.type === "SHORT" ? "Type your answer first." : "Choose an answer first."); return; }
    setBusy(true);
    setProblem(null);
    try {
      const got = await checkPracticeAction(classId, q.id, answer);
      if ("error" in got) setProblem(got.error);
      else { setResult(got); if (got.right) onRight(); }
    } catch {
      setProblem("Your answer could not be checked. You need a connection for this. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <fieldset className="stack" style={{ gap: 8 }} disabled={busy || !!result}>
        <legend className="label">{n}. {q.text}{q.done && !result && <span className="pill ok" style={{ marginLeft: 8 }}><Icon name="check" size={13} />Done before</span>}</legend>
        {q.type === "SHORT" ? (
          <><label className="skip" htmlFor={`p-${q.id}`}>Your answer to question {n}</label><input id={`p-${q.id}`} type="text" maxLength={200} autoComplete="off" placeholder="Type your answer" value={answer} onChange={(e) => setAnswer(e.target.value)} /></>
        ) : q.options.map((o, i) => (
          <label key={i} className={`practice-option${result && o === result.answer ? " right" : result && answer === String(i) ? " wrong" : ""}`}>
            <input type="radio" name={`p-${q.id}`} value={i} checked={answer === String(i)} onChange={() => setAnswer(String(i))} /> <span>{o}</span>
          </label>
        ))}
      </fieldset>
      <div aria-live="polite">
        {result && (
          <div className={`notice ${result.right ? "ok" : "info"}`}>
            <strong>{result.right ? "Correct." : "Not quite."}</strong>{!result.right && <> The answer is: {result.answer}.</>}
            {q.lesson && !result.right && <p style={{ marginTop: 4, fontWeight: 400 }}>Read it again: <Link href={`/learn/${classId}/${q.lesson.id}`}>{q.lesson.title}</Link></p>}
            {result.reason && <p style={{ whiteSpace: "pre-line", marginTop: 4, fontWeight: 400 }}>{result.reason}</p>}
          </div>
        )}
        {problem && <p className="notice error">{problem}</p>}
      </div>
      <div>{result
        ? <button key="again" className="btn ghost sm" type="button" onClick={() => { setResult(null); setAnswer(""); }}>Try again</button>
        : <button key="check" className="btn sm" type="submit" disabled={busy}>{busy ? "Checking…" : "Check my answer"}</button>}</div>
    </form>
  );
}
