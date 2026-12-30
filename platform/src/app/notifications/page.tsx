import { markNotificationsReadAction } from "@/app/community-actions";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Notifications" };

const PAGE = 60;

export default async function Notifications({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const params = await searchParams;
  const [total, unread] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id } }),
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
  ]);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const items = await prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE });
  return (
    <div className="stack lg" style={{ maxWidth: 720 }}>
      <div className="stack">
        <h1>Notifications</h1>
        <Notices params={params} />
        {unread > 0 && <form action={markNotificationsReadAction}><button className="btn ghost sm" type="submit">Mark all {unread} as read</button></form>}
      </div>
      {items.length === 0 && <p className="card">Nothing yet. You will see approvals, payments, results and messages from your class here.</p>}
      {items.map((n) => (
        <article className="card stack" key={n.id} style={{ gap: 4, borderColor: n.readAt ? undefined : "var(--olive-deep)" }}>
          <div className="row between"><h2 style={{ fontSize: "1.02rem" }}>{n.title}</h2>{!n.readAt && <span className="pill">New</span>}</div>
          <p style={{ whiteSpace: "pre-line" }}>{n.body}</p>
          <p className="small muted">{formatDateTime(n.createdAt)}{n.href ? <> · <a href={`/notifications/${n.id}/open`} aria-label={`Open: ${n.title}`}>Open</a></> : null}</p>
        </article>
      ))}
      {pages > 1 && (
        <div className="pager">
          {page > 1 ? <a className="btn ghost sm" href={`/notifications?page=${page - 1}`}>Newer</a> : <span />}
          <span className="muted small">Page {page} of {pages}</span>
          {page < pages ? <a className="btn ghost sm" href={`/notifications?page=${page + 1}`}>Older</a> : <span />}
        </div>
      )}
    </div>
  );
}
