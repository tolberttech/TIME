// Tells the administrators when Grandpa AI refuses TIME's account, at most once a day.
import { prisma } from "@/lib/db";
import { notify } from "@/lib/notify";

const TITLE = "The Assistant has stopped: check Grandpa AI";
const DAY = 24 * 60 * 60 * 1000;

export async function lastRefusal() {
  return prisma.notification.findFirst({ where: { title: TITLE, createdAt: { gte: new Date(Date.now() - DAY) } }, orderBy: { createdAt: "desc" }, select: { body: true, createdAt: true } });
}

export async function alertAccount(code: string) {
  try {
    if (await lastRefusal()) return;
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    await notify(admins.map((a) => a.id), { title: TITLE, body: `Grandpa AI refused a question and gave this reason: ${code.replace(/_/g, " ")}. Sign in to your Grandpa AI account and check the credit, the spending limit and the key.`, href: "/admin/system" });
  } catch (error) {
    console.error("Could not tell the administrators", error);
  }
}
