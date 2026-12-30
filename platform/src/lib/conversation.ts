// The messages of one conversation as its chat screen shows them, a page at a time.
import type { ChatMessage } from "@/components/chat";
import { clock, dayLabel } from "@/lib/chat-format";
import { pageOf } from "@/lib/chat-items";
import type { MediaKind } from "@/lib/chat-media";
import { canStillEdit } from "@/lib/chat-text";
import { prisma } from "@/lib/db";
import { blockedBy } from "@/lib/people";
import { photoUrl } from "@/lib/people-rules";

const PAGE = 200;

// The caller has checked that the viewer belongs to the conversation.
export async function conversationPage(c: { id: string; managed: boolean }, viewerId: string, { before, blocked }: { before?: string; blocked: boolean }): Promise<{ messages: ChatMessage[]; older: string | null }> {
  const [found, hiddenFrom] = await Promise.all([
    prisma.conversationMessage.findMany({
      where: { conversationId: c.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: PAGE + 1,
      ...(before ? { cursor: { id: before }, skip: 1 } : {}),
      include: { author: { select: { id: true, name: true, photoAt: true } }, file: { select: { id: true, kind: true, seconds: true, wave: true } } },
    }),
    // In an official group, messages from someone the reader blocked are left out, as in class chats.
    c.managed ? blockedBy(viewerId) : new Set<string>(),
  ]);
  const { rows, older } = pageOf(found, PAGE);
  return {
    older,
    messages: rows.filter((m) => !m.authorId || !hiddenFrom.has(m.authorId)).map((m) => ({
      id: m.id, mine: m.authorId === viewerId, authorId: m.authorId, author: m.author?.name ?? "A removed account",
      photo: m.author ? photoUrl(m.author.id, m.author.photoAt) : null, body: m.hiddenAt ? "This message was removed." : m.body, removed: Boolean(m.hiddenAt), edited: Boolean(m.editedAt) && !m.hiddenAt,
      canEdit: !m.hiddenAt && m.authorId === viewerId && !m.fileId && !blocked && canStillEdit(m.createdAt),
      file: m.file && !m.hiddenAt ? { id: m.file.id, kind: m.file.kind as MediaKind, seconds: m.file.seconds, wave: m.file.wave } : null, day: dayLabel(m.createdAt), time: clock(m.createdAt),
    })),
  };
}
