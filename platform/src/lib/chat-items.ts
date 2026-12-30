// What a chat room (a class chat or the TIME Community) sends to the browser for each message.
import type { ChatFileRef, MediaKind } from "@/lib/chat-media";
import { photoUrl } from "@/lib/people-rules";

export type ChatItem = {
  id: string;
  authorId: string | null;
  author: string;
  photo: string | null;
  // "Lecturer", "Registrar" and so on; empty for a student.
  badge: string;
  body: string;
  file: ChatFileRef | null;
  hidden: boolean;
  pinned: boolean;
  announcement: boolean;
  edited: boolean;
  replyTo: { id: string; author: string; body: string } | null;
  createdAt: string;
};

export const chatInclude = {
  author: { select: { id: true, name: true, role: true, photoAt: true } },
  file: { select: { id: true, kind: true, seconds: true, wave: true } },
  replyTo: { select: { id: true, body: true, hiddenAt: true, author: { select: { name: true } } } },
} as const;

type Row = {
  id: string;
  authorId: string | null;
  body: string;
  pinnedAt: Date | null;
  hiddenAt: Date | null;
  editedAt: Date | null;
  createdAt: Date;
  file?: { id: string; kind: string; seconds: number | null; wave: string | null } | null;
  announcement?: boolean;
  author: { id: string; name: string; role: string; photoAt: Date | null } | null;
  replyTo: { id: string; body: string; hiddenAt: Date | null; author: { name: string } | null } | null;
};

export function toChatItem(m: Row, badge: (author: NonNullable<Row["author"]>) => string): ChatItem {
  // A removed message keeps its place but not its words.
  return {
    id: m.id,
    authorId: m.authorId,
    author: m.author?.name ?? "A removed account",
    photo: m.author ? photoUrl(m.author.id, m.author.photoAt) : null,
    badge: m.author ? badge(m.author) : "",
    body: m.hiddenAt ? "" : m.body,
    file: m.file && !m.hiddenAt ? { id: m.file.id, kind: m.file.kind as MediaKind, seconds: m.file.seconds, wave: m.file.wave } : null,
    hidden: Boolean(m.hiddenAt),
    pinned: Boolean(m.pinnedAt) && !m.hiddenAt,
    announcement: Boolean(m.announcement),
    edited: Boolean(m.editedAt) && !m.hiddenAt,
    replyTo: m.replyTo && !m.hiddenAt
      ? { id: m.replyTo.id, author: m.replyTo.author?.name ?? "A removed account", body: m.replyTo.hiddenAt ? "This message was removed." : m.replyTo.body.slice(0, 160) }
      : null,
    createdAt: m.createdAt.toISOString(),
  };
}

export type ChatResult = { ok: true } | { error: string };

// What a room shows when it is opened: the latest messages, the one to ask from for earlier ones (null
// when there are none), and the pinned message, however old it is.
export type ChatPage = { messages: ChatItem[]; older: string | null; pinned: ChatItem | null };
export const ROOM_PAGE = 150;

// From rows read newest first, one more than a page: the page, oldest first, and where the earlier ones start.
export function pageOf<R extends { id: string }>(found: R[], size: number): { rows: R[]; older: string | null } {
  const rows = found.slice(0, size).reverse();
  return { rows, older: found.length > size ? rows[0].id : null };
}
