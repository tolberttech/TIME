import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions";
import { chooseOwnPasswordAction } from "@/app/password-actions";
import { AuthShell } from "@/components/auth-shell";
import { Notices } from "@/components/notice";
import { PasswordField } from "@/components/password-field";
import { MIN_PASSWORD } from "@/lib/auth-core";
import { waitingForNewPassword } from "@/lib/session";

export const metadata = { title: "Choose your password" };

export default async function NewPassword({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await waitingForNewPassword();
  if (!me) redirect("/dashboard");
  return (
    <AuthShell>
      <div className="card auth-card stack">
        <div className="auth-head"><h1>Choose your own password</h1><p className="muted">Hello {me.name.split(" ")[0]}. The office gave you a password to get in. Now choose one that only you know.</p></div>
        <Notices params={await searchParams} />
        <form className="form" action={chooseOwnPasswordAction}>
          <PasswordField autoComplete="new-password" required minLength={MIN_PASSWORD} maxLength={128} hint={`At least ${MIN_PASSWORD} characters. A short sentence is easy to remember.`} />
          <button className="btn lg" type="submit">Save and continue</button>
        </form>
        <form action={signOutAction}><button className="btn ghost" type="submit">Use another account</button></form>
      </div>
    </AuthShell>
  );
}
