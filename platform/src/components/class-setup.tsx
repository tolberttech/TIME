import Link from "next/link";
import { Icon } from "@/components/icons";
import { prisma } from "@/lib/db";

// A new class needs four things. The list goes away once they are all there.
export async function ClassSetup({ classId, courseId }: { classId: string; courseId: string }) {
  const [lesson, session, assessment, hello] = await Promise.all([
    prisma.lesson.count({ where: { status: "PUBLISHED", module: { courseId } }, take: 1 }),
    prisma.classSession.count({ where: { classId }, take: 1 }),
    prisma.assessment.count({ where: { classId }, take: 1 }),
    prisma.classChatMessage.count({ where: { classId, author: { classStaff: { some: { classId } } } }, take: 1 }),
  ]);
  const steps = [
    { done: hello > 0, name: "Say welcome in the class chat", href: `/classroom/${classId}` },
    { done: lesson > 0, name: "Publish your first lesson", href: `/teach/${classId}/content` },
    { done: session > 0, name: "Plan your first live class", href: `/teach/${classId}/sessions` },
    { done: assessment > 0, name: "Set your first quiz or assignment", href: `/teach/${classId}/assessments` },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <section className="card stack" aria-labelledby="setup-h" style={{ gap: 8 }}>
      <h2 id="setup-h">Get your class ready <span className="small muted">· {done} of {steps.length} done</span></h2>
      <ol className="setup-steps">
        {steps.map((s) => (
          <li key={s.href} className={s.done ? "done" : undefined}>
            <span className="dot" aria-hidden="true">{s.done && <Icon name="check" size={16} />}</span>
            <span>{s.done ? <>{s.name}<span className="skip"> (done)</span></> : <Link href={s.href}>{s.name}</Link>}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
