import { SubNav } from "@/components/sub-nav";
import Link from "next/link";
import { FeePill } from "@/components/fees";
import { classLabel } from "@/lib/academics";
import { prisma } from "@/lib/db";
import { formatUsd, WARN_DAYS, type FeeStatus } from "@/lib/fees";
import { feeStatuses } from "@/lib/fees-data";
import { formatDate } from "@/lib/format";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Student balances" };

const PAGE = 100;

const FILTERS = {
  all: ["Everyone", () => true],
  due: [`Due in ${WARN_DAYS} days`, (s: FeeStatus) => s.state === "OWING" && s.daysLeft !== null && s.daysLeft <= WARN_DAYS],
  overdue: ["Access paused", (s: FeeStatus) => s.state === "OVERDUE"],
  first: ["Waiting for first payment", (s: FeeStatus) => s.state === "AWAITING_FIRST"],
  owing: ["Any balance", (s: FeeStatus) => s.balanceCents > 0],
} as const;

export default async function Balances({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("finance.view");
  const params = await searchParams;
  const show = typeof params.show === "string" && params.show in FILTERS ? (params.show as keyof typeof FILTERS) : "all";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  // The balance of every student is worked out before any are left off the page, so nobody who owes is missed.
  const everyone = await prisma.enrolment.findMany({
    where: { status: "ACTIVE", ...(q ? { user: { OR: [{ name: { contains: q, mode: "insensitive" } }, { studentNumber: { contains: q, mode: "insensitive" } }] } } : {}) },
    select: { id: true }, orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
  });
  const statuses = await feeStatuses(everyone.map((e) => e.id));
  const matching = everyone.filter((e) => { const s = statuses.get(e.id); return !!s && FILTERS[show][1](s); });
  const pages = Math.max(1, Math.ceil(matching.length / PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const rows = await prisma.enrolment.findMany({
    where: { id: { in: matching.slice((page - 1) * PAGE, page * PAGE).map((e) => e.id) } },
    include: { user: true, class: { include: { course: true, intake: true } } }, orderBy: [{ user: { name: "asc" } }, { id: "asc" }],
  });
  const owed = matching.reduce((n, e) => n + statuses.get(e.id)!.balanceCents, 0);
  const link = (p: number) => `/finance/students?${new URLSearchParams({ show, ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <div className="stack lg">
      <div className="stack">
        <h1>Student balances</h1>
        <SubNav label="Show">
          {Object.entries(FILTERS).map(([k, [label]]) => <Link key={k} href={`/finance/students?${new URLSearchParams({ show: k, ...(q ? { q } : {}) })}`} aria-current={show === k ? "page" : undefined}>{label}</Link>)}
        </SubNav>
        <form className="inline-form" method="get" role="search">
          <input type="hidden" name="show" value={show} />
          <label className="skip" htmlFor="q">Search by name or student number</label>
          <input id="q" name="q" type="search" placeholder="Name or student no." defaultValue={q} />
          <button className="btn sm" type="submit">Search</button>
        </form>
        {matching.length > 0 && <p className="muted small">{matching.length} {matching.length === 1 ? "enrolment" : "enrolments"}, {formatUsd(owed)} still owed in all.</p>}
      </div>
      <div tabIndex={0} className="table-wrap"><table>
        <thead><tr><th>Student</th><th>Class</th><th>Charged</th><th>Paid</th><th>Balance</th><th>Due</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((e) => {
            const s = statuses.get(e.id)!;
            return (
              <tr key={e.id}>
                <td><Link href={`/finance/students/${e.id}`}><strong>{e.user.name}</strong></Link><br /><span className="muted small">{e.user.studentNumber ?? ""}</span></td>
                <td>{classLabel(e.class)}</td>
                <td className="nowrap">{formatUsd(s.chargedCents)}</td>
                <td className="nowrap">{formatUsd(s.paidCents)}</td>
                <td className="nowrap"><strong>{formatUsd(s.balanceCents)}</strong></td>
                <td className="nowrap">{s.balanceCents > 0 && s.dueAt ? formatDate(s.dueAt) : "—"}</td>
                <td><FeePill status={s} /></td>
              </tr>
            );
          })}
          {rows.length === 0 && <tr><td colSpan={7}>No students match.</td></tr>}
        </tbody>
      </table></div>
      {pages > 1 && (
        <div className="pager">
          {page > 1 ? <a className="btn ghost sm" href={link(page - 1)}>Back</a> : <span />}
          <span className="muted small">Page {page} of {pages}</span>
          {page < pages ? <a className="btn ghost sm" href={link(page + 1)}>Next</a> : <span />}
        </div>
      )}
    </div>
  );
}
