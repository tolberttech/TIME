"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keepDraft, readDraft } from "@/lib/drafts";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const fields = (form: HTMLFormElement) => [...form.elements].filter((e): e is Field => (e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement || e instanceof HTMLInputElement) && !!e.name && e.type !== "hidden" && e.type !== "file");
const written = (form: HTMLFormElement) => Object.fromEntries(fields(form).filter((f) => f.type !== "radio" || (f as HTMLInputElement).checked).map((f) => [f.name, f.value]));

// Inside a form: keeps what is written on this phone, and puts it back after a lost connection, a closed
// page or a refused hand-in. With no connection the form waits instead of failing.
export function KeepDraft({ userId, id, base, done = "handed in" }: { userId: string; id: string; base: string; done?: "handed in" | "saved" }) {
  const here = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState<"" | "back" | "kept" | "offline">("");

  // The newest `base`, for a form that is emptied in the same moment as its work is saved.
  const now = useRef(base);
  useLayoutEffect(() => { now.current = base; }, [base]);

  useEffect(() => {
    const form = here.current?.closest("form");
    if (!form) return;
    const putBack = () => {
      const draft = readDraft(localStorage, userId, id, now.current);
      if (!draft) return;
      let changed = false;
      for (const f of fields(form)) {
        const v = draft.values[f.name];
        if (v === undefined) continue;
        if (f.type === "radio") { const on = f.value === v; if ((f as HTMLInputElement).checked !== on) { (f as HTMLInputElement).checked = on; changed = true; } }
        else if (f.value !== v) { f.value = v; changed = true; }
      }
      if (changed) setSaid("back");
    };
    putBack();
    const keep = () => { if (keepDraft(localStorage, userId, id, { base: now.current, values: written(form), at: Date.now() })) setSaid("kept"); };
    // The form is emptied after it is sent. If it was refused, what was written comes back.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const emptied = () => { clearTimeout(timer); timer = setTimeout(putBack, 0); };
    const sending = (e: SubmitEvent) => { if (!navigator.onLine) { e.preventDefault(); e.stopPropagation(); keep(); setSaid("offline"); } };
    const returned = () => setSaid((s) => (s === "offline" ? "kept" : s));
    form.addEventListener("input", keep);
    form.addEventListener("reset", emptied);
    form.addEventListener("submit", sending);
    window.addEventListener("online", returned);
    return () => { clearTimeout(timer); form.removeEventListener("input", keep); form.removeEventListener("reset", emptied); form.removeEventListener("submit", sending); window.removeEventListener("online", returned); };
  }, [userId, id, base]);

  return (
    <div ref={here} role="status">
      {said === "offline" ? <p className="notice error">There is no connection, so this was not {done} yet. What you wrote is kept on this device. Tap the button again when you have a connection.</p>
        : said === "back" ? <p className="notice info">We put back what you had written on this device. It is not {done} until you tap the button.</p>
        : <p className="small muted">{said === "kept" ? `Kept on this device. It is not ${done} until you tap the button.` : `What you write is kept on this device until it is ${done}.`}</p>}
    </div>
  );
}
