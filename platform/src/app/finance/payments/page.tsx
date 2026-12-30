import { SubNav } from "@/components/sub-nav";
import Link from "next/link";
import { confirmPaymentAction, confirmPaymentsAction, rejectPaymentAction } from "@/app/finance-actions";
import { PAYMENT_STATE } from "@/components/fees";
import { Notices } from "@/components/notice";
import { StatementMatch } from "@/components/statement-match";
import { Shown } from "@/components/shown";
import type { Prisma } from "@/generated/prisma/client";
import { classLabel } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { formatUsd, METHOD_LABEL, normaliseReference } from "@/lib/fees";
import { formatDate, formatDateTime } from "@/lib/format";
import { can } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";
import { Intro } from "@/components/intro";

export const metadata = { title: "Payments" };

export default async function Payments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireCapability("finance.view");
  const params = await searchParams;
  const decided = params.show === "decided";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 80) : "";
  const has = { contains: q, mode: "insensitive" as const };
  // A reference is found however it is typed: with spaces, or in small letters.
  const found: Prisma.PaymentWhereInput = q ? { OR: [{ reference: { contains: normaliseReference(q), mode: "insensitive" } }, { receiptNumber: has }, { enrolment: { user: { OR: [{ name: has }, { studentNumber: has }] } } }] } : {};
  const here: Prisma.PaymentWhereInput = { status: decided ? { not: "SUBMITTED" } : "SUBMITTED" };
  const other: Prisma.PaymentWhereInput = { status: decided ? "SUBMITTED" : { not: "SUBMITTED" } };
  const [payments, total, elsewhere] = await Promise.all([
    prisma.payment.findMany({
      where: { ...here, ...found }, orderBy: { createdAt: decided ? "desc" : "asc" }, take: 100,
      include: { decidedBy: true, enrolment: { include: { user: true, class: { include: { course: true, intake: true } } } } },
    }),
    prisma.payment.count({ where: { ...here, ...found } }),
    q ? prisma.payment.count({ where: { ...other, ...found } }) : Promise.resolve(0),
  ]);
  // Everything waiting, to check against a statement, and which of those references were confirmed before.
  const waiting = !decided && can(me.role, "finance.manage") ? await prisma.payment.findMany({ where: here, orderBy: { createdAt: "asc" }, take: 500, select: { id: true, reference: true, amountCents: true, enrolment: { select: { user: { select: { name: true, studentNumber: true } } } } } }) : [];
  const used = new Set((waiting.length ? await prisma.payment.findMany({ where: { status: "CONFIRMED", reference: { in: waiting.map((p) => p.reference) } }, select: { reference: true } }) : []).map((p) => p.reference));
  const search = q ? `q=${encodeURIComponent(q)}` : "";
  const manage = can(me.role, "finance.manage");
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Payments</h1>
        <Intro more="Check the amount and the date on the Mobile Money or bank statement.">Confirm a payment only when you find it on the statement. A student&apos;s message or screenshot is not proof.</Intro>
        <Notices params={params} />
        <SubNav label="Show">
          <Link href="/finance/payments" aria-current={decided ? undefined : "page"}>To confirm</Link>
          <Link href="/finance/payments?show=decided" aria-current={decided ? "page" : undefined}>Confirmed and rejected</Link>
        </SubNav>
        <form className="inline-form" method="get" role="search">
          {decided && <input type="hidden" name="show" value="decided" />}
          <label className="skip" htmlFor="q">Search by reference, receipt, name or student number</label>
          <input id="q" name="q" type="search" maxLength={80} placeholder="Reference, receipt or name" defaultValue={q} autoComplete="off" />
          <button className="btn sm" type="submit">Search</button>
          {q && <Link className="small" href={decided ? "/finance/payments?show=decided" : "/finance/payments"}>Show all</Link>}
        </form>
        <Shown shown={payments.length} total={total} one="payment" many="payments" hint={decided ? "Search to find an older one." : "The next ones appear as you confirm these. You can also search."} />
        {elsewhere > 0 && <p className="notice info">{elsewhere} {elsewhere === 1 ? "payment matches" : "payments match"} under <Link href={decided ? `/finance/payments?${search}` : `/finance/payments?show=decided&${search}`}>{decided ? "To confirm" : "Confirmed and rejected"}</Link>.</p>}
      </div>
      {waiting.length > 0 && !q && (
        <details>
          <summary>Check them against a statement</summary>
          <form className="card form" action={confirmPaymentsAction} style={{ marginTop: 10 }}>
            <StatementMatch key={waiting.map((p) => p.id).join()} payments={waiting.map((p) => ({ id: p.id, reference: p.reference, amountCents: p.amountCents, used: used.has(p.reference), amount: formatUsd(p.amountCents), who: `${p.enrolment.user.name}${p.enrolment.user.studentNumber ? ` (${p.enrolment.user.studentNumber})` : ""}` }))} />
          </form>
        </details>
      )}
      {payments.length === 0 && <p className="card">{q ? "No payment here matches your search." : decided ? "No payments have been confirmed or rejected yet." : "No payments are waiting."}</p>}
      {payments.map((p) => (
        <article className="card stack" key={p.id}>
          <div className="row between">
            <h2>{formatUsd(p.amountCents)} <span className="muted small">· {METHOD_LABEL[p.method]}</span></h2>
            <span className={`pill ${PAYMENT_STATE[p.status][0]}`}>{PAYMENT_STATE[p.status][1]}</span>
          </div>
          <p><strong>Reference: {p.reference}</strong> · paid on {formatDate(p.paidOn)}</p>
          <p><Link href={`/finance/students/${p.enrolmentId}`}>{p.enrolment.user.name}</Link>{p.enrolment.user.studentNumber ? ` (${p.enrolment.user.studentNumber})` : ""} · {classLabel(p.enrolment.class)} <span className="muted small">· reported {formatDateTime(p.createdAt)}</span></p>
          {p.status !== "SUBMITTED" && <p className="small muted">{PAYMENT_STATE[p.status][1]} by {p.decidedBy?.name ?? "a removed account"}{p.decidedAt ? ` on ${formatDateTime(p.decidedAt)}` : ""}{p.receiptNumber ? ` · receipt ${p.receiptNumber}` : ""}{p.rejectReason ? `: "${p.rejectReason}"` : ""}</p>}
          {p.status === "SUBMITTED" && manage && (
            <div className="row" style={{ alignItems: "flex-end" }}>
              <form action={confirmPaymentAction}><input type="hidden" name="paymentId" value={p.id} />{q && <input type="hidden" name="list-q" value={q} />}<button className="btn" type="submit">Confirm payment</button></form>
              <form className="inline-form" action={rejectPaymentAction}>
                <input type="hidden" name="paymentId" value={p.id} />{q && <input type="hidden" name="list-q" value={q} />}
                <label className="skip" htmlFor={`reason-${p.id}`}>Reason for rejecting</label>
                <input id={`reason-${p.id}`} name="reason" type="text" required minLength={5} maxLength={500} placeholder="Reason for rejecting" />
                <button className="btn danger" type="submit">Reject</button>
              </form>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
