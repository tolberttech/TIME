import { describe, expect, it } from "vitest";
import { deviceName } from "../../src/lib/device-name";
import { passwordProblem } from "../../src/lib/password-rules";

const ama = { name: "Ama Kollie", email: "ama.kollie@example.test", phone: "+231 777 123 456" };
describe("passwords", () => {
  it.each(["1234567890", "0987654321", "1111111111", "password123", "Password2026!", "qwertyuiop", "AmaKollie2026", "ama.kollie-1", "0777123456", "231777123456", "liberia1234", "abcdefghij"])("refuses %s", (p) => expect(passwordProblem(p, ama)).toMatch(/too easy/));
  it.each(["my goat eats rice", "a-sentence-only-ama-knows", "Kakata mango season", "student-password-1", "7319 rainy nights", "8402756193"])("accepts %s", (p) => expect(passwordProblem(p, ama)).toBeNull());
  it("works without knowing the person", () => expect(passwordProblem("my goat eats rice")).toBeNull());
});
describe("device names", () => {
  it.each([
    ["Mozilla/5.0 (Linux; Android 14; K; wv) AppleWebKit/537.36 Version/4.0 Chrome/131.0 Mobile Safari/537.36 TIMELearningApp/1.4.0", "TIME app on Android phone"],
    ["Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36", "Chrome on Android phone"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile Safari/604", "Safari on iPhone"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0", "Edge on Windows computer"],
    [null, "Unknown device"],
  ])("%s", (ua, name) => expect(deviceName(ua)).toBe(name));
});
