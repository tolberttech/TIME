"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { back, firstProblem } from "@/lib/action-helpers";
import { classLabel } from "@/lib/academics";
import { audit } from "@/lib/audit";
import { classAccess } from "@/lib/class-access";
import { attachFiles } from "@/lib/lesson-files";
import { fileIds, FILES_PER_LESSON } from "@/lib/lesson-media";
import { prisma } from "@/lib/db";
import { livekitKeys } from "@/lib/livekit";
import { youtubeId } from "@/lib/video";
import { MOST_WEEKS, sameWeekly, weekly } from "@/lib/weekly";
import { formatDateTime } from "@/lib/format";
import { classMemberIds, notify } from "@/lib/notify";
import { classCan, type ClassTask } from "@/lib/permissions";
import { refreshClassTimes } from "@/lib/push";
import { requireUser } from "@/lib/session";

// Every action checks again that the person works with this class and may do this task.
async function requireStaff(classId: string, task: ClassTask) {
  const user = await requireUser();
  const access = await classAccess(user, classId);
  const cls = access ? await prisma.courseClass.findUnique({ where: { id: classId }, include: { course: true, intake: true } }) : null;
  if (!access || !cls || !classCan(access, task)) back("/dashboard", "error", "You do not work with that class, or your role does not allow that.");
  return { user, cls };
}

const value = (form: FormData, key: string) => { const v = form.get(key); return typeof v === "string" && v.trim() !== "" ? v : undefined; };
const text = (max: number, message: string) => z.string().trim().min(1, message).max(max, `Keep this under ${max} characters.`);
const link = z.string().trim().max(500, "That link is too long.").refine((v) => { try { return new URL(v).protocol === "https:"; } catch { return false; } }, "Enter a full link that starts with https://");

// ---- Lessons ----

// Tells the students attending each class of the course about lessons they can now open. A lesson is
// news only the first time it is published.
async function announceLessons(courseId: string, courseTitle: string, lessons: { id: string; title: string }[]): Promise<number> {
  if (!lessons.length) return 0;
  const told = new Set<string>();
  for (const { id } of await prisma.courseClass.findMany({ where: { courseId, status: { not: "ENDED" } }, select: { id: true } })) {
    const members = (await classMemberIds(id)).filter((m) => !told.has(m));
    members.forEach((m) => told.add(m));
    await notify(members, lessons.length === 1
      ? { title: `New lesson: ${lessons[0].title}`, body: `${courseTitle}. Open it to start learning.`, href: `/learn/${id}/${lessons[0].id}` }
      : { title: `${lessons.length} new lessons in ${courseTitle}`, body: lessons.map((l) => l.title).join(", "), href: `/learn/${id}` });
  }
  return told.size;
}
const toldText = (n: number) => (n ? ` ${n} ${n === 1 ? "student was" : "students were"} told.` : "");

export async function createModuleAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const title = text(120, "Give the module a title.").safeParse(value(form, "title"));
  if (!title.success) back(returnTo, "error", firstProblem(title.error));
  const sort = await prisma.module.count({ where: { courseId: cls.courseId } });
  const mod = await prisma.module.create({ data: { courseId: cls.courseId, title: title.data, sort } });
  await audit({ actor: user, action: "content.module_created", summary: `${user.name} added the module "${mod.title}" to ${cls.course.title}`, entityType: "module", entityId: mod.id });
  back(returnTo, "ok", "Module added. Now add its lessons.");
}

const lessonSchema = z.object({
  moduleId: text(60, "Choose a module."),
  title: text(140, "Give the lesson a title."),
  kind: z.enum(["ONLINE", "PRACTICAL"], "Choose online or practical."),
  body: z.string().trim().min(20, "Write the lesson (at least 20 characters).").max(20000, "Keep the lesson under 20,000 characters. Split longer lessons in two."),
  minutes: z.coerce.number().int("Minutes must be a whole number.").min(1, "Minutes must be at least 1.").max(600, "That is too long for one lesson.").optional(),
  resourceUrl: link.optional(),
  videoUrl: z.string().trim().max(300, "That link is too long.").refine((v) => youtubeId(v) !== null, "Paste a YouTube link, like https://www.youtube.com/watch?v=… or https://youtu.be/…").optional(),
});

