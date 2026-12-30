// The class chat: one room per class, for its enrolled students and its lecturers and facilitators.
import { after } from "next/server";
import { alertPhones } from "@/lib/push";
import { classAccess } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { classLabel } from "@/lib/academics";
import { chatInclude, pageOf, ROOM_PAGE, toChatItem, type ChatItem, type ChatPage } from "@/lib/chat-items";
import { blockedBy } from "@/lib/people";
import { accessProblem, feeStatuses, feeStatusOf } from "@/lib/fees-data";
import { classCan, type ClassAccess } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export type ChatPlace = { staff: ClassAccess | null; moderate: boolean };

// Staff of the class (and administrators), and students who are enrolled and whose fees allow access.
export async function chatPlace(user: CurrentUser, classId: string): Promise<ChatPlace | null> {
  const access = await classAccess(user, classId);
  if (access) return { staff: access, moderate: classCan(access, "discussion.moderate") };
  const enrolment = await prisma.enrolment.findUnique({ where: { userId_classId: { userId: user.id, classId } } });
  if (!enrolment || enrolment.status !== "ACTIVE") return null;
  return accessProblem(await feeStatusOf(enrolment.id)) ? null : { staff: null, moderate: false };
}

export type { ChatItem } from "@/lib/chat-items";

async function badges(classId: string): Promise<Map<string, string>> {
  const staff = await prisma.classStaff.findMany({ where: { classId }, select: { userId: true, role: true } });
  return new Map(staff.map((s) => [s.userId, s.role === "LECTURER" ? "Lecturer" : "Facilitator"]));
}

type Rows = Parameters<typeof toChatItem>[0][];
// Messages from someone the viewer blocked are left out of what they see.
async function shownIn(classId: string, viewerId: string): Promise<(rows: Rows) => ChatItem[]> {
  const [staff, blocked] = await Promise.all([badges(classId), blockedBy(viewerId)]);
  return (rows) => rows
    .filter((m) => !m.authorId || !blocked.has(m.authorId))
    .map((m) => toChatItem(m, (a) => staff.get(a.id) ?? (a.role === "ADMIN" ? "Administrator" : "")));
}

// Every message added or changed after a moment, oldest first.
export async function chatItems(classId: string, viewerId: string, since: Date): Promise<ChatItem[]> {
  const [rows, shown] = await Promise.all([
    prisma.classChatMessage.findMany({ where: { classId, updatedAt: { gt: since } }, orderBy: { createdAt: "asc" }, take: 200, include: chatInclude }),
    shownIn(classId, viewerId),
  ]);
  return shown(rows);
}

// The latest messages, or those before one of them, oldest first.
export async function chatPage(classId: string, viewerId: string, before?: string): Promise<ChatPage> {
  const [found, pin, shown] = await Promise.all([
    prisma.classChatMessage.findMany({ where: { classId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROOM_PAGE + 1, ...(before ? { cursor: { id: before }, skip: 1 } : {}), include: chatInclude }),
    before ? null : prisma.classChatMessage.findFirst({ where: { classId, hiddenAt: null, pinnedAt: { not: null } }, orderBy: { pinnedAt: "desc" }, include: chatInclude }),
    shownIn(classId, viewerId),
  ]);
  const { rows, older } = pageOf(found, ROOM_PAGE);
  return { messages: shown(rows), older, pinned: pin ? shown([pin])[0] ?? null : null };
}

export const roomHref = (classId: string) => `/classroom/${classId}`;

export async function markChatRead(classId: string, userId: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.classChatRead.upsert({ where: { classId_userId: { classId, userId } }, create: { classId, userId, lastReadAt: now }, update: { lastReadAt: now } }),
    // Having seen the room, its "new messages" notification is read too.
    prisma.notification.updateMany({ where: { userId, href: roomHref(classId), readAt: null }, data: { readAt: now } }),
  ]);
}

// Everyone who belongs in a class's room: its lecturers and facilitators (in that role), and its
// enrolled students whose fees allow access.
export async function roomMembers(classId: string): Promise<string[]> {
  const [staff, enrolments] = await Promise.all([
    prisma.classStaff.findMany({ where: { classId, user: { status: "ACTIVE" } }, select: { userId: true, role: true, user: { select: { role: true } } } }),
    prisma.enrolment.findMany({ where: { classId, status: "ACTIVE", user: { status: "ACTIVE" } }, select: { id: true, userId: true } }),
  ]);
  const fees = await feeStatuses(enrolments.map((e) => e.id));
  return [...new Set([
    ...staff.filter((s) => s.user.role === s.role).map((s) => s.userId),
    ...enrolments.filter((e) => fees.get(e.id)?.hasAccess).map((e) => e.userId),
  ])];
}

