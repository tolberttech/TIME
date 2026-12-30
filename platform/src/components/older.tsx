"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";

// When older messages are put in above, what the person was reading stays where it is.
export function useHoldPlace(log: RefObject<HTMLDivElement | null>) {
  const held = useRef<{ height: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = log.current, was = held.current;
    if (!el || !was || el.scrollHeight === was.height) return;
    held.current = null;
    el.scrollTo({ top: was.top + el.scrollHeight - was.height, behavior: "instant" });
  });
  return () => { if (log.current) held.current = { height: log.current.scrollHeight, top: log.current.scrollTop }; };
}

export function OlderButton({ busy, failed, onClick }: { busy: boolean; failed: boolean; onClick: () => void }) {
  return (
    <div className="older">
      <button type="button" className="btn ghost sm" onClick={onClick} disabled={busy}>{busy ? "Loading…" : "Show earlier messages"}</button>
      {failed && <p className="small" role="alert">They could not be loaded. Check your connection and try again.</p>}
    </div>
  );
}
