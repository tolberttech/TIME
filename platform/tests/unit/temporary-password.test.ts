import { expect, it } from "vitest";
import { passwordProblem } from "../../src/lib/password-rules";
import { temporaryPassword } from "../../src/lib/temporary-password";

it("suggests passwords that are accepted, easy to say, and different each time", () => {
  const some = Array.from({ length: 2000 }, temporaryPassword);
  for (const p of some) { expect(p).toMatch(/^([a-z]+-){3}\d\d$/); expect(p.length).toBeGreaterThanOrEqual(10); }
  expect(new Set(some).size).toBeGreaterThan(1980);
  expect(some.filter((p) => passwordProblem(p, { name: "Ama Kollie", email: "ama@example.test", phone: "0777123456" }))).toEqual([]);
});
