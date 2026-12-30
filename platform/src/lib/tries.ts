// Limits on guessing. A try is counted in the database before it is looked at, in one step, so sending many
// at the same moment does not give more of them.
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";

export type Limit = { name: string; most: number; minutes: number };
// Many people can share one connection (a school, an office, a mobile network), so these are high: they stop
// a program that goes through hundreds of accounts, not a class signing in together.
export const WRONG_FROM_HERE: Limit = { name: "wrong", most: 60, minutes: 15 };
export const NEW_FROM_HERE: Limit = { name: "new", most: 100, minutes: 60 };
export const HELP_FROM_HERE: Limit = { name: "help", most: 20, minutes: 60 };
export const WRONG_FOR_ACCOUNT: Limit = { name: "account", most: 5, minutes: 10 };

const place = (limit: Limit, who: string, now: Date) => {
  const length = limit.minutes * 60_000, stretch = Math.floor(now.getTime() / length);
  return { key: createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(`tries:${limit.name}:${stretch}:${who}`).digest("hex"), until: new Date((stretch + 1) * length) };
};

// The internet address a request came from, as Vercel reports it. Null when it is not known: then nothing is limited by it.
export const addressOf = (headers: Headers) => headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || null;

// Counts one try. first: this is the one that went over, so that it is written down once.
export async function takeTry(limit: Limit, who: string | null, now = new Date()): Promise<{ ok: boolean; first: boolean }> {
  if (!who) return { ok: true, first: false };
  const { key, until } = place(limit, who, now);
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO tries (key, count, until) VALUES (${key}, 1, ${until}) ON CONFLICT (key) DO UPDATE SET count = tries.count + 1 RETURNING count`;
  return { ok: row.count <= limit.most, first: row.count === limit.most + 1 };
}

// Takes a try back: it was right, so it was no guess.
export async function giveBack(limit: Limit, who: string | null, now = new Date()) {
  if (who) await prisma.tries.updateMany({ where: { key: place(limit, who, now).key, count: { gt: 0 } }, data: { count: { decrement: 1 } } });
}

export async function clearTries(limit: Limit, who: string, now = new Date()) {
  await prisma.tries.deleteMany({ where: { key: place(limit, who, now).key } });
}

export const forgetTries = (now = new Date()) => prisma.tries.deleteMany({ where: { until: { lt: now } } });
