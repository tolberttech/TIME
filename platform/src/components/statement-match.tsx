"use client";

// Checking the waiting payments against a statement. The statement stays in the browser: its box has no name,
// so it is never sent with the form.
import { useDeferredValue, useMemo, useState } from "react";
import { matchStatement, type Waiting } from "@/lib/statement";

type Payment = Waiting & { who: string; amount: string };
const MOST = 100, BIGGEST = 2_000_000;

export function StatementMatch({ payments }: { payments: Payment[] }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  // Only what the officer changed by hand; otherwise a payment is ticked when it is surely on the statement.
  const [byHand, setByHand] = useState<Record<string, boolean>>({});
  const later = useDeferredValue(text);
  const matches = useMemo(() => matchStatement(later, payments), [later, payments]);
  const here = payments.filter((p) => matches.get(p.id)?.line);
  const ticked = here.filter((p) => byHand[p.id] ?? matches.get(p.id)!.sure);
  const change = (t: string) => { setText(t); setByHand({}); };
  async function open(file: File | undefined) {
    setProblem("");
    if (!file) return;
    const read = file.size > BIGGEST ? "" : await file.text();
    if (!read || read.includes("\u0000") || read.startsWith("%PDF")) { setProblem("That file cannot be read here. Choose a CSV or text file, or open the statement and copy its lines into the box."); return; }
    change(read);
  }
  return (
    <>
      <div className="field">
        <label htmlFor="statement">Statement</label>
        <textarea id="statement" rows={7} maxLength={BIGGEST} value={text} onChange={(e) => change(e.target.value)} aria-describedby="statement-hint" autoComplete="off" spellCheck={false} />
        <span className="hint" id="statement-hint">Copy the lines from TIME&apos;s own Mobile Money or bank statement. The statement stays on this device and is not saved.</span>
      </div>
      <div className="field"><label htmlFor="statement-file">Or choose a CSV or text file</label><input id="statement-file" type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => open(e.target.files?.[0])} /></div>
      {problem && <p className="notice error" role="alert">{problem}</p>}
      <p role="status" className={`notice ${later.trim() && here.length ? "ok" : "info"}`}>
        {!later.trim() ? "The payments found on it will show here." : `${here.length} of ${payments.length} waiting ${payments.length === 1 ? "payment is" : "payments are"} on this statement.`}
      </p>
      {here.length > 0 && (
        <fieldset className="pick-list">
          <legend>Check each line, then confirm</legend>
          {here.map((p) => {
            const m = matches.get(p.id)!, on = ticked.includes(p);
            return (
              <label key={p.id}>
                <input type="checkbox" name="ids" value={p.id} checked={on} onChange={() => setByHand((was) => ({ ...was, [p.id]: !on }))} />
                <span><strong>{p.amount} · {p.who}</strong><span className="small">{m.line!.slice(0, 200)}</span><span><span className={`pill ${m.sure ? "ok" : "wait"}`} style={{ whiteSpace: "normal" }}>{m.note}</span></span></span>
              </label>
            );
          })}
        </fieldset>
      )}
      {ticked.length > MOST && <p className="notice error" role="alert">Confirm at most {MOST} at a time.</p>}
      <div><button className="btn" type="submit" disabled={!ticked.length || ticked.length > MOST}>{ticked.length ? `Confirm ${ticked.length} ${ticked.length === 1 ? "payment" : "payments"}` : "Confirm the ticked payments"}</button></div>
    </>
  );
}