export async function saveLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const lessonId = value(form, "lessonId");
  const returnTo = lessonId ? `/teach/${classId}/content/${lessonId}` : `/teach/${classId}/content/new`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const parsed = lessonSchema.safeParse({
    moduleId: value(form, "moduleId"), title: value(form, "title"), kind: value(form, "kind"), body: form.get("body"),
    minutes: value(form, "minutes"), resourceUrl: value(form, "resourceUrl"), videoUrl: value(form, "videoUrl"),
  });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const d = parsed.data;
  // The module must belong to this class's course.
  const mod = await prisma.module.findFirst({ where: { id: d.moduleId, courseId: cls.courseId } });
  if (!mod) back(returnTo, "error", "That module is not part of this course.");

  const files = fileIds(value(form, "files")).slice(0, FILES_PER_LESSON);
  const data = { moduleId: mod.id, title: d.title, kind: d.kind, body: d.body, minutes: d.minutes ?? null, resourceUrl: d.resourceUrl ?? null, videoUrl: d.videoUrl ?? null };
  const publish = form.get("publish") === "yes";
  const now = new Date();
  let id = lessonId ?? "", live = publish, news = publish;
  if (lessonId) {
    const before = await prisma.lesson.findFirst({ where: { id: lessonId, module: { courseId: cls.courseId } } });
    if (!before) back(`/teach/${classId}/content`, "error", "That lesson no longer exists.");
    // A published lesson stays published when it is changed.
    live = publish || before.status === "PUBLISHED";
    news = publish && !before.publishedAt;
    await prisma.lesson.update({ where: { id: lessonId }, data: { ...data, checkedAt: null, ...(live ? { status: "PUBLISHED", publishedAt: before.publishedAt ?? now } : {}) } });
    // The form lists every file the lesson should have: those taken off it are deleted.
    if (form.has("files")) {
      await prisma.lessonFile.deleteMany({ where: { lessonId, id: { notIn: files } } });
      await attachFiles(lessonId, user.id, files);
    }
    await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} edited the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lessonId });
    if (live && before.status !== "PUBLISHED") await audit({ actor: user, action: "content.published", summary: `${user.name} published the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lessonId });
  } else {
    const sort = await prisma.lesson.count({ where: { moduleId: mod.id } });
    const lesson = await prisma.lesson.create({ data: { ...data, sort, ...(publish ? { status: "PUBLISHED", publishedAt: now } : {}) } });
    id = lesson.id;
    await attachFiles(lesson.id, user.id, files);
    await audit({ actor: user, action: "content.lesson_created", summary: `${user.name} wrote the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
    if (publish) await audit({ actor: user, action: "content.published", summary: `${user.name} published the lesson "${d.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  }
  const told = news ? await announceLessons(cls.courseId, cls.course.title, [{ id, title: d.title }]) : 0;
  revalidatePath("/admin");
  back(`/teach/${classId}/content`, "ok", publish ? `Lesson published. Students can open it now.${toldText(told)}` : live ? "Changes saved. Students see them now." : "Lesson saved as a draft. Publish it when it is ready.");
}

// Adds photos, documents, videos or recordings to a lesson.
export async function addLessonFilesAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const lesson = await prisma.lesson.findFirst({ where: { id: String(form.get("lessonId") ?? ""), module: { courseId: cls.courseId } }, include: { _count: { select: { files: true } } } });
  if (!lesson) back(returnTo, "error", "That lesson no longer exists.");
  const files = fileIds(value(form, "files"));
  if (!files.length) back(returnTo, "error", "Add at least one file first.");
  if (lesson._count.files + files.length > FILES_PER_LESSON) back(returnTo, "error", `A lesson can have up to ${FILES_PER_LESSON} files. This one already has ${lesson._count.files}.`);
  const added = await attachFiles(lesson.id, user.id, files);
  if (!added) back(returnTo, "error", "Those files are no longer here. Please add them again.");
  await prisma.lesson.update({ where: { id: lesson.id }, data: { checkedAt: null } });
  await audit({ actor: user, action: "content.lesson_updated", summary: `${user.name} added ${added} ${added === 1 ? "file" : "files"} to the lesson "${lesson.title}" in ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(`${returnTo}/${lesson.id}`, "ok", `${added} ${added === 1 ? "file was" : "files were"} added to ${lesson.title}.`);
}

export async function deleteLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const lesson = await prisma.lesson.findFirst({ where: { id: String(form.get("lessonId") ?? ""), status: "DRAFT", module: { courseId: cls.courseId } } });
  if (!lesson) back(returnTo, "error", "Only a draft lesson can be deleted.");
  await prisma.lesson.delete({ where: { id: lesson.id } });
  await audit({ actor: user, action: "content.lesson_deleted", summary: `${user.name} deleted the draft lesson "${lesson.title}" from ${cls.course.title}`, entityType: "lesson", entityId: lesson.id });
  back(returnTo, "ok", "Draft deleted.");
}

export async function unpublishLessonAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const lessonId = String(form.get("lessonId") ?? "");
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, status: "PUBLISHED", module: { courseId: cls.courseId } } });
  if (!lesson) back(returnTo, "error", "That lesson is not published.");
  await prisma.lesson.update({ where: { id: lessonId }, data: { status: "DRAFT" } });
  await audit({ actor: user, action: "content.lesson_unpublished", summary: `${user.name} took the lesson "${lesson.title}" in ${cls.course.title} back to draft`, entityType: "lesson", entityId: lessonId });
  back(returnTo, "ok", "The lesson is a draft again. Students cannot see it until you publish it again.");
}

