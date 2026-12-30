import Link from "next/link";
import { askPasswordAction } from "@/app/password-actions";
import { AuthShell } from "@/components/auth-shell";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";

export const metadata = { title: "Forgot your password?" };

export default async function PasswordHelp({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  return (
    <AuthShell>
      <div className="card auth-card stack">
        <div className="auth-head"><h1>Forgot your password?</h1><p className="muted">Ask the TIME office for a new one.</p></div>
        <Notices params={params} />
        {params.ok ? (
          <>
            <h2>What happens now</h2>
            <p>They will contact you on the phone number or email of your account and give you a new password. When you sign in with it, you choose your own.</p>
            <p>If you hear nothing, <a href="https://www.timeliberia.org/contact">contact the TIME office</a>.</p>
            <p className="small muted">TIME never asks you for your password, or for money to reset it.</p>
          </>
        ) : (
          <form className="form" action={askPasswordAction}>
            <div className="field">
              <label htmlFor="login">Email address or phone number of your account</label>
              <div className="input-icon"><Icon name="user" size={19} /><input id="login" name="login" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={200} placeholder="0777 123 456 or your email" defaultValue={typeof params.login === "string" ? params.login : ""} /></div>
            </div>
            <button className="btn lg" type="submit">Ask for a new password</button>
          </form>
        )}
        <Link className="btn ghost" href="/sign-in">Back to sign in</Link>
      </div>
    </AuthShell>
  );
}
