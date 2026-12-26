"use client";

// Tells a person whose platform is open that their class starts soon. In the TIME app (1.3.0 or newer)
// the phone does this itself, also when the app is closed.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { appVersion } from "@/lib/push-config";
import { dueNow, untilText, type ClassTime, type ClassTimes } from "@/lib/reminder-rules";
import { startTone } from "@/lib/ring-tone";

const LOOK_MS = 15_000;
const REFRESH_MS = 20 * 60_000;
const RING_MS = 60_000;
const KEY = "time-class-told";

export function ClassReminder() {
  const [soon, setSoon] = useState<{ session: ClassTime; alarm: boolean } | null>(null);
  const [, tick] = useState(0);
  const since = useRef(0);

  useEffect(() => {
    if (appVersion(navigator.userAgent, 1, 3)) return;
    let times: ClassTimes | null = null, asked = 0;
    // The last look is kept, so moving to another page neither repeats a reminder nor misses one.
    try { since.current = Math.max(Number(localStorage.getItem(KEY)), Date.now() - 2 * 60_000); } catch { since.current = Date.now(); }
    const look = async () => {
      if (navigator.onLine && Date.now() - asked > REFRESH_MS) {
        asked = Date.now();
        try { const res = await fetch("/api/class-times", { cache: "no-store" }); if (res.ok) times = await res.json(); } catch { asked = 0; }
      }
      if (!times) return;
      const now = Date.now();
      try { since.current = Math.max(since.current, Number(localStorage.getItem(KEY))); } catch { /* private browsing */ }
      const [due] = dueNow(times, since.current, now);
      since.current = now;
      try { localStorage.setItem(KEY, String(now)); } catch { /* private browsing */ }
      if (due) setSoon({ session: due.session, alarm: times.alarm && due.last });
      tick((n) => n + 1);
    };
    const fresh = () => { asked = 0; void look(); };
    void look();
    const timer = setInterval(look, LOOK_MS);
    window.addEventListener("time-class-times", fresh);
    return () => { clearInterval(timer); window.removeEventListener("time-class-times", fresh); };
  }, []);

  const id = soon?.session.id, alarm = soon?.alarm;
  useEffect(() => {
    if (!id || !alarm) return;
    const stop = startTone("ring");
    const timer = setTimeout(stop, RING_MS);
    return () => { clearTimeout(timer); stop(); };
  }, [id, alarm]);

  if (!soon || Date.now() > soon.session.startsAt + 15 * 60_000) return null;
  const { session } = soon;
  return (
    <div className="ringer class-soon" role="alert">
      <span className="soon-icon"><Icon name="bell" size={22} /></span>
      <div className="grow">
        <strong>{session.kind === "PRACTICAL" ? "Practical session" : "Class"} {untilText(session.startsAt - Date.now())}</strong>
        <span>{session.title} · {session.course}</span>
      </div>
      <Link className="btn light-solid sm" href={session.href} onClick={() => setSoon(null)}>Open</Link>
      <button type="button" className="soon-close" title="Close" onClick={() => setSoon(null)}><Icon name="close" size={18} /><span className="skip">Close</span></button>
    </div>
  );
}
