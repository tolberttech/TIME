import Link from "next/link";
import { redirect } from "next/navigation";
import encodeQR from "qr";
import { startTwoStepAction, stopTwoStepAction } from "@/app/two-step-actions";
import { Notices } from "@/components/notice";
import { TwoStep } from "@/components/two-step";
import { prisma } from "@/lib/db";
import { contactOf } from "@/lib/phone";
import { requireUser } from "@/lib/session";
import { appLink, base32, unseal } from "@/lib/totp";
import { master } from "@/lib/two-step";

export const metadata = { title: "Second step at sign-in" };

export default async function TwoStepPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const { twoStepAt, twoStep } = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoStepAt: true, twoStep: true } });
  const on = Boolean(twoStepAt);
  if (user.role === "STUDENT" && !on) redirect("/account/settings");
  // The secret is shown only while it is being set up.
  const secret = !on && twoStep ? unseal(twoStep.secret, master()) : null;
  const link = secret ? appLink(secret, contactOf(user)) : "";
  return (
    <div className="stack lg" style={{ maxWidth: 600 }}>
      <div className="stack">
        <p className="small"><Link href="/account/settings">Your account</Link></p>
        <h1>Second step at sign-in</h1>
        <p className="muted">After your password, you type a code from an app on your phone. Someone who learns your password still cannot open your account.</p>
        <Notices params={await searchParams} />
        {on && <p><span className="pill ok">On</span></p>}
      </div>
      {(on || secret) && <TwoStep on={on} qr={link && encodeQR(link, "svg")} secret={secret ? base32(secret).replace(/(.{4})(?=.)/g, "$1 ") : ""} link={link} left={twoStep?.codes.length ?? 0} />}
      {!on && (
        <form className="card form" action={startTwoStepAction}>
          <h2>{secret ? "Start again with a new key" : "Set it up"}</h2>
          {!secret && <p>You need your phone and a pen. It takes about three minutes.</p>}
          <div className="field"><label htmlFor="password">Your password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
          <div><button className={secret ? "btn ghost" : "btn"} type="submit">{secret ? "Make a new key" : "Start"}</button></div>
        </form>
      )}
      {on && (
        <details className="card">
          <summary>Turn it off, or move to a new phone</summary>
          <form className="form" action={stopTwoStepAction} style={{ marginTop: 12 }}>
            <p>To use a new phone, turn it off here and set it up again on the new one.</p>
            <div className="field"><label htmlFor="off-password">Your password</label><input id="off-password" name="password" type="password" autoComplete="current-password" required /></div>
            <div><button className="btn danger" type="submit">Turn off the second step</button></div>
          </form>
        </details>
      )}
    </div>
  );
}
