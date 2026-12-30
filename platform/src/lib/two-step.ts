import { prisma } from "@/lib/db";
import { paperPrint, stepOf, unseal } from "@/lib/totp";

export const MAX_TRIES = 5, LOCK_MINUTES = 10;
export const master = () => process.env.BETTER_AUTH_SECRET ?? "";

export type Checked = { ok: true; paperLeft: number | null } | { ok: false; locked: boolean; last: boolean };

// Checks a code from the app or from paper. A try is counted before the code is looked at, in one step in the
// database, so sending many guesses at the same moment does not give more tries. Each code works once.
export async function checkCode(userId: string, typed: string): Promise<Checked> {
  const [tried] = await prisma.$queryRaw<{ tries: number }[]>`
    UPDATE two_step SET
      tries = CASE WHEN "triesFrom" < now() AT TIME ZONE 'UTC' - ${LOCK_MINUTES} * interval '1 minute' THEN 1 ELSE tries + 1 END,
      "triesFrom" = CASE WHEN "triesFrom" < now() AT TIME ZONE 'UTC' - ${LOCK_MINUTES} * interval '1 minute' THEN now() AT TIME ZONE 'UTC' ELSE "triesFrom" END
    WHERE "userId" = ${userId} AND (tries < ${MAX_TRIES} OR "triesFrom" < now() AT TIME ZONE 'UTC' - ${LOCK_MINUTES} * interval '1 minute')
    RETURNING tries`;
  if (!tried) return { ok: false, locked: true, last: false };
  const wrong = { ok: false, locked: false, last: tried.tries >= MAX_TRIES } as const;
  const row = await prisma.twoStep.findUnique({ where: { userId } });
  if (!row) return wrong;
  const digits = typed.replace(/\s/g, "");
  if (/^\d{6}$/.test(digits)) {
    const secret = unseal(row.secret, master()), step = secret && stepOf(secret, digits, new Date());
    if (!step || !(await prisma.twoStep.updateMany({ where: { userId, lastStep: { lt: step } }, data: { lastStep: step, tries: 0 } })).count) return wrong;
    return { ok: true, paperLeft: null };
  }
  const print = paperPrint(userId, typed);
  const used = await prisma.$executeRaw`UPDATE two_step SET codes = array_remove(codes, ${print}), tries = 0 WHERE "userId" = ${userId} AND ${print} = ANY(codes)`;
  return used ? { ok: true, paperLeft: row.codes.length - 1 } : wrong;
}

export const turnOffSteps = (userId: string) => [
  prisma.user.update({ where: { id: userId }, data: { twoStepAt: null } }),
  prisma.twoStep.deleteMany({ where: { userId } }),
];
