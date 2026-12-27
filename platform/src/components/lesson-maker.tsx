"use client";

import Link from "next/link";
import { useState } from "react";
import { generateLessonAction, planLessonsAction } from "@/app/lesson-maker-actions";
import { Icon } from "@/components/icons";
import { LESSONS_AT_ONCE, LEVELS, LENGTHS } from "@/lib/lesson-maker";

type Item = { title: string; state: "waiting" | "writing" | "done" | "failed"; id?: string; cut?: boolean };
const LOST = "The connection was lost. Any lesson marked as saved is kept under Lessons.";

// The form for generating lessons, and what has been written so far. The page must stay open until it is done.
export function LessonMaker({ classId, modules }: { classId: string; modules: string[] }) {
  const [module, setModule] = useState(modules.at(-1) ?? "");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget), get = (k: string) => String(f.get(k) ?? "");
    const input = { classId, topic: get("topic"), level: get("level"), kind: get("kind"), minutes: get("minutes"), notes: get("notes") };
    const into = module || get("newModule"), count = Number(get("count"));
    setBusy(true);
    setProblem(null);
    setItems([]);
    try {
      let titles: (string | null)[] = [null];
      if (count > 1) {
        const plan = await planLessonsAction(input, count);
        if ("error" in plan) { setProblem(plan.error); return; }
        titles = plan.titles;
      }
      let list: Item[] = titles.map((t) => ({ title: t ?? input.topic, state: "waiting" }));
      const change = (i: number, to: Partial<Item>) => { list = list.map((x, j) => (j === i ? { ...x, ...to } : x)); setItems(list); };
      for (let i = 0; i < titles.length; i++) {
        change(i, { state: "writing" });
        const made = await generateLessonAction(input, into, titles[i], titles.filter((t): t is string => t !== null && t !== titles[i]));
        if ("error" in made) { change(i, { state: "failed" }); setProblem(made.error); return; }
        change(i, { state: "done", ...made });
      }
    } catch {
      setItems((l) => l.map((x) => (x.state === "writing" ? { ...x, state: "failed" } : x)));
      setProblem(LOST);
    } finally {
      setBusy(false);
    }
  }

  const done = items.filter((i) => i.state === "done").length;
  return (
    <div className="stack">
      <form className="card form" onSubmit={submit}>
        <div className="field"><label htmlFor="m-topic">What is it about?</label><input id="m-topic" name="topic" type="text" required minLength={3} maxLength={200} placeholder="For example: Parts of a computer" /></div>
        <div className="grid">
          <div className="field"><label htmlFor="m-count">How many lessons</label><select id="m-count" name="count" defaultValue="1">{Array.from({ length: LESSONS_AT_ONCE }, (_, i) => <option key={i} value={i + 1}>{i === 0 ? "1 lesson" : `${i + 1} lessons, in order`}</option>)}</select></div>
          <div className="field"><label htmlFor="m-module">Module</label><select id="m-module" value={module} onChange={(e) => setModule(e.target.value)}>{modules.map((m) => <option key={m} value={m}>{m}</option>)}<option value="">A new module…</option></select></div>
          {!module && <div className="field"><label htmlFor="m-new">Name of the new module</label><input id="m-new" name="newModule" type="text" required maxLength={120} placeholder="Week 1" /></div>}
          <div className="field"><label htmlFor="m-level">Students</label><select id="m-level" name="level" defaultValue="beginner">{Object.entries(LEVELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div className="field"><label htmlFor="m-kind">Kind</label><select id="m-kind" name="kind" defaultValue="ONLINE"><option value="ONLINE">Online: the student reads it</option><option value="PRACTICAL">Practical: done by hand</option></select></div>
          <div className="field"><label htmlFor="m-minutes">Time to study</label><select id="m-minutes" name="minutes" defaultValue="30">{Object.keys(LENGTHS).map((k) => <option key={k} value={k}>{k} minutes</option>)}</select></div>
        </div>
        <div className="field"><label htmlFor="m-notes">Anything it must include <span className="muted">(optional)</span></label><textarea id="m-notes" name="notes" rows={3} maxLength={1000} placeholder="Points to cover, tools the students have, an example to use" /></div>
        <p className="small muted">Grandpa AI writes it. Do not type students&apos; names or private details here.</p>
        <div><button className="btn" type="submit" disabled={busy}><Icon name="spark" size={18} />{busy ? "Writing…" : "Generate"}</button></div>
      </form>
      <div aria-live="polite" className="stack">
        {busy && <p className="notice info">{items.length ? "Each lesson takes up to a minute. Keep this page open." : "Planning the lessons…"}</p>}
        {items.length > 0 && (
          <ul className="card stack plain-list" aria-label="Lessons">
            {items.map((i, n) => (
              <li key={n} className="row between">
                <span className="grow"><strong>{i.title}</strong><br /><span className="small muted">{i.state === "done" ? (i.cut ? "Saved as a draft. The end may be missing: please finish it." : "Saved as a draft") : i.state === "writing" ? "Writing…" : i.state === "failed" ? "Not written" : "Waiting"}</span></span>
                {i.id && <Link className="btn ghost sm" href={`/teach/${classId}/content/${i.id}`} target={busy ? "_blank" : undefined}>Read and edit<span className="skip"> {i.title}</span></Link>}
              </li>
            ))}
          </ul>
        )}
        {problem && <p className="notice error" role="alert">{problem}</p>}
        {!busy && done > 0 && <p className="notice ok">{done === 1 ? "The lesson is" : `${done} lessons are`} saved as {done === 1 ? "a draft" : "drafts"}. Students cannot see {done === 1 ? "it" : "them"} yet. Read everything carefully, because AI can make mistakes, then publish from <Link href={`/teach/${classId}/content`}>Lessons</Link>.</p>}
      </div>
    </div>
  );
}
