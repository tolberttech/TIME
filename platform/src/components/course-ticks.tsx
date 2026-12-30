"use client";

// Ticking the courses to be told about. The whole list is long, so only a few are shown until something is
// typed; what is ticked stays ticked, and in view, whatever is typed next.
import { useState } from "react";
import { wordsMatch } from "@/lib/catalogue-rules";

const SHOWN = 8;

export function CourseTicks({ courses, ticked }: { courses: { id: string; title: string; program: string }[]; ticked: string[] }) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(() => new Set(ticked));
  // Every course that was ticked at some point: one unticked by mistake does not disappear.
  const [touched, setTouched] = useState(() => new Set(ticked));
  const [all, setAll] = useState(false);
  const found = courses.filter((c) => wordsMatch(`${c.title} ${c.program}`, q));
  const listed = all ? found : found.slice(0, SHOWN);
  const shown = [...courses.filter((c) => touched.has(c.id) && !listed.includes(c)), ...listed];
  const flip = (id: string) => {
    setPicked((was) => { const now = new Set(was); if (!now.delete(id)) now.add(id); return now; });
    setTouched((was) => new Set(was).add(id));
  };
  return (
    <div className="stack class-picker" style={{ gap: 12 }}>
      <div className="field">
        <label htmlFor="course-search">Search for your course</label>
        <input id="course-search" type="search" value={q} autoComplete="off" placeholder="e.g. QuickBooks, biology" aria-describedby="course-count"
          onChange={(e) => { setQ(e.target.value); setAll(false); }}
          // Enter searches; it must not send the form.
          onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
      </div>
      <p className="small muted" role="status" id="course-count">
        {found.length === 0 ? "No course matches. Try another word." : `${found.length} ${found.length === 1 ? "course" : "courses"}${q.trim() ? " found" : ""}.`} {picked.size > 0 && `${picked.size} ticked.`}
      </p>
      <fieldset className="pick-list">
        <legend className="skip">Courses</legend>
        {shown.map((c) => (
          <label key={c.id}>
            <input type="checkbox" name="courseId" value={c.id} checked={picked.has(c.id)} onChange={() => flip(c.id)} />
            <span><strong>{c.title}</strong><span className="small muted">{c.program}</span></span>
          </label>
        ))}
      </fieldset>
      {!all && found.length > listed.length && <div><button type="button" className="btn ghost sm" onClick={() => setAll(true)}>Show all {found.length} courses</button></div>}
    </div>
  );
}
