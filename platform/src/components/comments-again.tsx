"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";

// Taps a comment into the feedback box, after what is already there. The lecturer can still change it.
export function CommentsAgain({ comments, field }: { comments: string[]; field: string }) {
  const [said, setSaid] = useState("");
  const add = (text: string) => {
    const box = document.getElementById(field) as HTMLTextAreaElement | null;
    if (!box) return;
    if (box.value.includes(text)) { setSaid("That comment is already there."); return; }
    const next = box.value.trim() ? `${box.value.trimEnd()} ${text}` : text;
    if (next.length > box.maxLength) { setSaid("There is no room for more."); return; }
    box.value = next;
    // Tells the form it changed, so it is kept on this device like typed words.
    box.dispatchEvent(new Event("input", { bubbles: true }));
    setSaid("Added.");
  };
  return (
    <div className="stack" style={{ gap: 8 }} role="group" aria-labelledby="again-h">
      <p className="small muted" id="again-h">Your earlier comments. Tap one to add it. <span role="status">{said}</span></p>
      <ul className="again">{comments.map((c) => <li key={c}><button type="button" onClick={() => add(c)}><Icon name="plus" size={16} /> <span>{c}</span></button></li>)}</ul>
    </div>
  );
}
