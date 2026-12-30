"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { back, safeNext } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rememberDevice } from "@/lib/devices";
import { notify } from "@/lib/notify";
import { can } from "@/lib/permissions";
import { currentSessionId, requireUser, waitingForCode, type CurrentUser } from "@/lib/session";
import { newPaperCodes, newSecret, paperPrint, seal } from "@/lib/totp";
import { checkCode, LOCK_MINUTES, master, MAX_TRIES, turnOffSteps } from "@/lib/two-step";

const PAGE = "/account/two-step";
const offForStudents = (user: CurrentUser) => { if (user.role === "STUDENT") back("/account/settings", "error", "The second step is for staff accounts."); };

// Changes to the second step need the password again, in case someone else is holding the phone.
async function passwordProblem(user: CurrentUser, form: FormData): Promise<string | null> {
  const wrong = await prisma.auditLog.count({ where: { action: "auth.password_change_failed", actorId: user.id, createdAt: { gte: new Date(Date.now() - LOCK_MINUTES * 60_000) } } });
  if (wrong >= MAX_TRIES) return `Too many wrong passwords. Wait ${LOCK_MINUTES} minutes and try again.`;
  try {
    await auth.api.verifyPassword({ body: { password: String(form.get("password") ?? "") }, headers: await headers() });
    return null;
  } catch {
    await audit({ actor: user, action: "auth.password_change_failed", summary: `${user.name} entered a wrong password while changing the second step at sign-in`, entityType: "user", entityId: user.id });
    return "That password is not correct.";
  }
}

export async function startTwoStepAction(form: FormData) {
  const user = await requireUser();
  offForStudents(user);
  const problem = await passwordProblem(user, form);
  if (problem) back(PAGE, "error", problem);
  // Only while it is off: an account already protected keeps its secret.
  if ((await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { twoStepAt: true } })).twoStepAt) back(PAGE, "error", "The second step is already on.");
  const secret = seal(newSecret(), master());
  await prisma.twoStep.upsert({ where: { userId: user.id }, create: { userId: user.id, secret }, update: { secret, codes: [], lastStep: 0 } });
  redirect(PAGE);
}

export type TwoStepResult = { error?: string; codes?: string[] };

// The first code from the app shows that it works; only then is the second step turned on.
export async function confirmTwoStepAction(_: TwoStepResult, form: FormData): Promise<TwoStepResult> {
  const user = await requireUser();
  offForStudents(user);
  const here = await currentSessionId();
  const typed = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(typed)) return { error: "Enter the 6 numbers the app shows." };
  const checked = await checkCode(user.id, typed);
  if (!checked.ok) return { error: checked.locked ? `Too many wrong codes. Wait ${LOCK_MINUTES} minutes and try again.` : "That code is not right. Wait for the next one in the app and try again. Check that your phone sets its time automatically." };
  const codes = newPaperCodes(), now = new Date();
  await prisma.$transaction([
    prisma.twoStep.update({ where: { userId: user.id }, data: { codes: codes.map((c) => paperPrint(user.id, c)) } }),
    prisma.session.updateMany({ where: { id: here ?? "", userId: user.id }, data: { codeAt: now } }),
    prisma.session.deleteMany({ where: { userId: user.id, id: { not: here ?? "" } } }),
    prisma.user.update({ where: { id: user.id }, data: { twoStepAt: now } }),
  ]);
  await audit({ actor: user, action: "auth.two_step_on", summary: `${user.name} turned on the second step at sign-in`, entityType: "user", entityId: user.id });
  return { codes };
}

export async function newPaperCodesAction(_: TwoStepResult, form: FormData): Promise<TwoStepResult> {
  const user = await requireUser();
  const problem = await passwordProblem(user, form);
  if (problem) return { error: problem };
  const codes = newPaperCodes();
  const saved = await prisma.twoStep.updateMany({ where: { userId: user.id, user: { twoStepAt: { not: null } } }, data: { codes: codes.map((c) => paperPrint(user.id, c)) } });
  if (!saved.count) return { error: "The second step is off." };
  await audit({ actor: user, action: "auth.two_step_codes", summary: `${user.name} made new paper codes for signing in`, entityType: "user", entityId: user.id });
  return { codes };
}

export async function stopTwoStepAction(form: FormData) {
  const user = await requireUser();
  const problem = await passwordProblem(user, form);
  if (problem) back(PAGE, "error", problem);
  await prisma.$transaction(turnOffSteps(user.id));
  await audit({ actor: user, action: "auth.two_step_off", summary: `${user.name} turned off the second step at sign-in`, entityType: "user", entityId: user.id });
  back("/account/settings", "ok", "The second step is off. You sign in with your password only.");
}

// For someone who lost both the phone and the paper codes: an administrator turns it off for them.
export async function clearTwoStepAction(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("userId") ?? "");
  if (!can(user.role, "users.manage")) back("/admin/users", "error", "Only an administrator can do that.");
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target || id === user.id) back("/admin/users", "error", "Change your own under Your account.");
  await prisma.$transaction(turnOffSteps(id));
  await audit({ actor: user, action: "auth.two_step_off", summary: `${user.name} turned off the second step at sign-in for ${target.name}`, entityType: "user", entityId: id });
  await notify(id, { title: "The second step at sign-in was turned off", body: `${user.name} turned it off for your account. If you did not ask for this, tell TIME at once.`, href: "/account/two-step" });
  back(`/admin/users/${id}/password`, "ok", `${target.name} now signs in with a password only.`);
}

// ---- Signing in ----

export async function enterCodeAction(form: FormData) {
  const next = safeNext(form.get("next")), keep: Record<string, string> = next ? { next } : {};
  const waiting = await waitingForCode();
  if (!waiting) back("/sign-in", "error", "Please sign in again.", keep);
  const checked = await checkCode(waiting.userId, String(form.get("code") ?? "").slice(0, 40));
  if (!checked.ok) {
    if (!checked.locked) await audit({ actor: null, action: "auth.code_failed", summary: `A wrong code was entered after the right password for ${waiting.name}`, entityType: "user", entityId: waiting.userId });
    // Whoever tries this has the password. The owner is told once, at the last try.
    if (checked.last) await notify(waiting.userId, { title: "Wrong codes were entered for your account", body: "Someone entered your password and then 5 wrong codes. If it was not you, change your password now.", href: "/account/settings" });
    if (checked.locked || checked.last) {
      await prisma.session.deleteMany({ where: { id: waiting.sessionId } });
      back("/sign-in", "error", `Too many wrong codes. Wait ${LOCK_MINUTES} minutes and sign in again.`, keep);
    }
    back("/sign-in/code", "error", "That code is not right. Use the newest one in your app, or one of your paper codes.", keep);
  }
  await prisma.session.updateMany({ where: { id: waiting.sessionId, userId: waiting.userId }, data: { codeAt: new Date() } });
  await rememberDevice(waiting.userId);
  if (checked.paperLeft !== null) back("/account/two-step", "ok", `You used a paper code. ${checked.paperLeft} left. Make new ones if you are running out, and set the app up again if you lost your phone.`);
  redirect(next ?? "/dashboard");
}
