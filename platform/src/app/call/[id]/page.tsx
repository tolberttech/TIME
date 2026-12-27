import Link from "next/link";
import { editChatAction, lockChatAction, pinChatAction, removeChatAction, sendChatAction } from "@/app/classroom-actions";
import { BoardTools } from "@/components/board-tools";
import { CallScreen } from "@/components/call-screen";
import { ClassBoard } from "@/components/class-board";
import { ChatRoom } from "@/components/class-chat";
import { chatItems, chatPlace } from "@/lib/class-chat";
import { openCall } from "@/lib/class-call";
import { notesPossible } from "@/lib/class-notes";
import { prisma } from "@/lib/db";
import { livekitKeys } from "@/lib/livekit";
import { requireUser, type CurrentUser } from "@/lib/session";

export const metadata = { title: "Call" };

// A class is held in its classroom: the board in front, everyone at their desks, and the class chat.
async function classroom(user: CurrentUser, callId: string, classId: string) {
  const place = await chatPlace(user, classId);
  const [cls, call, messages] = await Promise.all([
    prisma.courseClass.findUniqueOrThrow({ where: { id: classId }, select: { chatLocked: true, courseId: true } }),
    prisma.classCall.findUniqueOrThrow({ where: { id: callId }, select: { lessonId: true, note: true, notes: true } }),
    chatItems(classId, user.id),
  ]);
  const staff = Boolean(place?.staff), moderate = Boolean(place?.moderate);
  const modules = staff ? await prisma.module.findMany({ where: { courseId: cls.courseId, lessons: { some: { status: "PUBLISHED" } } }, orderBy: { sort: "asc" }, select: { title: true, lessons: { where: { status: "PUBLISHED" }, orderBy: { sort: "asc" }, select: { id: true, title: true } } } }) : [];
  const keyPoints = notesPossible() ? call.notes : null;
  return {
    keyPoints,
    board: <ClassBoard callId={callId} staff={staff} />,
    tools: staff ? <BoardTools callId={callId} lessons={modules.map((m) => ({ module: m.title, lessons: m.lessons }))} lessonId={call.lessonId} note={call.note} keyPoints={keyPoints} /> : null,
    chat: (
      <ChatRoom
        feed={`/api/classroom/${classId}`} me={user.id} staff={staff} moderate={moderate}
        initial={messages} initialLocked={cls.chatLocked} serverNow={new Date().toISOString()}
        text={{ audience: "the class", moderator: "the lecturer", welcome: "The class chat.", welcomeText: "Ask a question here if you cannot use your microphone." }}
        send={sendChatAction.bind(null, classId)} edit={editChatAction.bind(null, classId)} remove={removeChatAction.bind(null, classId)} pin={pinChatAction.bind(null, classId)} lock={lockChatAction.bind(null, classId)}
      />
    ),
  };
}

export default async function Call({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const call = livekitKeys() ? await openCall(user, id) : null;
  if (!call) {
    return (
      <div className="card stack" style={{ maxWidth: 520 }}>
        <h1>This call is over</h1>
        <p>It has ended, or it is not a call you can join.</p>
        <div><Link className="btn" href="/messages">Go to Messages</Link></div>
      </div>
    );
  }
  // The room's private name stays on the server.
  const { room: _room, ...shown } = call;
  void _room;
  return <CallScreen me={user.id} call={shown} classroom={call.classId ? await classroom(user, call.id, call.classId) : undefined} />;
}
