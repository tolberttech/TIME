// The front of the classroom, on the class page of students and of staff: the board, which says what is
// happening now, and everyone in the class at their desks.
import Link from "next/link";
import { after } from "next/server";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icons";
import { NavLink } from "@/components/nav-link";
import { Online } from "@/components/online";
import { StartClass } from "@/components/start-class";
import { SubNav } from "@/components/sub-nav";
import { liveCall } from "@/lib/class-call";
import { tidyNotes } from "@/lib/class-notes";
import { prisma } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { livekitKeys } from "@/lib/livekit";
import { writableAmong } from "@/lib/messages";
import { photoUrl } from "@/lib/people-rules";
import { presenceFor } from "@/lib/presence";
import type { CurrentUser } from "@/lib/session";
import { meetingService } from "@/lib/video";

const DESKS = 18;

// What is on now, or when the class next meets. Shown on the board.
export async function BoardNow({ classId, staff }: { classId: string; staff: boolean }) {
  const inside = Boolean(livekitKeys());
  after(() => tidyNotes(classId));
  const [call, next] = await Promise.all([
    liveCall({ classId }),
    prisma.classSession.findFirst({ where: { classId, startsAt: { gte: new Date(Date.now() - 2 * 60 * 60 * 1000) } }, orderBy: { startsAt: "asc" } }),
  ]);
  if (call) {
    return (
      <div className="board-now live">
        <p><span className="live-dot" aria-hidden="true" /><strong>Class is on now</strong><span>{call.by} is teaching</span></p>
        <p className="row">{call.inside ? <Link className="btn light-solid" href={call.url} prefetch={false}><Icon name="board" size={18} />Enter the classroom</Link> : <a className="btn light-solid" href={call.url} target="_blank" rel="noopener noreferrer">Join the class</a>}</p>
      </div>
    );
  }
  const service = next?.meetingUrl ? meetingService(next.meetingUrl) : null;
  return (
    <div className="board-now">
      {next ? <p><strong>Next class: {next.title}</strong><span>{formatDateTime(next.startsAt)} (Liberia time)</span></p>
        : <p><strong>No class is planned yet</strong><span>{staff ? "Add one under Sessions and attendance, or start now." : "Your lecturer will add the next one. Until then, study the lessons below."}</span></p>}
      <p className="row">
        {staff && inside && <StartClass classId={classId} />}
        {next?.meetingUrl && <a className="btn light sm" href={next.meetingUrl} target="_blank" rel="noopener noreferrer">{staff ? "Open" : "Join on"} {service ?? "the meeting"}</a>}
        {!staff && next && !next.meetingUrl && next.kind === "ONLINE" && <span className="small">The classroom opens here when your lecturer starts the class.</span>}
        {!staff && next && <Link className="board-link small" href="/account/settings#reminders"><Icon name="bell" size={15} />Reminders</Link>}
      </p>
    </div>
  );
}

export async function Desks({ user, classId }: { user: CurrentUser; classId: string }) {
  const face = { select: { id: true, name: true, photoAt: true } } as const;
  const [staff, students] = await Promise.all([
    prisma.classStaff.findMany({ where: { classId, user: { status: "ACTIVE" } }, include: { user: face }, orderBy: { role: "asc" } }),
    prisma.enrolment.findMany({ where: { classId, status: "ACTIVE", user: { status: "ACTIVE" } }, include: { user: face }, orderBy: { user: { name: "asc" } } }),
  ]);
  // Green dots only for those this person may write to.
  const here = await presenceFor(await writableAmong(user, [...staff, ...students].map((p) => p.userId)));
  const on = (id: string) => (here.get(id)?.online ? 0 : 1);
  // Your own desk first, then those who are here now.
  const seats = [...students].sort((a, b) => Number(b.userId === user.id) - Number(a.userId === user.id) || on(a.userId) - on(b.userId));
  const seat = (u: { id: string; name: string; photoAt: Date | null }, role?: string) => (
    <li key={u.id} className={role ? "desk front" : "desk"}>
      <Link href={`/people/${u.id}`}>
        <Online online={here.get(u.id)?.online} seen={here.get(u.id)?.seen}><Avatar name={u.name} photo={photoUrl(u.id, u.photoAt)} size={48} /></Online>
        <span className="desk-top"><strong>{u.id === user.id ? "You" : u.name.split(" ")[0]}</strong>{role && <small>{role}</small>}</span>
      </Link>
    </li>
  );
  return (
    <section className="desks" aria-labelledby="desks-h">
      <h2 id="desks-h" className="skip">In the classroom</h2>
      {staff.length > 0 && <ul className="desk-row">{staff.map((s) => seat(s.user, s.role === "LECTURER" ? "Lecturer" : "Facilitator"))}</ul>}
      {seats.length > 0 ? <ul className="desk-row">{seats.slice(0, DESKS).map((s) => seat(s.user))}</ul> : <p className="small muted">No students yet.</p>}
      {seats.length > DESKS && <p className="small muted">and {seats.length - DESKS} more. See everyone in the <Link href={`/classroom/${classId}`}>class chat</Link>.</p>}
    </section>
  );
}

// A student's way around their classroom.
export function LearnNav({ classId }: { classId: string }) {
  return (
    <SubNav label="Classroom">
      <NavLink href={`/learn/${classId}`} exact>Classroom</NavLink>
      <NavLink href={`/learn/${classId}/notes`}>My notes</NavLink>
      <NavLink href={`/classroom/${classId}`}>Class chat</NavLink>
      <NavLink href={`/discussion/${classId}`}>Discussion</NavLink>
    </SubNav>
  );
}
