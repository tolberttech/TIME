import Link from "next/link";
import { LessonMaker } from "@/components/lesson-maker";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";

export const metadata = { title: "Generate lessons" };
// Writing a lesson can take the better part of a minute.
export const maxDuration = 60;

export default async function GenerateLessons({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { cls } = await requireClassStaff(id, "content.edit");
  const modules = await prisma.module.findMany({ where: { courseId: cls.courseId }, orderBy: { sort: "asc" }, select: { title: true } });
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/teach/${id}/content`}>Lessons</Link></p>
        <h1>Generate lessons</h1>
        <p className="muted">Give a topic and Grandpa AI writes the lessons for {cls.course.title}. They are saved as drafts: you read them, change what you like, then publish.</p>
      </div>
      <LessonMaker classId={id} modules={[...new Set(modules.map((m) => m.title))]} />
    </div>
  );
}
