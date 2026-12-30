import { chatItems, chatPage, chatPlace, markChatRead } from "@/lib/class-chat";
import { liveCall } from "@/lib/class-call";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// An open class chat asks every few seconds for what changed since it last asked.
export async function GET(request: Request, { params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed-out" }, { status: 401 });
  if (!(await chatPlace(user, classId))) return Response.json({ error: "not-allowed" }, { status: 403 });
  const ask = new URL(request.url).searchParams, before = ask.get("before");
  if (before) return Response.json(await chatPage(classId, user.id, before), { headers: { "Cache-Control": "no-store" } });
  const raw = ask.get("since");
  const since = raw && !Number.isNaN(Date.parse(raw)) ? new Date(raw) : undefined;
  const now = new Date();
  const [messages, cls, call] = await Promise.all([
    since ? chatItems(classId, user.id, since) : chatPage(classId, user.id).then((p) => p.messages),
    prisma.courseClass.findUnique({ where: { id: classId }, select: { chatLocked: true } }),
    liveCall({ classId }),
  ]);
  // Someone with the room open has seen what arrived.
  if (messages.length || !since) await markChatRead(classId, user.id);
  return Response.json({ messages, locked: Boolean(cls?.chatLocked), call, now: now.toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
