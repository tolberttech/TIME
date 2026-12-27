// Official group chats: "TIME Students" and "TIME Lecturers", whose people belong by themselves, and the
// groups administrators make and fill by hand.
import { prisma } from "@/lib/db";

// Puts everyone with the group's role in it, and takes out those who no longer have it. With a person's
// id, only that person. Done when someone opens Messages and before each message, so it is always right.
export async function syncGroups(userId: string | null = null) {
  await prisma.$transaction([
    prisma.$executeRaw`
      INSERT INTO conversation_member ("conversationId", "userId", unread, auto)
      SELECT c.id, u.id, 0, true FROM conversation c JOIN "user" u
        ON u.status = 'ACTIVE' AND u.role::text IN (c."autoRole"::text, 'ADMIN') AND NOT (u.id = ANY (c."leftOut"))
      WHERE c."autoRole" IS NOT NULL AND (${userId}::text IS NULL OR u.id = ${userId})
      ON CONFLICT DO NOTHING`,
    prisma.$executeRaw`
      DELETE FROM conversation_member m USING conversation c, "user" u
      WHERE m."conversationId" = c.id AND m."userId" = u.id AND m.auto AND c."autoRole" IS NOT NULL
        AND NOT (u.status = 'ACTIVE' AND u.role::text IN (c."autoRole"::text, 'ADMIN'))
        AND (${userId}::text IS NULL OR u.id = ${userId})`,
  ]);
}

// Before a person reads or writes in a group that people belong to by role, their place in it is checked again.
export async function checkPlace(conversationId: string, userId: string) {
  if (await prisma.conversation.count({ where: { id: conversationId, autoRole: { not: null } } })) await syncGroups(userId);
}

export async function managedGroup(id: string) {
  return prisma.conversation.findFirst({ where: { id, managed: true } });
}
