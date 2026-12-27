"use server";

// Official group chats, for administrators: make one, add anybody, remove people, and keep it in order.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { back } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import type { ChatResult } from "@/lib/chat-items";
import { prisma } from "@/lib/db";
import { managedGroup } from "@/lib/groups";
import { groupConversation, resolveRecipients } from "@/lib/messages";
import { notify } from "@/lib/notify";
import { can } from "@/lib/permissions";
import { getCurrentUser, requireCapability } from "@/lib/session";

const NEW = "/messages/groups/new";
const name = z.string().trim().min(3, "Give the group a name of at least 3 letters.").max(80, "Keep the name under 80 letters.");
const strings = (form: FormData, key: string) => form.getAll(key).filter((v): v is string => typeof v === "string" && v !== "");
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);

async function groupOf(form: FormData) {
  const user = await requireCapability("groups.manage");
  const group = await managedGroup(String(form.get("groupId") ?? ""));
  if (!group) back("/messages/groups", "error", "That group is no longer there.");
  return { user, group, page: `/messages/groups/${group.id}`, title: group.title ?? "Group" };
}

export async function createGroupAction(form: FormData) {
  const user = await requireCapability("groups.manage");
  const title = name.safeParse(form.get("title") ?? "");
  if (!title.success) back(NEW, "error", title.error.issues[0].message);
  const chosen = await resolveRecipients(user, strings(form, "to"), strings(form, "group"));
  if (!chosen) back(NEW, "error", "One of the people you chose can no longer be added. Please choose again.");
  if (!chosen.length) back(NEW, "error", "Choose at least one person or a whole group.");
  const id = await groupConversation(title.data, [user.id, ...chosen], true, form.get("locked") === "on");
  await notify(chosen, { title: `You were added to ${title.data}`, body: `${user.name} added you to this group chat.`, href: `/messages/${id}` });
  await audit({ actor: user, action: "messages.group_created", summary: `${user.name} made the group chat "${title.data}" with ${people(chosen.length + 1)}`, entityType: "conversation", entityId: id });
  revalidatePath("/", "layout");
  redirect(`/messages/${id}`);
}

export async function addToGroupAction(form: FormData) {
  const { user, group, page, title } = await groupOf(form);
  const chosen = await resolveRecipients(user, strings(form, "to"), strings(form, "group"));
  if (!chosen) back(page, "error", "One of the people you chose can no longer be added. Please choose again.");
  if (form.get("me") === "on") chosen.push(user.id);
  const already = new Set((await prisma.conversationMember.findMany({ where: { conversationId: group.id, userId: { in: chosen } }, select: { userId: true } })).map((m) => m.userId));
  const fresh = chosen.filter((id) => !already.has(id));
  if (!fresh.length) back(page, "error", chosen.length ? "They are already in this group." : "Choose at least one person or a whole group.");
  await prisma.$transaction([
    prisma.conversationMember.createMany({ data: fresh.map((userId) => ({ conversationId: group.id, userId })), skipDuplicates: true }),
    prisma.conversation.update({ where: { id: group.id }, data: { leftOut: group.leftOut.filter((id) => !fresh.includes(id)) } }),
  ]);
  await notify(fresh.filter((id) => id !== user.id), { title: `You were added to ${title}`, body: `${user.name} added you to this group chat.`, href: `/messages/${group.id}` });
  await audit({ actor: user, action: "messages.group_added", summary: `${user.name} added ${people(fresh.length)} to the group chat "${title}"`, entityType: "conversation", entityId: group.id, meta: { userIds: fresh.slice(0, 500) } });
  revalidatePath("/", "layout");
  back(page, "ok", `Added ${people(fresh.length)}.`);
}

export async function removeFromGroupAction(form: FormData) {
  const { user, group, page, title } = await groupOf(form);
  const userId = String(form.get("userId") ?? "");
  const member = await prisma.conversationMember.findUnique({ where: { conversationId_userId: { conversationId: group.id, userId } }, include: { user: { select: { name: true } } } });
  if (!member) back(page, "error", "They are no longer in this group.");
  await prisma.$transaction([
    prisma.conversationMember.delete({ where: { conversationId_userId: { conversationId: group.id, userId } } }),
    // Where people belong by their role, they would come straight back.
    ...(group.autoRole && !group.leftOut.includes(userId) ? [prisma.conversation.update({ where: { id: group.id }, data: { leftOut: { push: userId } } })] : []),
    prisma.notification.deleteMany({ where: { userId, href: `/messages/${group.id}` } }),
  ]);
  await audit({ actor: user, action: "messages.group_removed", summary: `${user.name} removed ${member.user.name} from the group chat "${title}"`, entityType: "conversation", entityId: group.id });
  revalidatePath("/", "layout");
  back(page, "ok", `${member.user.name} was removed from the group.`);
}

export async function saveGroupAction(form: FormData) {
  const { user, group, page, title } = await groupOf(form);
  const next = name.safeParse(form.get("title") ?? "");
  if (!next.success) back(page, "error", next.error.issues[0].message);
  const locked = form.get("locked") === "on";
  await prisma.conversation.update({ where: { id: group.id }, data: { title: next.data, locked } });
  await audit({ actor: user, action: "messages.group_changed", summary: `${user.name} changed the group chat "${title}": ${next.data !== title ? `now called "${next.data}", ` : ""}${locked ? "only staff can write" : "everyone can write"}`, entityType: "conversation", entityId: group.id });
  revalidatePath("/", "layout");
  back(page, "ok", "Saved.");
}

export async function deleteGroupAction(form: FormData) {
  const { user, group, page, title } = await groupOf(form);
  if (group.autoRole) back(page, "error", "This group is part of the platform. You can make it for staff messages only instead.");
  if (form.get("sure") !== "on") back(page, "error", "Tick the box to say you are sure.");
  await prisma.$transaction([
    prisma.chatFile.deleteMany({ where: { conversationMessages: { some: { conversationId: group.id } } } }),
    prisma.notification.deleteMany({ where: { href: `/messages/${group.id}` } }),
    prisma.conversation.delete({ where: { id: group.id } }),
  ]);
  await audit({ actor: user, action: "messages.group_deleted", summary: `${user.name} deleted the group chat "${title}" and its messages`, entityType: "conversation", entityId: group.id });
  revalidatePath("/", "layout");
  back("/messages/groups", "ok", `"${title}" was deleted.`);
}

// Removes someone's message from an official group the administrator is in. The words are kept in the activity log.
export async function removeGroupMessageAction(messageId: string): Promise<ChatResult> {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "groups.manage")) return { error: "Only an administrator can remove a message." };
  const msg = await prisma.conversationMessage.findFirst({ where: { id: String(messageId), hiddenAt: null, conversation: { managed: true, members: { some: { userId: user.id } } } }, include: { author: { select: { name: true } }, conversation: { select: { title: true } } } });
  if (!msg) return { error: "That message is no longer there." };
  await prisma.conversationMessage.update({ where: { id: msg.id }, data: { hiddenAt: new Date() } });
  await audit({ actor: user, action: "messages.group_message_removed", summary: `${user.name} removed a message by ${msg.author?.name ?? "a removed account"} from the group chat "${msg.conversation.title}"`, entityType: "conversation", entityId: msg.conversationId, meta: { body: msg.body } });
  return { ok: true };
}
