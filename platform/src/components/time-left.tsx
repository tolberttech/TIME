"use client";

import { useEffect, useRef, useState } from "react";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

// The time left in a quiz. It counts from what the server says is left, because phones' clocks are often
// wrong. When it runs out while the page is open, the answers given so far are handed in.
export function TimeLeft({ seconds }: { seconds: number }) {
  const here = useRef<HTMLDivElement>(null);
  const [left, setLeft] = useState(Math.max(0, seconds));
  useEffect(() => {
    if (seconds <= 0) return;
    const start = performance.now(), wall = Date.now();
    let sent = false;
    const tick = () => {
      // A sleeping phone can stop one of the two clocks, so the one that moved most counts.
      const gone = Math.max(performance.now() - start, Date.now() - wall) / 1000;
      const now = Math.max(0, Math.ceil(seconds - gone));
      setLeft(now);
      if (now === 0 && !sent) { sent = true; clearInterval(timer); here.current?.closest("form")?.requestSubmit(); }
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [seconds]);
  const minutes = Math.ceil(left / 60);
  return (
    <div ref={here} className={`time-left ${left <= 60 ? "last" : ""}`}>
      <span>Time left</span> <b role="timer">{clock(left)}</b>
      {/* Read out only now and then, not every second. */}
      <span className="skip" role="status">{left === 0 ? "Time is up." : minutes === 5 || minutes === 1 ? `${minutes} ${minutes === 1 ? "minute" : "minutes"} left.` : ""}</span>
    </div>
  );
}
