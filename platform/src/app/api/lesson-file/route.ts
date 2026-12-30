import { z } from "zod";
import { WAVE_BARS } from "@/lib/chat-media";
import { isOver } from "@/lib/due";
import { prisma } from "@/lib/db";
import { libraryRoom, mayAddLessonFiles, workRoom } from "@/lib/lesson-files";
import { feeStatusOf } from "@/lib/fees-data";
import { cleanName, endingOf, FILES_PER_DAY, KIND_LABEL, MAX_SIZE, RECORDING_SECONDS, sizeOf, WORK_FILES_PER_DAY, WORK_KINDS, WORK_MAX_SIZE } from "@/lib/lesson-media";
import { fromHere } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const start = z.object({
  kind: z.enum(["photo", "document", "video", "voice"]),
  name: z.string().max(300),
  size: z.number().int().min(100, "That file is empty."),
  // The assessment a student is handing the file in for; empty for a lesson
  work: z.string().max(60).optional(),
  seconds: z.number().min(0).max(RECORDING_SECONDS + 5).default(0),
  wave: z.string().regex(new RegExp(`^[0-9]{0,${WAVE_BARS}}$`)).default(""),
});
const no = (status: number, error: string) => Response.json({ error }, { status });
const DAY = 86_400_000;

// Whether this student may hand in work for this assessment now.
async function mayHandIn(userId: string, assessmentId: string) {
  const a = await prisma.assessment.findFirst({ where: { id: assessmentId, kind: "WRITTEN", status: "OPEN" }, select: { classId: true, dueAt: true, extraTime: { where: { enrolment: { userId } }, select: { until: true } } } });
  const enrolment = a && (await prisma.enrolment.findUnique({ where: { userId_classId: { userId, classId: a.classId } }, select: { id: true, status: true } }));
  return enrolment?.status === "ACTIVE" && !isOver(a!.dueAt, a!.extraTime) && (await feeStatusOf(enrolment.id)).hasAccess;
}

// Announces a file for a lesson, or for work a student hands in. Its parts follow, one request each.
export async function POST(request: Request) {
  if (!fromHere(request)) return no(403, "Not allowed.");
  const user = await getCurrentUser();
  if (!user) return no(401, "Please sign in again.");
  const parsed = start.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return no(400, "That file could not be read.");
  const { kind, size, seconds, wave, work } = parsed.data;
  if (work) {
    if (!WORK_KINDS.some((k) => k === kind)) return no(400, "Hand in photos, documents or a recording. For a video, paste a link.");
    if (!(await mayHandIn(user.id, work))) return no(403, "This work is closed, or it is not for your class.");
  } else if (!mayAddLessonFiles(user.role)) return no(403, "Only lecturers and administrators can add files to lessons.");
  const most = (work ? WORK_MAX_SIZE : MAX_SIZE)[kind];
  const name = cleanName(parsed.data.name);
  if (size > most) return no(413, `That ${KIND_LABEL[kind].toLowerCase()} is ${sizeOf(size)}. The most is ${sizeOf(most)}.${kind === "video" ? " Put longer videos on YouTube and paste the link in the lesson." : ""}`);
  if (kind === "document" && !endingOf(name)) return no(400, "Choose a PDF, Word, PowerPoint or Excel file.");

  // Files that never reached a lesson, and were never handed in, are not kept.
  await prisma.lessonFile.deleteMany({ where: { lessonId: null, submissionId: null, createdAt: { lt: new Date(Date.now() - DAY) } } });
  if ((await prisma.lessonFile.count({ where: { uploaderId: user.id, createdAt: { gte: new Date(Date.now() - DAY) } } })) >= (work ? WORK_FILES_PER_DAY : FILES_PER_DAY)) return no(429, "You have added a lot of files today. Please continue tomorrow.");
  const used = (await prisma.lessonFile.aggregate({ _sum: { size: true } }))._sum.size ?? 0;
  if (used + size > libraryRoom()) return no(507, `The space for files is full. Please tell ${work ? "your lecturer, or paste a link instead" : "an administrator"}.`);
  if (work) {
    const works = (await prisma.lessonFile.aggregate({ where: { lessonId: null }, _sum: { size: true } }))._sum.size ?? 0;
    if (works + size > workRoom()) return no(507, "The space for files is full. Please tell your lecturer, or paste a link instead.");
  }

  const { id } = await prisma.lessonFile.create({ data: { uploaderId: user.id, kind, name, mime: "", size, seconds: kind === "voice" ? Math.round(seconds) : null, wave: (kind === "voice" && wave) || null }, select: { id: true } });
  return Response.json({ id });
}