// Moves a module, or a lesson inside its module, one place up or down.
export async function moveContentAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const id = String(form.get("id") ?? ""), step = form.get("to") === "up" ? -1 : 1;
  const modules = await prisma.module.findMany({ where: { courseId: cls.courseId }, orderBy: [{ sort: "asc" }, { id: "asc" }], select: { id: true, title: true, lessons: { orderBy: [{ sort: "asc" }, { id: "asc" }], select: { id: true, title: true } } } });
  const isModule = modules.some((m) => m.id === id);
  const list: { id: string; title: string }[] = isModule ? modules : modules.find((m) => m.lessons.some((l) => l.id === id))?.lessons ?? [];
  const from = list.findIndex((x) => x.id === id), to = from + step;
  if (from < 0) back(returnTo, "error", "That lesson or module no longer exists.");
  if (to < 0 || to >= list.length) back(returnTo, "ok", "It is already at the end.");
  const order = [...list];
  [order[from], order[to]] = [order[to], order[from]];
  // Every place is written again, so equal numbers from earlier can never leave two in one place.
  await prisma.$transaction(order.map((x, sort) => isModule ? prisma.module.update({ where: { id: x.id }, data: { sort } }) : prisma.lesson.update({ where: { id: x.id }, data: { sort } })));
  await audit({ actor: user, action: "content.moved", summary: `${user.name} moved "${list[from].title}" ${step < 0 ? "up" : "down"} in ${cls.course.title}`, entityType: isModule ? "module" : "lesson", entityId: id });
  back(returnTo, "ok", `"${list[from].title}" was moved ${step < 0 ? "up" : "down"}.`);
}

