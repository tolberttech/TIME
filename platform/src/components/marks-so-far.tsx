import Link from "next/link";
import { CATEGORY_LABEL, PASS_MARK, WEIGHTS, type SoFar } from "@/lib/grading";

// Shown to a student from their first mark until the result is published.
export function MarksSoFar({ marks, classId, lecturers, revise }: { marks: SoFar; classId: string; lecturers: string[]; revise: boolean }) {
  const passing = marks.percent >= PASS_MARK;
  return (
    <section className="card stack" aria-labelledby="sofar-h">
      <div className="row between"><h2 id="sofar-h">Your marks so far: {marks.percent}%</h2><span className={`pill ${passing ? "ok" : "wait"}`}>{passing ? "Above the pass mark" : `The pass mark is ${PASS_MARK}`}</span></div>
      <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 12 }}>
        {marks.parts.map((p) => (
          <li className="stack" key={p.category} style={{ gap: 6 }}>
            <span className="row between small"><span>{CATEGORY_LABEL[p.category]} <span className="muted">· {WEIGHTS[p.category]} of the 100 points</span></span><strong>{p.percent}%</strong></span>
            <span className="bar" aria-hidden="true"><i style={{ width: `${p.percent}%` }} /></span>
          </li>
        ))}
      </ul>
      {marks.missed > 0 && <p className="small">{marks.missed === 1 ? "1 piece of work was" : `${marks.missed} pieces of work were`} not handed in and {marks.missed === 1 ? "counts" : "count"} as zero.{lecturers.length > 0 && <> If you had a good reason, <Link href={`/messages/new?${lecturers.map((l) => `to=${l}`).join("&")}`}>tell your lecturer</Link>.</>}</p>}
      {!passing && <p className="small">Go over the lessons again{lecturers.length > 0 ? " and ask your lecturer about what was hard" : ""}.{revise && <> <Link href={`/learn/${classId}/revise`}>Quick revision</Link> helps too.</>}</p>}
      <p className="small muted">Only work that has been marked is counted. This is not your final result: it changes with every new mark.</p>
    </section>
  );
}
