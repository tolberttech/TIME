import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import { enterCodeAction } from "@/app/two-step-actions";
import { AuthShell } from "@/components/auth-shell";
import { Notices } from "@/components/notice";
import { safeNext } from "@/lib/action-helpers";
import { getCurrentUser, waitingForCode } from "@/lib/session";

export const metadata = { title: "Enter your code" };

export default async function EnterCode({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const next = safeNext(params.next);
  if (await getCurrentUser()) redirect(next ?? "/dashboard");
  if (!(await waitingForCode())) redirect("/sign-in");
  return (
    <AuthShell>
      <div className="card auth-card stack">
        <div className="auth-head"><h1>Enter your code</h1><p className="muted">Open the authenticator app on your phone and type the 6 numbers it shows for TIME Learning.</p></div>
        <Notices params={params} />
        <form className="form" action={enterCodeAction}>
          {next && <input type="hidden" name="next" value={next} />}
          <div className="field">
            <label htmlFor="code">Code</label>
            <input id="code" name="code" type="text" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} required maxLength={40} autoFocus aria-describedby="code-hint" />
            <span className="hint" id="code-hint">No phone with you? Type one of the paper codes you wrote down. If you lost both, ask a TIME administrator.</span>
          </div>
          <button className="btn lg" type="submit">Continue</button>
        </form>
        <form action={signOutAction}><button className="btn ghost" type="submit">Use another account</button></form>
      </div>
    </AuthShell>
  );
}