// Changes a module's title. One without lessons can be removed.
export async function changeModuleAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const mod = await prisma.module.findFirst({ where: { id: String(form.get("id") ?? ""), courseId: cls.courseId } });
  if (!mod) back(returnTo, "error", "That module no longer exists.");
  if (form.get("remove") === "yes") {
    // The condition is part of the deletion, so a lesson written in the same moment is not lost.
    const gone = await prisma.module.deleteMany({ where: { id: mod.id, lessons: { none: {} } } });
    if (!gone.count) back(returnTo, "error", "Only a module without lessons can be removed.");
    await audit({ actor: user, action: "content.module_removed", summary: `${user.name} removed the empty module "${mod.title}" from ${cls.course.title}`, entityType: "module", entityId: mod.id });
    back(returnTo, "ok", "Module removed.");
  }
  const title = text(120, "Give the module a title.").safeParse(value(form, "title"));
  if (!title.success) back(returnTo, "error", firstProblem(title.error));
  await prisma.module.update({ where: { id: mod.id }, data: { title: title.data } });
  await audit({ actor: user, action: "content.module_renamed", summary: `${user.name} renamed the module "${mod.title}" to "${title.data}" in ${cls.course.title}`, entityType: "module", entityId: mod.id });
  back(returnTo, "ok", "Module title saved.");
}

