// Remembers, in a cookie on the phone or computer itself, which accounts have signed in there, so that a
// sign-in from anywhere else can be told to the owner. The cookie holds no names: only a code for each account.
import { createHmac } from "node:crypto";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/db";
import { deviceName } from "@/lib/device-name";
import { formatDateTime } from "@/lib/format";
import { notify } from "@/lib/notify";

const COOKIE = "time_devices", KEEP = 12, YEAR = 365 * 24 * 60 * 60;
const codeFor = (userId: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(`device:${userId}`).digest("hex").slice(0, 24);

// Whether this account was used on this phone or computer before.
export async function knownDevice(userId: string) {
  return ((await cookies()).get(COOKIE)?.value ?? "").split(".").includes(codeFor(userId));
}

// Called straight after someone signs in or opens an account.
export async function rememberDevice(userId: string, { tell = true } = {}) {
  const jar = await cookies();
  const codes = (jar.get(COOKIE)?.value ?? "").split(".").filter((c) => /^[0-9a-f]{24}$/.test(c));
  const mine = codeFor(userId), known = codes.includes(mine);
  jar.set(COOKIE, [mine, ...codes.filter((c) => c !== mine)].slice(0, KEEP).join("."), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && !(process.env.BETTER_AUTH_URL ?? "").startsWith("http://localhost"), path: "/", maxAge: YEAR });
  // Only worth saying when the person is signed in somewhere else, where they will see it.
  if (known || !tell || (await prisma.session.count({ where: { userId, expiresAt: { gt: new Date() } } })) < 2) return;
  await notify(userId, {
    title: "Your account was signed in on a new device",
    body: `${deviceName((await headers()).get("user-agent"))}, ${formatDateTime(new Date())} (Liberia time). If this was not you, sign that device out and change your password.`,
    href: "/account/settings#devices",
  });
}
