"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { MIN_PASSWORD } from "@/lib/auth-core";
import { back } from "@/lib/action-helpers";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { rememberDevice } from "@/lib/devices";
import { notify } from "@/lib/notify";
import { passwordProblem } from "@/lib/password-rules";
import { can, ROLES } from "@/lib/permissions";
import { normalisePhone } from "@/lib/phone";
import { requireUser, waitingForNewPassword } from "@/lib/session";
import { addressOf, HELP_FROM_HERE, takeTry } from "@/lib/tries";

const HELP = "/sign-in/help";

// Someone who forgot their password asks for a new one. The answer is always the same, so that nobody can use
// this page to learn who has an account.
export async function askPasswordAction(form: FormData) {
  const login = String(form.get("login") ?? "").trim().slice(0, 200);
  const phoneKey = login.includes("@") ? null : normalisePhone(login);
  if (!login.includes("@") && !phoneKey) back(HELP, "error", "Enter the email address or phone number you registered with.", { login });
  if (!(await takeTry(HELP_FROM_HERE, addressOf(await headers()))).ok) back(HELP, "error", "Too many requests from this internet connection. Wait an hour, or contact the TIME office.");
  const user = await prisma.user.findFirst({ where: { status: "ACTIVE", ...(phoneKey ? { phoneKey } : { email: login.toLowerCase() }) }, select: { id: true, name: true } });
  // Asking again within a day does not tell the administrators again.
  const fresh = user && (await prisma.user.updateMany({ where: { id: user.id, OR: [{ passwordHelpAt: null }, { passwordHelpAt: { lt: new Date(Date.now() - 86_400_000) } }] }, data: { passwordHelpAt: new Date() } })).count;
  if (user && fresh) {
    await audit({ actor: null, action: "auth.password_help", summary: `Someone asked for a new password for ${user.name}`, entityType: "user", entityId: user.id });
    const office = await prisma.user.findMany({ where: { status: "ACTIVE", role: { in: ROLES.filter((r) => can(r, "users.resetPassword")) }, id: { not: user.id } }, select: { id: true } });
    if (office.length) await notify(office.map((o) => o.id), { title: `${user.name} needs a new password`, body: "Contact them on the number or email of their account, then set one.", href: `/admin/users/${user.id}/password` });
  }
  back(HELP, "ok", "If there is an account with that email or phone number, the TIME office has been told.");
}

// The person replaces the password the office gave them with their own.
export async function chooseOwnPasswordAction(form: FormData) {
  const PAGE = "/sign-in/new-password";
  const me = await waitingForNewPassword();
  if (!me) redirect("/sign-in");
  const next = String(form.get("password") ?? "");
  if (next.length < MIN_PASSWORD || next.length > 128) back(PAGE, "error", `Choose a password of ${MIN_PASSWORD} to 128 characters.`);
  const easy = passwordProblem(next, me);
  if (easy) back(PAGE, "error", easy);
  const ctx = await auth.$context;
  const now = (await ctx.internalAdapter.findAccounts(me.id)).find((a) => a.providerId === "credential")?.password;
  if (now && (await ctx.password.verify({ hash: now, password: next }))) back(PAGE, "error", "Choose a password that is different from the one you were given.");
  await ctx.internalAdapter.updatePassword(me.id, await ctx.password.hash(next));
  await prisma.$transaction([
    prisma.user.update({ where: { id: me.id }, data: { passwordTemporary: false, passwordHelpAt: null } }),
    prisma.session.deleteMany({ where: { userId: me.id, id: { not: me.sessionId } } }),
  ]);
  await audit({ actor: me, action: "auth.password_changed", summary: `${me.name} chose their own password`, entityType: "user", entityId: me.id });
  await rememberDevice(me.id);
  back("/dashboard", "ok", "Your new password is saved. Welcome back.");
}

// The request was a mistake, or the person remembered their password.
export async function closePasswordHelpAction(form: FormData) {
  const user = await requireUser();
  if (!can(user.role, "users.resetPassword")) back("/dashboard", "error", "Your role does not allow that.");
  await prisma.user.updateMany({ where: { id: String(form.get("userId") ?? "") }, data: { passwordHelpAt: null } });
  back("/admin/users", "ok", "The request was closed. Their password is unchanged.");
}
