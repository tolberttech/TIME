import Link from "next/link";
import { LearnNav } from "@/components/class-front";
import { requireEnrolment } from "@/lib/class-access";
import { prisma } from "@/lib/db";

export const metadata = { title: "My notes" };

// Everything a student wrote under the lessons of this class, in the order of the course: to revise from.
export default async function MyNotes({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const { enrolment, cls } = await requireEnrolment(classId);
  const notes = await prisma.lessonNote.findMany({
    where: { enrolmentId: enrolment.id, text: { not: "" } },
    orderBy: [{ lesson: { module: { sort: "asc" } } }, { lesson: { sort: "asc" } }],
    include: { lesson: { select: { id: true, title: true, status: true } } },
  });
  const written = notes.filter((n) => n.text.trim());
  return (
    <div className="stack lg">
      <div className="stack">
        <p className="small"><Link href={`/learn/${classId}`}>{cls.course.title}</Link></p>
        <h1>My notes</h1>
        <p className="muted">What you wrote under your lessons. Your lecturer and classmates do not see it.</p>
        {enrolment.status === "ACTIVE" && <LearnNav classId={classId} />}
      </div>
      {written.length === 0 && <p className="card">You have no notes yet. Open a lesson and tap <strong>My notes</strong> under it.</p>}
      {written.map((n) => (
        <section className="card stack" key={n.lessonId} style={{ gap: 6 }}>
          <h2>{n.lesson.status === "PUBLISHED" ? <Link href={`/learn/${classId}/${n.lessonId}`}>{n.lesson.title}</Link> : n.lesson.title}</h2>
          <p style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{n.text}</p>
        </section>
      ))}
    </div>
  );
}
