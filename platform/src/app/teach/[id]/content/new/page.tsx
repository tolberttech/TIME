import Link from "next/link";
import { redirect } from "next/navigation";
import { LessonForm } from "@/components/lesson-form";
import { Notices } from "@/components/notice";
import { requireClassStaff } from "@/lib/class-access";
import { prisma } from "@/lib/db";

export const metadata = { title: "Write a lesson" };

export default async function NewLesson({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const { user, cls } = await requireClassStaff(id, "content.edit");
  const modules = await prisma.module.findMany({ where: { courseId: cls.courseId }, orderBy: { sort: "asc" } });
  // Once a new lesson is saved, what was being written for it is no longer put back.
  const last = await prisma.auditLog.findFirst({ where: { actorId: user.id, action: "content.lesson_created" }, orderBy: { createdAt: "desc" }, select: { id: true } });
  if (!modules.length) redirect(`/teach/${id}/content`);
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack"><p className="small"><Link href={`/teach/${id}/content`}>Lessons</Link></p><h1>Write a lesson</h1><Notices params={await searchParams} /></div>
      <LessonForm classId={id} userId={user.id} base={last?.id ?? ""} modules={modules} />
    </div>
  );
}
