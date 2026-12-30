import Link from "next/link";
import { LearnNav } from "@/components/class-front";
import { Practice } from "@/components/practice";
import { requireEnrolment } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { pickRevision } from "@/lib/practice";
import { revisable } from "@/lib/practice-results";

export const metadata = { title: "Quick revision" };

// Practice questions from every lesson the student has finished, mixed, to keep what was learned.
export default async function Revise({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const { enrolment, cls } = await requireEnrolment(classId);
  const all = await prisma.practiceQuestion.findMany({
    where: revisable(cls.courseId, enrolment.id), orderBy: [{ lesson: { module: { sort: "asc" } } }, { lesson: { sort: "asc" } }, { sort: "asc" }],
    // The right answers are never sent with the page.
    select: { id: true, type: true, text: true, options: true, lesson: { select: { id: true, title: true } }, answers: { where: { enrolmentId: enrolment.id }, select: { right: true, firstRight: true, answeredAt: true } } },
  });
  const chosen = pickRevision(all.map((q) => ({ ...q, answer: q.answers[0] ?? null })));
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/learn/${classId}`}>{cls.course.title}</Link></p>
        <h1>Quick revision</h1>
        {enrolment.status === "ACTIVE" && <LearnNav classId={classId} />}
      </div>
      {chosen.length === 0 ? (
        <p className="card">Nothing to revise yet. Finish a lesson that has practice questions, and they come back here for you to practise.</p>
      ) : (
        <>
          <Practice key={chosen.map((q) => q.id).join()} classId={classId} title="How much do you remember?" intro="A mix from the lessons you finished. What you found hard comes first. This does not count toward your grade."
            questions={chosen.map((q) => ({ id: q.id, type: q.type, text: q.text, options: q.options, done: false, lesson: q.lesson }))} />
          <p className="row"><a className="btn ghost" href={`/learn/${classId}/revise`}>{all.length > chosen.length ? "Give me other questions" : "Start again"}</a><Link href={`/learn/${classId}`}>Back to the class</Link></p>
        </>
      )}
    </div>
  );
}
