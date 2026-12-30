"use client";

import { useEffect, useState } from "react";

const KEY = "time-text-size", WORDS = ["Bigger words", "Even bigger", "Normal words"];

// Makes the words of every lesson bigger, and remembers it on this phone.
export function TextSize() {
  const [size, setSize] = useState(0);
  const show = (n: number) => { document.documentElement.dataset.text = String(n); setSize(n); };
  useEffect(() => {
    let kept = 0;
    try { kept = Number(localStorage.getItem(KEY)); } catch { /* private window */ }
    show(kept === 1 || kept === 2 ? kept : 0);
  }, []);
  return (
    <button type="button" className="text-size" onClick={() => { const n = (size + 1) % 3; show(n); try { localStorage.setItem(KEY, String(n)); } catch { /* private window */ } }}>
      <b aria-hidden="true">A<big>A</big></b>{WORDS[size]}
    </button>
  );
}
