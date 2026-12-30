import Link from "next/link";
import { contactOf } from "@/lib/phone";
import { notFound } from "next/navigation";
import { resetPasswordAction } from "@/app/academic-actions";
import { closePasswordHelpAction } from "@/app/password-actions";
import { formatDateTime } from "@/lib/format";
import { temporaryPassword } from "@/lib/temporary-password";
import { clearTwoStepAction } from "@/app/two-step-actions";
import { can } from "@/lib/permissions";
import { Notices } from "@/components/notice";
import { MIN_PASSWORD } from "@/lib/auth-core";
import { prisma } from "@/lib/db";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Set a new password" };

export default async function ResetPassword({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("users.resetPassword");
  const { id } = await params;
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target || target.id === me.id) notFound();
  return (
    <div className="stack lg" style={{ maxWidth: 520 }}>
      <div className="stack">
        <p className="small"><Link href="/admin/users">Accounts</Link></p>
        <h1>Set a new password</h1>
        <p className="muted">For <strong>{target.name}</strong> ({contactOf(target)}). Check who you are speaking to first. The person is signed out everywhere, and this is recorded in the activity log.</p>
        <Notices params={await searchParams} />
      </div>
      {target.passwordHelpAt && (
        <div className="card stack">
          <p><strong>Someone asked for this on {formatDateTime(target.passwordHelpAt)}.</strong> Contact {target.name} yourself on <strong>{contactOf(target)}</strong>. Never give the password to someone who calls or writes from another number.</p>
          <form action={closePasswordHelpAction}><input type="hidden" name="userId" value={target.id} /><button className="btn ghost sm" type="submit">No new password is needed</button></form>
        </div>
      )}
      <form className="card form" action={resetPasswordAction}>
        <input type="hidden" name="userId" value={target.id} />
        <div className="field">
          <label htmlFor="password">New password</label>
          <input id="password" name="password" type="text" autoComplete="off" required minLength={MIN_PASSWORD} maxLength={128} defaultValue={temporaryPassword()} aria-describedby="password-hint" />
          <span className="hint" id="password-hint">Use this one, or type another of at least {MIN_PASSWORD} characters. Give it to the person in private. They choose their own when they sign in.</span>
        </div>
        <button className="btn" type="submit">Set password</button>
      </form>
      {target.twoStepAt && (
        <section className="card stack" aria-labelledby="two-h">
          <h2 id="two-h">Second step at sign-in</h2>
          <p>{target.name} also needs a code from their phone to sign in.{can(me.role, "users.manage") ? " If they lost both their phone and their paper codes, turn it off here. Be sure who you are speaking to." : " If they lost their phone and their paper codes, an administrator can turn it off."}</p>
          {can(me.role, "users.manage") && <form action={clearTwoStepAction}><input type="hidden" name="userId" value={target.id} /><button className="btn danger" type="submit">Turn off the second step</button></form>}
        </section>
      )}
    </div>
  );
}
