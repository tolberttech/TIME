// Each member of staff has a fair share of questions to Grandpa AI, counted by a one-way code of their account.
import { createHash } from "node:crypto";
import { STAFF_LIMITS, STAFF_PREFIX } from "@/lib/assistant";
import { prisma } from "@/lib/db";

const MINUTE = 60_000;

// Counts one question. False when their share is used up.
export async function takeQuestion(userId: string): Promise<boolean> {
  const visitor = `${STAFF_PREFIX}${createHash("sha256").update(`${process.env.BETTER_AUTH_SECRET ?? ""}:staff:${userId}`).digest("hex").slice(0, 32)}`;
  const now = Date.now();
  const [recent, today] = await Promise.all([
    prisma.assistantQuestion.count({ where: { visitor, createdAt: { gte: new Date(now - 10 * MINUTE) } } }),
    prisma.assistantQuestion.count({ where: { visitor, createdAt: { gte: new Date(now - 1440 * MINUTE) } } }),
  ]);
  if (recent >= STAFF_LIMITS.perTenMinutes || today >= STAFF_LIMITS.perDay) return false;
  await prisma.assistantQuestion.create({ data: { visitor } });
  // Old rows are only needed for the limits above.
  await prisma.assistantQuestion.deleteMany({ where: { createdAt: { lt: new Date(now - 2 * 1440 * MINUTE) } } });
  return true;
}
