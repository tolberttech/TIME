"use client";

// Reads a lesson aloud with the phone's or computer's own voice: free, and with no data used.
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { appVersion } from "@/lib/push-config";
import { sayable } from "@/lib/say";
import { tellApp, timeApp } from "@/lib/time-app";

type Piece = { text: string; block: Element };
const inApp = () => Boolean(timeApp()) && appVersion(navigator.userAgent, 1, 4);

export function Listen() {
  const [state, setState] = useState<"none" | "ready" | "reading" | "paused" | "failed">("none");
  const [slow, setSlow] = useState(false);
  const at = useRef(0), turn = useRef(0), pieces = useRef<Piece[]>([]), slowly = useRef(false), ear = useRef<((e: Event) => void) | null>(null);

  const mark = (block: Element | null) => {
    document.querySelectorAll(".being-read").forEach((e) => { if (e !== block) e.classList.remove("being-read"); });
    if (!block || block.classList.contains("being-read")) return;
    block.classList.add("being-read");
    const { top, bottom } = block.getBoundingClientRect();
    if (top < 80 || bottom > window.innerHeight - 90) block.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const hush = useCallback(() => {
    turn.current += 1; // Whatever is still being said no longer counts.
    if (ear.current) window.removeEventListener("time-spoke", ear.current);
    ear.current = null;
    if (inApp()) tellApp({ type: "hush" });
    else window.speechSynthesis?.cancel();
  }, []);

  const read = useCallback(() => {
    hush();
    const mine = turn.current;
    const step = () => {
      if (mine !== turn.current) return;
      const piece = pieces.current[at.current];
      if (!piece) { at.current = 0; mark(null); setState("ready"); return; }
      mark(piece.block);
      const next = () => { if (mine === turn.current) { at.current += 1; step(); } };
      const rate = slowly.current ? 0.75 : 1;
      if (inApp()) {
        const id = `${mine}-${at.current}`;
        const heard = (e: Event) => {
          const said = (e as CustomEvent<{ id: string; ok: boolean }>).detail;
          if (said.id !== id) return;
          window.removeEventListener("time-spoke", heard);
          if (said.ok) next(); else if (mine === turn.current) { mark(null); setState("failed"); }
        };
        ear.current = heard;
        window.addEventListener("time-spoke", heard);
        tellApp({ type: "speak", id, text: piece.text, rate });
        return;
      }
      const say = new SpeechSynthesisUtterance(piece.text);
      say.lang = "en-GB";
      say.rate = rate;
      say.onend = next;
      say.onerror = (e) => { if (mine === turn.current && e.error !== "canceled" && e.error !== "interrupted") { mark(null); setState("failed"); } };
      window.speechSynthesis.speak(say);
    };
    setState("reading");
    step();
  }, [hush]);

  useEffect(() => {
    if (!inApp() && !("speechSynthesis" in window)) return;
    // Lists are read item by item, so the place being read is easy to follow.
    const blocks = [...document.querySelectorAll(".lesson-body > :not(ul, ol), .lesson-body li")];
    pieces.current = blocks.flatMap((block) => sayable(block.textContent ?? "").map((text) => ({ text, block })));
    if (pieces.current.length) setState("ready");
    // Another app, or a locked screen: it waits at the same place.
    const away = () => { if (document.visibilityState === "hidden") { hush(); setState((s) => (s === "reading" ? "paused" : s)); } };
    document.addEventListener("visibilitychange", away);
    return () => { document.removeEventListener("visibilitychange", away); hush(); };
  }, [hush]);

  if (state === "none") return null;
  if (state === "failed") return <p className="small muted" role="status">This phone has no reading voice. On Android you can add one in Settings, under &ldquo;Text-to-speech&rdquo;.</p>;
  return (
    <div className="listen" role="group" aria-label="Listen to this lesson">
      {state === "reading"
        ? <button type="button" className="btn sm" onClick={() => { hush(); setState("paused"); }}><Icon name="pause" size={18} />Pause</button>
        : <button type="button" className="btn ghost sm" onClick={read}><Icon name="play" size={18} />{state === "paused" ? "Go on" : "Listen"}</button>}
      {state === "paused" && <button type="button" className="btn ghost sm" onClick={() => { at.current = 0; read(); }}>From the start</button>}
      {state !== "ready" && <button type="button" className="btn ghost sm" aria-pressed={slow} onClick={() => { slowly.current = !slow; setSlow(!slow); if (state === "reading") read(); }}>Slower</button>}
    </div>
  );
}
