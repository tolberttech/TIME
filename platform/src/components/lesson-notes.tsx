"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveNoteAction } from "@/app/note-actions";
import { Icon } from "@/components/icons";
import { NOTE_MAX } from "@/lib/people-rules";

const PAUSE_MS = 1500;

// A student's own notes under a lesson. They save by themselves after a short pause in typing.
export function LessonNotes({ classId, lessonId, text, version }: { classId: string; lessonId: string; text: string; version: number }) {
  const [state, setState] = useState<{ kind: "idle" | "typing" | "saving" | "saved" | "error"; message?: string }>({ kind: "idle" });
  const now = useRef(text), saved = useRef(text), at = useRef(version), busy = useRef(false), stopped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (busy.current || stopped.current) return;
    busy.current = true;
    try {
      // What is typed while a save is on its way is saved straight after it.
      while (now.current !== saved.current) {
        const words = now.current;
        setState({ kind: "saving" });
        const got = await saveNoteAction(classId, lessonId, words, at.current);
        if ("error" in got) { stopped.current = got.error.includes("another page"); setState({ kind: "error", message: got.error }); return; }
        at.current = got.version;
        saved.current = words;
      }
      setState({ kind: "saved" });
    } catch {
      setState({ kind: "error", message: "Not saved yet: there is no connection. Keep this page open and your notes will be saved when it returns." });
    } finally { busy.current = false; }
  }, [classId, lessonId]);

  useEffect(() => {
    const again = () => { if (now.current !== saved.current) void save(); };
    // Going to another app or page saves at once; closing the page with unsaved notes asks first.
    const hidden = () => { if (document.visibilityState === "hidden") again(); };
    const leaving = (e: BeforeUnloadEvent) => { if (now.current !== saved.current) e.preventDefault(); };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("beforeunload", leaving);
    return () => { window.removeEventListener("online", again); document.removeEventListener("visibilitychange", hidden); window.removeEventListener("beforeunload", leaving); again(); };
  }, [save]);

  const words = { idle: "Saved by themselves as you type.", typing: "…", saving: "Saving…", saved: "Saved", error: state.message ?? "" }[state.kind];
  return (
    <details className="ask-lesson" open={text !== ""}>
      <summary><Icon name="pen" size={20} />My notes</summary>
      <div className="card stack" style={{ marginTop: 10 }}>
        <div className="field">
          <label htmlFor="my-notes">What do you want to remember?</label>
          <textarea id="my-notes" rows={5} maxLength={NOTE_MAX} defaultValue={text} aria-describedby="my-notes-hint"
            onChange={(e) => { now.current = e.target.value; if (!stopped.current) setState({ kind: "typing" }); clearTimeout(timer.current); timer.current = setTimeout(() => void save(), PAUSE_MS); }}
            onBlur={() => void (now.current !== saved.current && save())} />
          <span className="hint" id="my-notes-hint">Your lecturer and classmates do not see your notes.</span>
        </div>
        <div className="row between">
          <span className={state.kind === "error" ? "notice error" : "small muted"} role="status">{words}</span>
          <Link className="small" href={`/learn/${classId}/notes`}>All my notes</Link>
        </div>
      </div>
    </details>
  );
}
