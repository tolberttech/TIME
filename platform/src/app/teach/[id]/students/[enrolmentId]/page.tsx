import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { ProgressBar } from "@/components/learning";
import { attentionReasons, LESSON_GRACE_DAYS } from "@/lib/attention";
import { studentSoFar } from "@/lib/gradebook";
import { PASS_MARK } from "@/lib/grading";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { dueFor, isOver } from "@/lib/due";
import { formatDate, formatDateTime } from "@/lib/format";
import { CATEGORY_LABEL } from "@/lib/grading";
import { classCan } from "@/lib/permissions";
import { attendancePercent, neighbours, summarise } from "@/lib/progress";

export const metadata = { title: "Student in class" };

const CAME = { PRESENT: ["ok", "Present"], ABSENT: ["bad", "Absent"], EXCUSED: ["plain", "Excused"] } as const;

// Everything about one student in one class, so a lecturer can see where to help.
export default async function StudentInClass({ params }: { params: Promise<{ id: string; enrolmentId: string }> }) {
  const { id, enrolmentId } = await params;
  const { access, cls } = await requireClassStaff(id);
  const marks = classCan(access, "assessments.manage");
  const e = await prisma.enrolment.findFirst({ where: { id: enrolmentId, classId: id, status: "ACTIVE" }, include: { user: true, progress: true, attendance: { include: { session: true }, orderBy: { session: { startsAt: "desc" } } } } });
  if (!e) notFound();
  const [modules, work, classmates, questions] = await Promise.all([
    prisma.module.findMany({ where: { courseId: cls.courseId, lessons: { some: { status: "PUBLISHED" } } }, orderBy: { sort: "asc" }, include: { lessons: { where: { status: "PUBLISHED" }, orderBy: { sort: "asc" } } } }),
    prisma.assessment.findMany({ where: { classId: id, status: { not: "DRAFT" } }, orderBy: { createdAt: "asc" }, include: { submissions: { where: { enrolmentId } }, extraTime: { where: { enrolmentId } } } }),
    prisma.enrolment.findMany({ where: { classId: id, status: "ACTIVE" }, orderBy: { user: { name: "asc" } }, select: { id: true, user: { select: { name: true } } } }),
    prisma.lessonQuestion.count({ where: { enrolmentId, answer: null } }),
  ]);
  const lessons = modules.flatMap((m) => m.lessons);
  const doneAt = new Map(e.progress.map((p) => [p.lessonId, p.completedAt]));
  const done = new Set(doneAt.keys());
  const cutoff = new Date(Date.now() - LESSON_GRACE_DAYS * 24 * 60 * 60 * 1000);
  const expected = lessons.filter((l) => l.kind === "ONLINE" && l.publishedAt && l.publishedAt <= cutoff);
  const missed = work.filter((a) => a.kind !== "OFFLINE" && isOver(a.dueAt, a.extraTime) && !a.submissions.some((s) => s.submittedAt || s.score !== null));
  // The same reasons as in the class list.
  const reasons = attentionReasons({ attendance: e.attendance.map((a) => a.status), lessonsExpected: expected.length, lessonsDone: expected.filter((l) => done.has(l.id)).length, missedWork: missed.length });
  const soFar = marks ? studentSoFar(work) : null;
  const att = attendancePercent(e.attendance.map((a) => a.status));
  const last = e.progress.reduce<Date | null>((d, p) => (!d || p.completedAt > d ? p.completedAt : d), null);
  const { previous, next } = neighbours(classmates, enrolmentId);
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}`}>{cls.course.title}</Link></p>
        <h1>{e.user.name}</h1>
        <p className="muted">{[e.user.studentNumber, `joined ${formatDate(e.enrolledAt)}`, e.user.phone].filter(Boolean).join(" · ")}</p>
        {reasons.length > 0
          ? <p className="row" style={{ gap: 6 }}><strong>Needs attention:</strong>{reasons.map((r) => <span className="pill bad" key={r}>{r}</span>)}</p>
          : <p className="muted">Nothing here needs your attention.</p>}
        <p className="row">
          <Link className="btn" href={`/messages/new?to=${e.userId}`}><Icon name="chat" size={16} />Message {e.user.name.split(" ")[0]}</Link>
          {questions > 0 && <Link className="btn ghost" href={`/teach/${id}/questions`}>{questions} {questions === 1 ? "question" : "questions"} to answer</Link>}
        </p>
      </div>

      <section className="card stack" aria-labelledby="lessons-h">
        <h2 id="lessons-h">Lessons</h2>
        <ProgressBar progress={summarise(lessons, done)} />
        <p className="small muted">{last ? `Last finished a lesson on ${formatDate(last)}.` : "Has not finished a lesson yet."}</p>
        {modules.map((m) => (
          <details key={m.id}>
            <summary>{m.title} <span className="muted small">· {m.lessons.filter((l) => done.has(l.id)).length} of {m.lessons.length} done</span></summary>
            <ul className="lesson-list" style={{ marginTop: 8 }}>
              {m.lessons.map((l) => (
                <li key={l.id}><span>{l.title}{l.kind === "PRACTICAL" && <span className="muted small"> · practical</span>}</span>
                  {doneAt.has(l.id) ? <span className="pill ok nowrap">Done {formatDate(doneAt.get(l.id)!)}</span> : <span className="pill plain">Not yet</span>}</li>
              ))}
            </ul>
          </details>
        ))}
        {lessons.length === 0 && <p className="muted">No lessons are published yet.</p>}
      </section>

      {marks && (
        <section className="card stack" aria-labelledby="work-h">
          <h2 id="work-h">Work and marks</h2>
          {soFar && <p className="muted">On what is marked so far: <strong>{soFar.percent}%</strong>. The pass mark is {PASS_MARK}.</p>}
          <ul className="lesson-list">
            {work.map((a) => {
              const s = a.submissions[0], scored = s?.score !== null && s?.score !== undefined, due = dueFor(a.dueAt, a.extraTime);
              const [look, state] = scored ? ["ok", `${s.score} of ${a.maxScore}`] : s?.submittedAt ? ["wait", "To mark"] : missed.includes(a) ? ["bad", "Not handed in"] : ["plain", a.kind === "OFFLINE" ? "No mark yet" : s ? "Started" : a.status === "CLOSED" ? "Closed" : "Waiting"];
              // A quiz is marked by the platform, and written work only once it is here.
              const markable = a.kind === "OFFLINE" || (a.kind === "WRITTEN" && s?.submittedAt);
              return (
                <li key={a.id}>
                  <span><Link href={`/teach/${id}/assessments/${a.id}${markable ? `/mark/${enrolmentId}` : ""}`}>{a.title}</Link><br />
                    <span className="muted small">{CATEGORY_LABEL[a.category]}{s?.submittedAt && a.kind !== "OFFLINE" ? ` · handed in ${formatDateTime(s.submittedAt)}` : due ? ` · due ${formatDateTime(due)}` : ""}</span></span>
                  <span className={`pill nowrap ${look}`}>{state}</span>
                </li>
              );
            })}
          </ul>
          {work.length === 0 && <p className="muted">No work has been set yet.</p>}
        </section>
      )}

      <section className="card stack" aria-labelledby="att-h">
        <h2 id="att-h">Attendance{att === null ? "" : `: ${att}%`}</h2>
        <ul className="lesson-list">
          {e.attendance.map((a) => (
            <li key={a.sessionId}><span>{a.session.title}<br /><span className="muted small">{formatDateTime(a.session.startsAt)}</span></span><span className={`pill ${CAME[a.status][0]}`}>{CAME[a.status][1]}</span></li>
          ))}
        </ul>
        {e.attendance.length === 0 && <p className="muted">No attendance has been taken yet.</p>}
      </section>

      {(previous || next) && (
        <nav className="row between" aria-label="Other students">
          {previous ? <Link className="btn ghost" href={`/teach/${id}/students/${previous.id}`}>Previous: {previous.user.name}</Link> : <span />}
          {next && <Link className="btn ghost" href={`/teach/${id}/students/${next.id}`}>Next: {next.user.name}</Link>}
        </nav>
      )}
    </div>
  );
}
