"use client";

// On the settings page inside the TIME app: gives the phone the new choices, and says when Android
// does not yet let the app remind people exactly on time.
import { useEffect, useState } from "react";
import { appVersion } from "@/lib/push-config";
import { tellApp, timeApp } from "@/lib/time-app";

export function AlarmPermission({ choices }: { choices: string }) {
  const [state, setState] = useState<"late" | "old" | null>(null);
  useEffect(() => {
    window.dispatchEvent(new Event("time-class-times"));
    if (!timeApp()) return;
    if (!appVersion(navigator.userAgent, 1, 3)) return setState("old");
    const heard = (e: Event) => setState((e as CustomEvent<boolean>).detail ? null : "late");
    // Back from Android's settings: look again.
    const ask = () => { if (document.visibilityState === "visible") tellApp({ type: "alarms" }); };
    window.addEventListener("time-alarms", heard);
    document.addEventListener("visibilitychange", ask);
    tellApp({ type: "times" });
    ask();
    return () => { window.removeEventListener("time-alarms", heard); document.removeEventListener("visibilitychange", ask); };
  }, [choices]);
  if (state === "old") return <p className="notice info small">Your app needs an update to remind you when it is closed. <a href="https://www.timeliberia.org/app">Get the new version</a></p>;
  if (state !== "late") return null;
  return (
    <div className="notice info small">
      <p>Android may show your reminders some minutes late. Allow alarms for TIME Learning, so they come exactly on time.</p>
      <button type="button" className="btn ghost sm" onClick={() => tellApp({ type: "alarms-allow" })}>Allow alarms</button>
    </div>
  );
}
