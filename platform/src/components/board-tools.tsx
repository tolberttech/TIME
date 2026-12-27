"use client";

// Under the board, for the class staff: choose the lesson everyone sees, or write a few words.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { keyPointsAction, showLessonAction, writeBoardAction } from "@/app/live-class-actions";
import { NOTE_MAX } from "@/lib/call-rules";

export type BoardLessons = { module: string; lessons: { id: string; title: string }[] }[];

export function BoardTools({ callId, lessons, lessonId, note, keyPoints }: { callId: string; lessons: BoardLessons; lessonId: string | null; note: string; keyPoints: boolean | null }) {
  const router = useRouter();
  const [text, setText] = useState(note);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const run = (work: () => Promise<{ error: string } | { ok: true }>) => start(async () => {
    const result = await work().catch(() => ({ error: "The board could not be changed. Check your connection and try again." }));
    setProblem("error" in result ? result.error : null);
    router.refresh();
  });
  const list = lessons.flatMap((m) => m.lessons), at = list.findIndex((l) => l.id === lessonId), next = list[at + 1];
  return (
    <div className="board-tools">
      <div className="board-row">
        <label className="skip" htmlFor="board-lesson">Lesson on the board</label>
        <select id="board-lesson" value={lessonId ?? ""} disabled={busy} onChange={(e) => { const id = e.target.value; run(() => showLessonAction(callId, id)); }}>
          <option value="">No lesson on the board</option>
          {lessons.map((m) => <optgroup key={m.module} label={m.module}>{m.lessons.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}
        </select>
        {next && <button type="button" className="btn light-solid sm" disabled={busy} onClick={() => run(() => showLessonAction(callId, next.id))}>{at < 0 ? "First lesson" : "Next lesson"}</button>}
      </div>
      <form className="board-row" onSubmit={(e) => { e.preventDefault(); run(() => writeBoardAction(callId, text)); }}>
        <label className="skip" htmlFor="board-note">Write on the board</label>
        <textarea id="board-note" rows={1} maxLength={NOTE_MAX} value={text} placeholder="Write on the board" onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="btn light-solid sm" disabled={busy || text.trim() === note}>Write</button>
        {note && <button type="button" className="btn light sm" disabled={busy} onClick={() => { setText(""); run(() => writeBoardAction(callId, "")); }}>Wipe</button>}
      </form>
      {keyPoints !== null && (
        <label className="board-row board-check"><input type="checkbox" checked={keyPoints} disabled={busy} onChange={(e) => { const on = e.target.checked; run(() => keyPointsAction(callId, on)); }} /> Send key points to the class chat after class</label>
      )}
      {problem && <p className="notice error" role="alert">{problem}</p>}
    </div>
  );
}
