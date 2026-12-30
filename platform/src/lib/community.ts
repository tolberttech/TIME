// The TIME Community: one chat room for every student and staff member across all of TIME's schools.
// The TIME office posts announcements there; everyone is notified of those.
import { after } from "next/server";
import { chatInclude, pageOf, ROOM_PAGE, toChatItem, type ChatItem, type ChatPage } from "@/lib/chat-items";
import { prisma } from "@/lib/db";
import { isStaff } from "@/lib/message-rules";
import { blockedBy } from "@/lib/people";
import { alertPhones } from "@/lib/push";
import { can, ROLE_LABEL, type Role } from "@/lib/permissions";
import type { CurrentUser } from "@/lib/session";

export const COMMUNITY_HREF = "/community";
const LOCK_KEY = "community.locked";
// Students write at most this many messages a minute in the Community, so one person cannot flood it.
export const COMMUNITY_PER_MINUTE = 6;

export type CommunityPlace = { staff: boolean; moderate: boolean; announce: boolean };

// Everyone with an active account belongs to the Community.
export function communityPlace(user: CurrentUser): CommunityPlace {
  return { staff: isStaff(user.role), moderate: can(user.role, "people.moderate"), announce: can(user.role, "community.announce") };
}

export async function communityLocked(): Promise<boolean> {
  return (await prisma.setting.findUnique({ where: { key: LOCK_KEY } }))?.value === "1";
}

export async function setCommunityLocked(locked: boolean) {
  await prisma.setting.upsert({ where: { key: LOCK_KEY }, create: { key: LOCK_KEY, value: locked ? "1" : "0" }, update: { value: locked ? "1" : "0" } });
}

const badge = (a: { role: string }) => (a.role === "STUDENT" ? "" : ROLE_LABEL[a.role as Role] ?? "");

const shown = (rows: Parameters<typeof toChatItem>[0][], blocked: Set<string>) => rows.filter((m) => !m.authorId || !blocked.has(m.authorId)).map((m) => toChatItem(m, badge));

// Every message added or changed after a moment, oldest first.
export async function communityItems(viewerId: string, since: Date): Promise<ChatItem[]> {
  const [rows, blocked] = await Promise.all([
    prisma.communityMessage.findMany({ where: { updatedAt: { gt: since } }, orderBy: { createdAt: "asc" }, take: 200, include: chatInclude }),
    blockedBy(viewerId),
  ]);
  return shown(rows, blocked);
}

// The latest messages, or those before one of them, oldest first.
export async function communityPage(viewerId: string, before?: string): Promise<ChatPage> {
  const [found, pin, blocked] = await Promise.all([
    prisma.communityMessage.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: ROOM_PAGE + 1, ...(before ? { cursor: { id: before }, skip: 1 } : {}), include: chatInclude }),
    before ? null : prisma.communityMessage.findFirst({ where: { hiddenAt: null, pinnedAt: { not: null } }, orderBy: { pinnedAt: "desc" }, include: chatInclude }),
    blockedBy(viewerId),
  ]);
  const { rows, older } = pageOf(found, ROOM_PAGE);
  return { messages: shown(rows, blocked), older, pinned: pin ? shown([pin], blocked)[0] ?? null : null };
}

// The latest announcements, newest first, for the side of the Community page and the home page.
export async function latestAnnouncements(take = 3) {
  return prisma.communityMessage.findMany({
    where: { announcement: true, hiddenAt: null },
    orderBy: { createdAt: "desc" },
    take,
    include: { author: { select: { name: true, role: true } } },
  });
}

export async function markCommunityRead(userId: string) {
  const now = new Date();
  await prisma.$transaction([
    prisma.communityRead.upsert({ where: { userId }, create: { userId, lastReadAt: now }, update: { lastReadAt: now } }),
    prisma.notification.updateMany({ where: { userId, href: COMMUNITY_HREF, readAt: null }, data: { readAt: now } }),
  ]);
}

// Messages from others since the person last looked. A new account counts only what came after it joined.
export async function communityUnread(userId: string): Promise<number> {
  const [read, me, blocked] = await Promise.all([
    prisma.communityRead.findUnique({ where: { userId } }),
    prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
    blockedBy(userId),
  ]);
  const from = read?.lastReadAt ?? me?.createdAt ?? new Date();
  return prisma.communityMessage.count({
    where: { hiddenAt: null, createdAt: { gt: from }, OR: [{ authorId: null }, { authorId: { notIn: [userId, ...blocked] } }] },
  });
}

// An announcement reaches everyone with an active account as a notification of its own.
export async function notifyAnnouncement(authorId: string, authorName: string, body: string) {
  const people = await prisma.user.findMany({ where: { status: "ACTIVE", id: { not: authorId } }, select: { id: true } });
  for (let i = 0; i < people.length; i += 1000) {
    const made = await prisma.notification.createManyAndReturn({
      select: { id: true, userId: true },
      data: people.slice(i, i + 1000).map((p) => ({ userId: p.id, href: COMMUNITY_HREF, title: `Announcement from ${authorName}`.slice(0, 140), body: body.slice(0, 500) })),
    });
    after(() => alertPhones(made.map((n) => ({ userId: n.userId, type: "notice", id: n.id }))));
  }
  return people.length;
}