// Publishes every draft of the course at once. Nobody has to approve them first; academic leadership
// and administrators look at new lessons afterwards (see review-actions.ts).
export async function publishDraftsAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/content`;
  const { user, cls } = await requireStaff(classId, "content.edit");
  const drafts = await prisma.lesson.findMany({ where: { status: { not: "PUBLISHED" }, module: { courseId: cls.courseId } }, orderBy: [{ module: { sort: "asc" } }, { sort: "asc" }], select: { id: true, title: true, publishedAt: true } });
  if (!drafts.length) back(returnTo, "error", "There are no draft lessons to publish.");
  const now = new Date();
  await prisma.$transaction([
    prisma.lesson.updateMany({ where: { id: { in: drafts.map((l) => l.id) }, publishedAt: null }, data: { publishedAt: now } }),
    prisma.lesson.updateMany({ where: { id: { in: drafts.map((l) => l.id) } }, data: { status: "PUBLISHED", checkedAt: null } }),
  ]);
  const what = `${drafts.length} ${drafts.length === 1 ? "lesson" : "lessons"}`;
  await audit({ actor: user, action: "content.published", summary: `${user.name} published ${what} in ${cls.course.title}`, entityType: "course", entityId: cls.courseId });
  const told = await announceLessons(cls.courseId, cls.course.title, drafts.filter((l) => !l.publishedAt));
  revalidatePath("/admin");
  back(returnTo, "ok", `${what} published. Students can open ${drafts.length === 1 ? "it" : "them"} now.${toldText(told)}`);
}

// ---- Sessions and attendance ----

const sessionSchema = z.object({
  title: text(120, "Give the session a title."),
  kind: z.enum(["ONLINE", "PRACTICAL"], "Choose online or practical."),
  // Times are entered and shown in Liberia time, which is the same as UTC.
  startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Choose the date and time.").transform((v) => new Date(`${v}:00Z`)),
  meetingUrl: link.optional(),
  weeks: z.coerce.number().int("Choose a whole number of weeks.").min(1, "Choose at least one week.").max(MOST_WEEKS, `Choose up to ${MOST_WEEKS} weeks.`).default(1),
});

export async function createSessionAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/sessions`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const parsed = sessionSchema.safeParse({ title: value(form, "title"), kind: value(form, "kind"), startsAt: value(form, "startsAt"), meetingUrl: value(form, "meetingUrl"), weeks: value(form, "weeks") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const d = parsed.data;
  if (d.kind === "ONLINE" && !d.meetingUrl && !livekitKeys()) back(returnTo, "error", "An online session needs its meeting link.");
  const [first] = await prisma.$transaction(weekly(d.title, d.startsAt, d.weeks).map((s) => prisma.classSession.create({ data: { classId, ...s, kind: d.kind, meetingUrl: d.meetingUrl ?? null, createdById: user.id } })));
  const often = d.weeks > 1 ? `, every week for ${d.weeks} weeks` : "";
  await audit({ actor: user, action: "session.created", summary: `${user.name} scheduled "${d.title}" for ${classLabel(cls)}${often}`, entityType: "session", entityId: first.id });
  await notify(await classMemberIds(classId), {
    title: `${d.kind === "ONLINE" ? "Live class" : "Practical session"}: ${d.title}`,
    body: `${cls.course.title}, ${formatDateTime(d.startsAt)} (Liberia time)${often}.${d.meetingUrl ? " The link to join is on your class page." : d.kind === "ONLINE" ? " It is held in your classroom on TIME Learning." : ""}`,
    href: `/learn/${classId}`,
  });
  await refreshClassTimes(classId);
  back(returnTo, "ok", d.weeks > 1 ? `${d.weeks} weekly sessions added. Your students have been told.` : "Session added. Your students have been told.");
}

// Another time, title or link for a session that has not started. The later sessions of the same weekly class can
// move with it, so that a new time for the rest of the term is one change and one message.
export async function changeSessionAction(form: FormData) {
  const classId = String(form.get("classId") ?? ""), id = String(form.get("sessionId") ?? "");
  const list = `/teach/${classId}/sessions`, returnTo = `${list}/${id}/change`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const open = { startsAt: { gt: new Date() }, attendance: { none: {} } };
  const session = await prisma.classSession.findFirst({ where: { id, classId, ...open } });
  if (!session) back(list, "error", "Only a session that has not started, with no attendance taken, can be changed.");
  const parsed = sessionSchema.safeParse({ title: value(form, "title"), kind: session.kind, startsAt: value(form, "startsAt"), meetingUrl: value(form, "meetingUrl") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const { title, startsAt } = parsed.data, meetingUrl = parsed.data.meetingUrl ?? null;
  if (startsAt <= new Date()) back(returnTo, "error", "Choose a time that has not passed.");
  if (session.kind === "ONLINE" && !meetingUrl && !livekitKeys()) back(returnTo, "error", "An online session needs its meeting link.");
  const shift = startsAt.getTime() - session.startsAt.getTime();
  const later = form.get("later") === "yes" ? sameWeekly(session, await prisma.classSession.findMany({ where: { classId, kind: session.kind, ...open } })) : [];
  const newLink = meetingUrl !== session.meetingUrl, others = later.filter((s) => shift !== 0 || s.meetingUrl !== meetingUrl);
  if (!shift && !newLink && title === session.title && !others.length) back(list, "ok", "Nothing changed.");
  // The old time is part of each change, so two people changing it at once cannot move it twice.
  const [moved, ...rest] = await prisma.$transaction([
    prisma.classSession.updateMany({ where: { id, ...open, startsAt: { equals: session.startsAt, gt: new Date() } }, data: { title, startsAt, meetingUrl } }),
    ...others.map((s) => prisma.classSession.updateMany({ where: { id: s.id, attendance: { none: {} }, startsAt: s.startsAt }, data: { startsAt: new Date(s.startsAt.getTime() + shift), meetingUrl } })),
  ]);
  if (!moved.count) back(list, "error", "Someone else changed that session just now. Look at it again.");
  const n = rest.reduce((sum, r) => sum + r.count, 0), also = n ? ` and ${n} later ${n === 1 ? "session" : "sessions"}` : "";
  await audit({ actor: user, action: "session.changed", summary: `${user.name} changed "${session.title}"${also} for ${classLabel(cls)}${shift ? `: ${formatDateTime(session.startsAt)} to ${formatDateTime(startsAt)}` : ""}`, entityType: "session", entityId: id });
  // Another title alone is not worth a message.
  const told = shift !== 0 || newLink || n > 0;
  if (told) await notify(await classMemberIds(classId), {
    title: `${shift ? "New time" : "New link"}: ${title}`,
    body: `${cls.course.title}. ${shift ? `Now ${formatDateTime(startsAt)} (Liberia time), not ${formatDateTime(session.startsAt)}.` : `${formatDateTime(startsAt)} (Liberia time). ${meetingUrl ? "The new link to join is on your class page." : "It is held in your classroom on TIME Learning."}`}${n ? ` The ${n === 1 ? "session" : `${n} weekly sessions`} after it ${n === 1 ? "changes" : "change"} the same way.` : ""}`,
    href: `/learn/${classId}`,
  });
  await refreshClassTimes(classId);
  back(list, "ok", `"${title}"${also} changed.${told ? " Your students have been told." : ""}`);
}

// A session that will not happen. Once attendance is taken it stays.
export async function cancelSessionAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}/sessions`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const session = await prisma.classSession.findFirst({ where: { id: String(form.get("sessionId") ?? ""), classId } });
  if (!session) back(returnTo, "error", "That session no longer exists.");
  // The conditions are part of the deletion, so attendance taken in the same moment is not lost.
  const gone = await prisma.classSession.deleteMany({ where: { id: session.id, startsAt: { gt: new Date() }, attendance: { none: {} } } });
  if (!gone.count) back(returnTo, "error", "Only a session that has not started, with no attendance taken, can be cancelled.");
  await audit({ actor: user, action: "session.cancelled", summary: `${user.name} cancelled "${session.title}" for ${classLabel(cls)}`, entityType: "session", entityId: session.id });
  await notify(await classMemberIds(classId), { title: `Cancelled: ${session.title}`, body: `${cls.course.title}. The session on ${formatDateTime(session.startsAt)} will not take place.`, href: `/learn/${classId}` });
  await refreshClassTimes(classId);
  back(returnTo, "ok", "Session cancelled. Your students have been told.");
}

// After a live class, the lecturer adds the link to its recording for students who missed it.
export async function saveRecordingAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const sessionId = String(form.get("sessionId") ?? "");
  const returnTo = `/teach/${classId}/sessions`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const session = await prisma.classSession.findFirst({ where: { id: sessionId, classId } });
  if (!session) back(returnTo, "error", "That session no longer exists.");
  const raw = value(form, "recordingUrl");
  const parsed = link.optional().safeParse(raw);
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const recordingUrl = parsed.data ?? null;
  if (recordingUrl === session.recordingUrl) back(returnTo, "ok", "Nothing changed.");
  await prisma.classSession.update({ where: { id: sessionId }, data: { recordingUrl } });
  await audit({ actor: user, action: "session.recording", summary: `${user.name} ${recordingUrl ? "added the recording of" : "removed the recording of"} "${session.title}" (${classLabel(cls)})`, entityType: "session", entityId: sessionId });
  if (recordingUrl) await notify(await classMemberIds(classId), { title: `Recording available: ${session.title}`, body: `${cls.course.title}. If you missed the class, watch it from your class page.`, href: `/learn/${classId}` });
  back(returnTo, "ok", recordingUrl ? "Recording added. Your students have been told." : "Recording removed.");
}

export async function saveAttendanceAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const sessionId = String(form.get("sessionId") ?? "");
  const returnTo = `/teach/${classId}/sessions/${sessionId}`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const session = await prisma.classSession.findFirst({ where: { id: sessionId, classId }, include: { attendance: true } });
  if (!session) back(`/teach/${classId}/sessions`, "error", "That session no longer exists.");

  // Only students enrolled in this class can be marked.
  const enrolments = await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, select: { id: true, userId: true } });
  const marks = enrolments.flatMap((e) => {
    const status = z.enum(["PRESENT", "ABSENT", "EXCUSED"]).safeParse(form.get(`status-${e.id}`));
    return status.success ? [{ enrolmentId: e.id, status: status.data }] : [];
  });
  if (!marks.length) back(returnTo, "error", "Mark at least one student.");
  await prisma.$transaction(marks.map((m) => prisma.attendance.upsert({
    where: { sessionId_enrolmentId: { sessionId, enrolmentId: m.enrolmentId } },
    create: { sessionId, enrolmentId: m.enrolmentId, status: m.status },
    update: { status: m.status },
  })));
  // Someone newly marked absent from a recent class is told, so they catch up, or say so if the mark is wrong.
  const before = new Map(session.attendance.map((a) => [a.enrolmentId, a.status]));
  const missed = new Set(marks.filter((m) => m.status === "ABSENT" && before.get(m.enrolmentId) !== "ABSENT").map((m) => m.enrolmentId));
  if (missed.size && session.startsAt <= new Date() && session.startsAt > new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)) {
    const reach = new Set(await classMemberIds(classId));
    await notify(enrolments.filter((e) => missed.has(e.id) && reach.has(e.userId)).map((e) => e.userId), { title: `You missed: ${session.title}`, body: `${cls.course.title}. Open the class to read the lessons and catch up. If you were there, tell your lecturer.`, href: `/learn/${classId}` });
  }
  const present = marks.filter((m) => m.status === "PRESENT").length;
  await audit({ actor: user, action: "attendance.recorded", summary: `${user.name} recorded attendance for "${session.title}" (${classLabel(cls)}): ${present} of ${marks.length} present`, entityType: "session", entityId: sessionId });
  back(returnTo, "ok", `Attendance saved: ${present} of ${marks.length} present.`);
}

// ---- Practical sign-off ----

export async function signOffPracticalAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const lessonId = String(form.get("lessonId") ?? "");
  const returnTo = `/teach/${classId}/practical/${lessonId}`;
  const { user, cls } = await requireStaff(classId, "sessions.manage");
  const lesson = await prisma.lesson.findFirst({ where: { id: lessonId, kind: "PRACTICAL", status: "PUBLISHED", module: { courseId: cls.courseId } } });
  if (!lesson) back(`/teach/${classId}`, "error", "That practical lesson is not published in this course.");

  const enrolments = await prisma.enrolment.findMany({ where: { classId, status: "ACTIVE" }, include: { progress: { where: { lessonId } } } });
  const add = enrolments.filter((e) => form.get(`done-${e.id}`) === "on" && e.progress.length === 0);
  const remove = enrolments.filter((e) => form.get(`done-${e.id}`) !== "on" && e.progress.length > 0);
  await prisma.$transaction([
    ...add.map((e) => prisma.lessonProgress.create({ data: { enrolmentId: e.id, lessonId, signedOffById: user.id } })),
    ...remove.map((e) => prisma.lessonProgress.delete({ where: { enrolmentId_lessonId: { enrolmentId: e.id, lessonId } } })),
  ]);
  if (add.length || remove.length) {
    await audit({
      actor: user, action: "learning.practical_signed_off",
      summary: `${user.name} updated sign-off for the practical "${lesson.title}" (${classLabel(cls)}): ${add.length} signed off${remove.length ? `, ${remove.length} removed` : ""}`,
      entityType: "lesson", entityId: lessonId, meta: { added: add.map((e) => e.id), removed: remove.map((e) => e.id) },
    });
  }
  back(returnTo, "ok", "Sign-off saved.");
}

// ---- Announcements ----

const announcementSchema = z.object({ title: text(120, "Give the announcement a title."), body: text(2000, "Write the announcement.") });

export async function postAnnouncementAction(form: FormData) {
  const classId = String(form.get("classId") ?? "");
  const returnTo = `/teach/${classId}`;
  const { user, cls } = await requireStaff(classId, "announcements.post");
  const parsed = announcementSchema.safeParse({ title: value(form, "title"), body: value(form, "body") });
  if (!parsed.success) back(returnTo, "error", firstProblem(parsed.error));
  const a = await prisma.announcement.create({ data: { classId, authorId: user.id, ...parsed.data } });
  await audit({ actor: user, action: "announcement.posted", summary: `${user.name} posted "${a.title}" to ${classLabel(cls)}`, entityType: "announcement", entityId: a.id });
  await notify(await classMemberIds(classId), { title: `${cls.course.title}: ${a.title}`, body: a.body, href: `/learn/${classId}` });
  back(returnTo, "ok", "Announcement posted.");
}
