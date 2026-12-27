"use client";

// The lecturer opens the classroom: everyone in the class is called in.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { startCallAction } from "@/app/call-actions";
import { Icon } from "@/components/icons";
import type { CallKind } from "@/lib/call-rules";

export function StartClass({ classId }: { classId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  async function begin(kind: CallKind) {
    setBusy(true);
    const result = await startCallAction(classId, kind).catch(() => ({ error: "The class could not be started. Check your connection and try again." }));
    if ("error" in result) { setBusy(false); return setProblem(result.error); }
    if (result.call) router.push(result.call.url);
  }
  return (
    <>
      <button type="button" className="btn light-solid" disabled={busy} onClick={() => void begin("VIDEO")}><Icon name="video" size={18} />Start class</button>
      <button type="button" className="btn light" disabled={busy} onClick={() => void begin("VOICE")}><Icon name="mic" size={18} />Voice only</button>
      {problem && <span className="notice error" role="alert">{problem}</span>}
    </>
  );
}
