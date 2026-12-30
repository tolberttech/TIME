// Codes from an authenticator app (RFC 6238: SHA-1, 6 digits, a new one every 30 seconds).
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;

export function base32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += LETTERS[(value >>> (bits - 5)) & 31]; bits -= 5; }
    value &= (1 << bits) - 1;
  }
  return bits ? out + LETTERS[(value << (5 - bits)) & 31] : out;
}

export const newSecret = () => new Uint8Array(randomBytes(20));

export function codeAt(secret: Uint8Array, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", secret).update(counter).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

// Which half-minute a code belongs to, or null. The one before and after count too, as clocks differ a little.
export function stepOf(secret: Uint8Array, code: string, now: Date): number | null {
  const current = Math.floor(now.getTime() / 1000 / STEP_SECONDS);
  for (const step of [current, current - 1, current + 1]) if (codeAt(secret, step) === code) return step;
  return null;
}

export const appLink = (secret: Uint8Array, account: string) =>
  `otpauth://totp/${encodeURIComponent(`TIME Learning:${account}`)}?secret=${base32(secret)}&issuer=${encodeURIComponent("TIME Learning")}`;

// The secret is kept encrypted, so a copy of the database alone cannot make codes.
const key = (master: string) => createHash("sha256").update(`two-step:${master}`).digest();
export function seal(secret: Uint8Array, master: string): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(master), iv);
  return Buffer.concat([iv, c.update(secret), c.final(), c.getAuthTag()]).toString("base64");
}
export function unseal(sealed: string, master: string): Uint8Array | null {
  try {
    const all = Buffer.from(sealed, "base64"), d = createDecipheriv("aes-256-gcm", key(master), all.subarray(0, 12));
    d.setAuthTag(all.subarray(-16));
    return new Uint8Array(Buffer.concat([d.update(all.subarray(12, -16)), d.final()]));
  } catch { return null; }
}

// Codes to write on paper, for the day the phone is lost. Each works once; only a fingerprint of it is kept.
export const newPaperCodes = () => Array.from({ length: 8 }, () => base32(randomBytes(8)).slice(0, 12).replace(/(.{4})(?=.)/g, "$1-"));
export const paperPrint = (userId: string, code: string) => createHash("sha256").update(`${userId}:${code.toUpperCase().replace(/[^A-Z2-7]/g, "")}`).digest("hex");
