import { z } from "zod";
import { listenGrandpa } from "@/lib/assistant";
import { mediaType } from "@/lib/chat-media";
import { notesPossible } from "@/lib/class-notes";
import { CALL_HOURS } from "@/lib/call-rules";
import { prisma } from "@/lib/db";
import { PIECE_MAX, PIECES_PER_CLASS, PIECES_PER_MINUTE } from "@/lib/notes-rules";
import { fromHere } from "@/lib/same-origin";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const fields = z.object({ piece: z.uuid(), seconds: z.coerce.number().min(1).max(90), ago: z.coerce.number().min(0).max(600) });
const no = (status: number) => new Response(null, { status });

// A piece of what someone says in a live class, from their own microphone. It is turned into text for the
// key points, and the sound itself is not kept. 503 asks the phone to send the piece again.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!fromHere(request)) return no(403);
  const user = await getCurrentUser();
  if (!user) return no(401);
  if (Number(request.headers.get("content-length") ?? 0) > PIECE_MAX) return no(413);
  const input = fields.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!input.success) return no(400);
  const { id } = await params, { piece, seconds, ago } = input.data;
  // Only from someone who was let into this class, while it is on or just after it.
  const call = await prisma.classCall.findFirst({
    where: { id, classId: { not: null }, notes: true, notesDoneAt: null, joins: { some: { userId: user.id } }, startedAt: { gt: new Date(Date.now() - CALL_HOURS * 3_600_000) }, OR: [{ endedAt: null }, { endedAt: { gt: new Date(Date.now() - 60_000) } }] },
    select: { lesson: { select: { title: true } }, class: { select: { course: { select: { title: true } } } } },
  });
  if (!call || !notesPossible()) return no(410);
  const sound = new Uint8Array(await request.arrayBuffer());
  const mime = sound.length <= PIECE_MAX ? mediaType("voice", sound) : null;
  if (!mime) return no(400);
  const before = await prisma.classCallWord.findUnique({ where: { id: piece } });
  if (before && (before.callId !== id || before.userId !== user.id)) return no(403);
  if (before?.text != null) return no(204);
  if (!before) {
    const [recent, all] = await Promise.all([
      prisma.classCallWord.count({ where: { callId: id, userId: user.id, kind: "SAID", createdAt: { gt: new Date(Date.now() - 60_000) } } }),
      prisma.classCallWord.count({ where: { callId: id, kind: "SAID" } }),
    ]);
    if (recent >= PIECES_PER_MINUTE || all >= PIECES_PER_CLASS) return no(429);
    await prisma.classCallWord.create({ data: { id: piece, callId: id, userId: user.id, kind: "SAID", seconds: Math.round(seconds), at: new Date(Date.now() - ago * 1000) } });
  }
  const got = await listenGrandpa(sound, mime, `A class at TIME Inc. in Liberia: ${call.class?.course.title}${call.lesson ? `, ${call.lesson.title}` : ""}.`);
  if ("reason" in got) return no(503);
  // The key points may have been written, and the words deleted, in the meantime.
  await prisma.classCallWord.updateMany({ where: { id: piece }, data: { text: got.text } });
  if (got.cost) await prisma.classCall.update({ where: { id }, data: { notesCost: { increment: got.cost } } });
  return no(204);
}
