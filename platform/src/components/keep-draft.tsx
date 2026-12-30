"use client";

import { useEffect, useRef, useState } from "react";
import { keepDraft, readDraft } from "@/lib/drafts";

type Field = HTMLInputElement | HTMLTextAreaElement;
const fields = (form: HTMLFormElement) => [...form.elements].filter((e): e is Field => (e instanceof HTMLTextAreaElement || e instanceof HTMLInputElement) && !!e.name && e.type !== "hidden" && e.type !== "file");
const written = (form: HTMLFormElement) => Object.fromEntries(fields(form).filter((f) => f.type !== "radio" || (f as HTMLInputElement).checked).map((f) => [f.name, f.value]));

// Inside a form: keeps what is written on this phone, and puts it back after a lost connection, a closed
// page or a refused hand-in. With no connection the form waits instead of failing.
export function KeepDraft({ userId, id, base }: { userId: string; id: string; base: string }) {
  const here = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState<"" | "back" | "kept" | "offline">("");

  useEffect(() => {
    const form = here.current?.closest("form");
    if (!form) return;
    const putBack = () => {
      const draft = readDraft(localStorage, userId, id, base);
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
    const keep = () => { if (keepDraft(localStorage, userId, id, { base, values: written(form), at: Date.now() })) setSaid("kept"); };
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
      {said === "offline" ? <p className="notice error">There is no connection, so this was not handed in yet. What you wrote is kept on this phone. Tap the button again when you have a connection.</p>
        : said === "back" ? <p className="notice info">We put back what you had written on this phone. It is not handed in until you tap the button.</p>
        : <p className="small muted">{said === "kept" ? "Kept on this phone. It is not handed in until you tap the button." : "What you write is kept on this phone until you hand it in."}</p>}
    </div>
  );
}
