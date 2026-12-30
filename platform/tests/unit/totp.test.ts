import { describe, expect, it } from "vitest";
import { appLink, base32, codeAt, newPaperCodes, newSecret, paperPrint, seal, stepOf, unseal } from "../../src/lib/totp";

const secret = new TextEncoder().encode("12345678901234567890");

describe("codes for the second step at sign-in", () => {
  it("gives the codes of the published standard (RFC 6238)", () => {
    for (const [seconds, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const)
      expect(codeAt(secret, Math.floor(seconds / 30))).toBe(code);
    expect(base32(secret)).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(appLink(secret, "a b@x.org")).toContain("otpauth://totp/TIME%20Learning%3Aa%20b%40x.org?secret=GEZD");
  });
  it("accepts the code of a clock half a minute off, and no older one", () => {
    const at = (s: number) => new Date(s * 1000);
    expect(stepOf(secret, "287082", at(59))).toBe(1);
    expect(stepOf(secret, "287082", at(89))).toBe(1);
    expect(stepOf(secret, "287082", at(120))).toBeNull();
    expect(stepOf(secret, "", at(59))).toBeNull();
  });
  it("keeps the secret unreadable without the site's own key", () => {
    const s = newSecret(), kept = seal(s, "one");
    expect(unseal(kept, "one")).toEqual(s);
    expect(unseal(kept, "two")).toBeNull();
    expect(unseal("rubbish", "one")).toBeNull();
  });
  it("makes eight different paper codes that can be typed in any way", () => {
    const codes = newPaperCodes();
    expect(new Set(codes).size).toBe(8);
    expect(codes[0]).toMatch(/^[A-Z2-7]{4}-[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    expect(paperPrint("u", codes[0].toLowerCase().replaceAll("-", " "))).toBe(paperPrint("u", codes[0]));
    expect(paperPrint("v", codes[0])).not.toBe(paperPrint("u", codes[0]));
  });
});
