import { conversationPage } from "@/lib/conversation";
import { prisma } from "@/lib/db";
import { checkPlace } from "@/lib/groups";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// Earlier messages of a conversation, for someone who belongs to it.
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "signed-out" }, { status: 401 });
  const ask = new URL(request.url).searchParams, id = ask.get("id") ?? "", before = ask.get("before") ?? "";
  if (!id || !before) return Response.json({ error: "not-found" }, { status: 400 });
  await checkPlace(id, user.id);
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, select: { conversation: { select: { id: true, managed: true } } } });
  if (!member) return Response.json({ error: "not-found" }, { status: 404 });
  return Response.json(await conversationPage(member.conversation, user.id, { before, blocked: false }), { headers: { "Cache-Control": "no-store" } });
}
