import Link from "next/link";
import { notFound } from "next/navigation";
import { changeSessionAction } from "@/app/teaching-actions";
import { KindPill } from "@/components/learning";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { livekitKeys } from "@/lib/livekit";
import { sameWeekly } from "@/lib/weekly";

export const metadata = { title: "Change a session" };

export default async function ChangeSession({ params, searchParams }: { params: Promise<{ id: string; sessionId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id, sessionId } = await params;
  const { cls } = await requireClassStaff(id, "sessions.manage");
  const open = { classId: id, startsAt: { gt: new Date() }, attendance: { none: {} } };
  const s = await prisma.classSession.findFirst({ where: { id: sessionId, ...open } });
  if (!s) notFound();
  const later = sameWeekly(s, await prisma.classSession.findMany({ where: { ...open, kind: s.kind }, select: { startsAt: true } })).length;
  const inside = Boolean(livekitKeys());
  return (
    <div className="stack lg" style={{ maxWidth: 640 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/sessions`}>Sessions of {cls.course.title}</Link></p>
        <h1>Change {s.title}</h1>
        <p className="row"><KindPill kind={s.kind} /><span className="muted">{formatDateTime(s.startsAt)} (Liberia time)</span></p>
        <Notices params={await searchParams} />
      </div>
      <form className="card form" action={changeSessionAction}>
        <input type="hidden" name="classId" value={id} /><input type="hidden" name="sessionId" value={s.id} />
        <div className="field"><label htmlFor="c-when">Date and time</label><input id="c-when" name="startsAt" type="datetime-local" required defaultValue={s.startsAt.toISOString().slice(0, 16)} /></div>
        <div className="field"><label htmlFor="c-title">Title</label><input id="c-title" name="title" type="text" required maxLength={120} defaultValue={s.title} /></div>
        <div className="field"><label htmlFor="c-url">Meeting link {(inside || s.kind === "PRACTICAL") && <span className="muted">(optional)</span>}</label><input id="c-url" name="meetingUrl" type="text" inputMode="url" maxLength={500} placeholder="https://" defaultValue={s.meetingUrl ?? ""} /></div>
        {later > 0 && (
          <label className="check"><input type="checkbox" name="later" value="yes" /><span>Change the {later === 1 ? "session" : `${later} sessions`} after it on the same weekday and time too <span className="muted">(the time and the link, not the title)</span></span></label>
        )}
        <p className="small muted">Your students are told of a new time or link, and their reminders move with it.</p>
        <div className="row"><button className="btn" type="submit">Save the change</button><Link className="btn ghost" href={`/teach/${id}/sessions`}>Go back</Link></div>
      </form>
    </div>
  );
}
