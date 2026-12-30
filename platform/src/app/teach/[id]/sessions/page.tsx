import Link from "next/link";
import { cancelSessionAction, createSessionAction, saveRecordingAction } from "@/app/teaching-actions";
import { KindPill, TeachNav } from "@/components/learning";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { livekitKeys } from "@/lib/livekit";
import { formatDateTime } from "@/lib/format";
import { meetingService } from "@/lib/video";
import { MOST_WEEKS } from "@/lib/weekly";

export const metadata = { title: "Sessions" };

export default async function Sessions({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { access, cls } = await requireClassStaff(id, "sessions.manage");
  const sessions = await prisma.classSession.findMany({ where: { classId: id }, orderBy: { startsAt: "asc" }, include: { attendance: true } });
  const now = new Date();
  // Without a meeting link, an online class is held in the classroom here.
  const inside = Boolean(livekitKeys());
  const past = sessions.filter((s) => s.startsAt <= now).reverse();
  const groups = [
    ["to-take", "Attendance to take", past.filter((s) => !s.attendance.length)],
    ["coming", "Coming sessions", sessions.filter((s) => s.startsAt > now)],
    ["past", "Past sessions", past.filter((s) => s.attendance.length)],
  ] as const;
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}`}>{cls.course.title}</Link></p>
        <h1>Sessions and attendance</h1>
        <p className="muted">Live online classes and in-person practical sessions. Times are in Liberia time.</p>
        <TeachNav classId={id} access={access} />
        <Notices params={await searchParams} />
      </div>
      {sessions.length === 0 && <p className="card">No sessions yet. Add the first one below.</p>}
      {groups.map(([key, heading, list]) => list.length > 0 && (
        <section className="stack" key={key} aria-labelledby={`${key}-h`}>
          <h2 id={`${key}-h`}>{heading}</h2>
          <div tabIndex={0} className="table-wrap"><table>
            <thead><tr><th>When</th><th>Session</th><th>Kind</th><th>Attendance</th><th>Recording</th><th></th></tr></thead>
            <tbody>{list.map((s) => {
            const present = s.attendance.filter((a) => a.status === "PRESENT").length;
            return (
              <tr key={s.id}>
                <td className="nowrap">{formatDateTime(s.startsAt)}</td>
                <td>{s.title}{s.meetingUrl && <><br /><a className="small" href={s.meetingUrl} target="_blank" rel="noopener noreferrer">Join{meetingService(s.meetingUrl) ? ` on ${meetingService(s.meetingUrl)}` : ""}</a></>}</td>
                <td><KindPill kind={s.kind} /></td>
                <td className="nowrap">{s.attendance.length ? `${present} of ${s.attendance.length} present` : "Not taken"}</td>
                <td>
                  {s.kind === "ONLINE" && s.startsAt < now ? (
                    <form className="inline-form" action={saveRecordingAction}>
                      <input type="hidden" name="classId" value={id} /><input type="hidden" name="sessionId" value={s.id} />
                      <label className="skip" htmlFor={`rec-${s.id}`}>Link to the recording of {s.title}</label>
                      <input id={`rec-${s.id}`} name="recordingUrl" type="text" inputMode="url" maxLength={500} placeholder="https://" defaultValue={s.recordingUrl ?? ""} style={{ width: "13rem" }} />
                      <button className="btn ghost sm" type="submit">Save</button>
                    </form>
                  ) : <span className="muted">—</span>}
                </td>
                <td><div className="row"><Link className="btn ghost sm" href={`/teach/${id}/sessions/${s.id}`} aria-label={`Take attendance for ${s.title}`}>Take attendance</Link>
                  {s.startsAt > now && !s.attendance.length && <Link className="btn ghost sm" href={`/teach/${id}/sessions/${s.id}/change`} aria-label={`Change ${s.title}`}>Change</Link>}</div>
                  {s.startsAt > now && !s.attendance.length && (
                    <details className="cancel-session"><summary>Cancel session</summary>
                      <form action={cancelSessionAction}>
                        <input type="hidden" name="classId" value={id} /><input type="hidden" name="sessionId" value={s.id} />
                        <p className="small">Your students will be told.</p>
                        <button className="btn danger sm" type="submit">Yes, cancel it</button>
                      </form>
                    </details>
                  )}</td>
              </tr>
            );
            })}</tbody>
          </table></div>
        </section>
      ))}
      <form className="card form" action={createSessionAction}>
        <h2>Add a session</h2>
        <input type="hidden" name="classId" value={id} />
        <div className="grid">
          <div className="field"><label htmlFor="s-title">Title</label><input id="s-title" name="title" type="text" required maxLength={120} placeholder="Week 1 live class" /></div>
          <div className="field"><label htmlFor="s-kind">Kind</label><select id="s-kind" name="kind" required><option value="ONLINE">Online (live class)</option><option value="PRACTICAL">Practical (in person)</option></select></div>
          <div className="field"><label htmlFor="s-when">Date and time</label><input id="s-when" name="startsAt" type="datetime-local" required /></div>
          <div className="field"><label htmlFor="s-weeks">Every week, for how many weeks?</label><input id="s-weeks" name="weeks" type="number" inputMode="numeric" min={1} max={MOST_WEEKS} defaultValue={1} aria-describedby="s-weeks-hint" /><span className="hint" id="s-weeks-hint">1 is a single session. With 12, &ldquo;Week 1&rdquo; in the title counts up to &ldquo;Week 12&rdquo;.</span></div>
          <div className="field"><label htmlFor="s-url">Meeting link <span className="muted">{inside ? "(only for an outside service)" : "(needed for online)"}</span></label><input id="s-url" name="meetingUrl" type="text" inputMode="url" maxLength={500} placeholder="https://meet.google.com/…" aria-describedby="s-url-hint" /></div>
        </div>
        <p className="hint small muted" id="s-url-hint">{inside && <>Leave the link empty to teach in the TIME classroom: at the time, open your class page and tap <strong>Start class</strong>. Large or long classes can use an outside service instead. </>}Create the meeting in Google Meet, Zoom, Microsoft Teams or another service, then paste its link here. Your students are told about the session at once. After the class, paste the link to its recording in the list above for students who missed it.</p>
        <div><button className="btn" type="submit">Add session</button></div>
      </form>
    </div>
  );
}
