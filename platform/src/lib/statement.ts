// Finds reported payments on a Mobile Money or bank statement pasted by the finance officer. It runs in the
// browser: the statement is never sent. It only points to the line; the officer confirms.

export type Waiting = { id: string; reference: string; amountCents: number; used?: boolean };
// line: the statement line with the reference. sure: the reference and the amount are both there, once, for one payment.
export type Match = { line: string | null; sure: boolean; note: string };

const escape = (c: string) => c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
// A reference matches with other spacing and case, but not inside a longer number or word.
const finder = (reference: string) => new RegExp(`(?<![A-Z0-9])${[...reference.toUpperCase()].map(escape).join(" ?")}(?![A-Z0-9])`);

// Amounts on a line, in cents. A comma may group thousands (1,240.00) or part the columns of a CSV file
// (2027-01-05,100.00,1250.00). Where it could be either, the larger number is read, so nothing is wrongly found.
const AMOUNT = /(?<![A-Z0-9./-])(?<!(?:^|[^A-Z0-9./-])\d{1,3}(?:,\d{3})*,)(\d{1,3}(?:,\d{3})+|\d{1,7})(?:(\.\d{1,2})(?![A-Z0-9.])|(?![A-Z0-9/-]|\.\d|,\d{3}(?!\d)))/g;
const amountsIn = (line: string) => [...line.replace(/US\$|USD|\$/g, " ").matchAll(AMOUNT)].map((m) => Math.round(Number(m[1].replace(/,/g, "") + (m[2] ?? "")) * 100));

export function matchStatement(text: string, payments: Waiting[]): Map<string, Match> {
  const lines = text.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).map((raw) => ({ raw, up: raw.toUpperCase() }));
  const found = payments.map((p) => { const re = finder(p.reference); return { p, re, on: lines.filter((l) => re.test(l.up)) }; });
  const claims = new Map<string, number>();
  for (const f of found) for (const l of f.on) claims.set(l.raw, (claims.get(l.raw) ?? 0) + 1);
  return new Map(found.map(({ p, re, on }): [string, Match] => {
    const check = (note: string): [string, Match] => [p.id, { line: on[0]?.raw ?? null, sure: false, note }];
    if (!on.length) return check("Not on this statement.");
    if (p.used) return check("This reference was already confirmed for another payment.");
    // A word or a short number could be on any line, so it proves nothing by itself.
    if (p.reference.length < 6 || !/\d/.test(p.reference)) return check("This reference is too short or general to be sure. Check it yourself.");
    if (on.length > 1) return check("The reference is on more than one line. Check it yourself.");
    if (claims.get(on[0].raw)! > 1) return check("Another waiting payment points to the same line. Check it yourself.");
    if (!amountsIn(on[0].up.replace(re, " # ")).includes(p.amountCents)) return check("The reference is there, but not this amount. Check it yourself.");
    return [p.id, { line: on[0].raw, sure: true, note: "Reference and amount found." }];
  }));
}