// Tells everyone in the room that something was said. One unread notice per room at a time, so a
// busy chat does not fill anyone's notifications; it is marked read when they open the room.
export async function announceChat(classId: string, authorId: string, authorName: string, body: string) {
  const cls = await prisma.courseClass.findUnique({ where: { id: classId }, select: { course: { select: { title: true } } } });
  if (!cls) return;
  const href = roomHref(classId);
  const members = (await roomMembers(classId)).filter((id) => id !== authorId);
  if (!members.length) return;
  const waiting = new Set((await prisma.notification.findMany({ where: { userId: { in: members }, href, readAt: null }, select: { userId: true } })).map((n) => n.userId));
  const fresh = members.filter((id) => !waiting.has(id));
  if (fresh.length) {
    await prisma.notification.createMany({
      data: fresh.map((userId) => ({ userId, href, title: `New messages in the ${cls.course.title} class chat`.slice(0, 140), body: `${authorName}: ${body}`.slice(0, 500) })),
    });
    after(() => alertPhones(fresh.map((userId) => ({ userId, type: "room", id: classId }))));
  }
}

// The rooms this person belongs to (as a student with access, or as the class's lecturer or facilitator).
export async function myRoomIds(user: CurrentUser): Promise<string[]> {
  const teaches = user.role === "LECTURER" || user.role === "FACILITATOR"
    ? (await prisma.classStaff.findMany({ where: { userId: user.id, role: user.role }, select: { classId: true } })).map((r) => r.classId)
    : [];
  const enrolments = await prisma.enrolment.findMany({ where: { userId: user.id, status: "ACTIVE" }, select: { id: true, classId: true } });
  const fees = await feeStatuses(enrolments.map((e) => e.id));
  return [...new Set([...teaches, ...enrolments.filter((e) => fees.get(e.id)?.hasAccess).map((e) => e.classId)])];
}

export type Room = { classId: string; title: string; label: string; unread: number; last: { author: string; body: string; at: Date; mine: boolean } | null };

// The person's class chats, for the Messages page: newest activity first.
export async function myRooms(user: CurrentUser): Promise<Room[]> {
  const ids = await myRoomIds(user);
  if (!ids.length) return [];
  const [classes, unread, lasts] = await Promise.all([
    prisma.courseClass.findMany({ where: { id: { in: ids } }, include: { course: true, intake: true } }),
    chatUnread(user.id, ids),
    Promise.all(ids.map((classId) => prisma.classChatMessage.findFirst({ where: { classId, hiddenAt: null }, orderBy: { createdAt: "desc" }, include: { author: { select: { name: true } } } }))),
  ]);
  const last = new Map(lasts.filter((m) => m).map((m) => [m!.classId, m!]));
  return classes
    .map((c) => {
      const m = last.get(c.id);
      return { classId: c.id, title: c.course.title, label: classLabel(c), unread: unread.get(c.id) ?? 0, last: m ? { author: m.author?.name ?? "A removed account", body: m.body, at: m.createdAt, mine: m.authorId === user.id } : null };
    })
    .sort((a, b) => (b.last?.at.getTime() ?? 0) - (a.last?.at.getTime() ?? 0));
}

// Messages from others this person has not seen yet, per class.
export async function chatUnread(userId: string, classIds: string[]): Promise<Map<string, number>> {
  if (!classIds.length) return new Map();
  const [readRows, blocked] = await Promise.all([prisma.classChatRead.findMany({ where: { userId, classId: { in: classIds } } }), blockedBy(userId)]);
  const reads = new Map(readRows.map((r) => [r.classId, r.lastReadAt]));
  const others = { OR: [{ authorId: null }, { authorId: { notIn: [userId, ...blocked] } }] };
  const counts = await Promise.all(classIds.map((classId) => prisma.classChatMessage.count({
    where: { classId, hiddenAt: null, ...others, ...(reads.has(classId) ? { createdAt: { gt: reads.get(classId)! } } : {}) },
  })));
  return new Map(classIds.map((id, i) => [id, counts[i]]));
}

// New class chat messages across all the person's rooms, for the count on Messages in the menu.
export async function unreadChatTotal(user: CurrentUser): Promise<number> {
  const ids = await myRoomIds(user);
  return [...(await chatUnread(user.id, ids)).values()].reduce((a, b) => a + b, 0);
}
