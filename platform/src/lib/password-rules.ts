// Passwords that anyone would guess first. Returns what is wrong, or null for a good one.
const COMMON = ["password", "passcode", "qwertyuiop", "qwerty", "asdfghjkl", "asdfgh", "zxcvbnm", "welcome", "iloveyou", "letmein", "timelearning", "timeliberia", "liberia"];
const EASY = "That password is too easy to guess. Use a short sentence only you know, without your name, your phone number or 12345.";

// What is left once runs such as "1234", "4321", "abcd" and "1111" are taken out.
function withoutRuns(s: string): string {
  let out = "", i = 0;
  while (i < s.length) {
    let n = 1;
    const step = i + 1 < s.length ? s.charCodeAt(i + 1) - s.charCodeAt(i) : 9;
    if (Math.abs(step) <= 1) while (i + n < s.length && s.charCodeAt(i + n) - s.charCodeAt(i + n - 1) === step) n++;
    if (n < 4) { out += s[i]; i += 1; } else i += n;
  }
  return out;
}
const take = (s: string, parts: string[]) => [...parts].sort((a, b) => b.length - a.length).reduce((t, p) => t.split(p).join(""), s);
const thin = (s: string) => new Set(withoutRuns(s)).size < 4;

export function passwordProblem(password: string, who: { name?: string | null; email?: string | null; phone?: string | null } = {}): string | null {
  const s = password.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const digits = (who.phone ?? "").replace(/\D/g, "");
  const own = [...(who.name ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u), (who.email ?? "").toLowerCase().split("@")[0].replace(/[^\p{L}\p{N}]/gu, ""), digits, digits.slice(-9), digits.slice(-7)].filter((p) => p.length >= 3);
  // The name alone, or a well-known word alone, with a few numbers after it.
  const left = (parts: string[]) => take(s, parts).replace(/\d{1,4}$/, "");
  return thin(s) || thin(left(COMMON)) || thin(left(own)) ? EASY : null;
}
