"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { LessonBody } from "@/components/learning";
import { applyMark, type Mark } from "@/lib/lesson-text";

const BUTTONS: { mark: Mark; label: string; sign: React.ReactNode }[] = [
  { mark: "heading", label: "Heading", sign: <b>H</b> },
  { mark: "subheading", label: "Small heading", sign: <b className="small">H</b> },
  { mark: "bold", label: "Bold", sign: <b>B</b> },
  { mark: "bullets", label: "Bullets", sign: "•" },
  { mark: "steps", label: "Steps", sign: "1." },
];

// The box a lesson is written in: buttons for headings, bold words and lists, and a look at the page as
// students will see it. The box itself is an ordinary form field.
export function LessonEditor({ id, name, defaultValue = "", minLength, maxLength, rows = 14 }: { id: string; name: string; defaultValue?: string; minLength?: number; maxLength?: number; rows?: number }) {
  const box = useRef<HTMLTextAreaElement>(null);
  // What is shown to students, while that is open.
  const [shown, setShown] = useState<string | null>(null);

  function press(mark: Mark) {
    const el = box.current;
    if (!el) return;
    const c = applyMark(el.value, el.selectionStart, el.selectionEnd, mark);
    el.focus();
    el.setSelectionRange(c.from, c.to);
    // Typed in the browser's own way, so Undo takes it back. Where that is not possible, it is put in directly.
    if (!document.execCommand("insertText", false, c.insert)) el.setRangeText(c.insert, c.from, c.to, "end");
    el.setSelectionRange(c.selectFrom, c.selectTo);
    if (shown !== null) setShown(el.value);
  }

  return (
    <div className="lesson-editor">
      <div className="lesson-tools" role="group" aria-label="Format the lesson">
        {BUTTONS.map((b) => <button key={b.mark} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => press(b.mark)} aria-controls={id}><span className="sign" aria-hidden="true">{b.sign}</span>{b.label}</button>)}
        <button type="button" className="look" aria-expanded={shown !== null} onClick={() => setShown(shown === null ? box.current?.value ?? "" : null)}><Icon name="eye" size={16} />{shown === null ? "See how it looks" : "Hide the preview"}</button>
      </div>
      <textarea id={id} ref={box} name={name} required minLength={minLength} maxLength={maxLength} rows={rows} defaultValue={defaultValue} aria-describedby={`${id}-hint`} onInput={(e) => { if (shown !== null) setShown(e.currentTarget.value); }} />
      <span className="hint" id={`${id}-hint`}>Choose some words or a line, then tap a button. Leave a blank line between paragraphs.</span>
      {shown !== null && (
        <div className="lesson-paper" role="region" aria-label="What students will see">
          {shown.trim() ? <LessonBody text={shown} /> : <p className="muted">Write something first.</p>}
        </div>
      )}
    </div>
  );
}
