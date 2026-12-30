"use client";

import { useActionState, useState } from "react";
import { confirmTwoStepAction, newPaperCodesAction, type TwoStepResult } from "@/app/two-step-actions";

// Shown once, straight after they are made: only a fingerprint of each is kept.
function PaperCodes({ codes }: { codes: string[] }) {
  const [said, setSaid] = useState("");
  const copy = async () => { try { await navigator.clipboard.writeText(codes.join("\n")); setSaid("Copied."); } catch { setSaid("Please write them down."); } };
  return (
    <section className="card stack" aria-labelledby="paper-h">
      <h2 id="paper-h">Write these codes on paper now</h2>
      <p role="status"><strong>The second step is on.</strong> If you lose your phone, each of these codes lets you in once. You will not see them again. Keep them somewhere safe, not on the same phone.</p>
      <ul className="paper-codes">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="row"><button className="btn ghost sm" type="button" onClick={copy}>Copy the codes</button><span className="small" role="status">{said}</span></div>
      <p><a className="btn" href="/account/settings">I have written them down</a></p>
    </section>
  );
}

// One component for both stages, so the codes stay on the page when the second step turns on.
export function TwoStep({ on, qr, secret, link, left }: { on: boolean; qr: string; secret: string; link: string; left: number }) {
  const [confirmed, confirm, confirming] = useActionState<TwoStepResult, FormData>(confirmTwoStepAction, {});
  const [made, make, making] = useActionState<TwoStepResult, FormData>(newPaperCodesAction, {});
  const codes = made.codes ?? confirmed.codes;
  if (codes) return <PaperCodes codes={codes} />;
  if (on) return (
    <form className="card form" action={make}>
      <h2>Paper codes</h2>
      <p>You have {left} {left === 1 ? "code" : "codes"} left. Making new ones stops the old ones from working.</p>
      {made.error && <p className="notice error" role="alert">{made.error}</p>}
      <div className="field"><label htmlFor="new-password">Your password</label><input id="new-password" name="password" type="password" autoComplete="current-password" required /></div>
      <div><button className="btn ghost" type="submit" disabled={making}>Make new paper codes</button></div>
    </form>
  );
  return (
    <section className="card stack" aria-labelledby="setup-h">
      <h2 id="setup-h">Connect your authenticator app</h2>
      <ol className="stack" style={{ gap: 14, paddingLeft: 22 }}>
        <li>Install an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator. They are free, and work with no internet.</li>
        <li>
          <p>On this phone: <a href={link}>open it in the app</a>. On a computer: scan this picture with the app.</p>
          <div className="qr" role="img" aria-label="Code to scan with the authenticator app" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="small">Or choose &ldquo;Enter a setup key&rdquo; in the app and type: <code className="setup-key">{secret}</code></p>
        </li>
        <li>
          <form className="form" action={confirm}>
            {confirmed.error && <p className="notice error" role="alert">{confirmed.error}</p>}
            <div className="field"><label htmlFor="code">Type the 6 numbers the app shows</label><input id="code" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={9} /></div>
            <div><button className="btn" type="submit" disabled={confirming}>Turn on</button></div>
          </form>
        </li>
      </ol>
    </section>
  );
}
