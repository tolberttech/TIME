import { describe, expect, it } from "vitest";
import { matchStatement } from "../../src/lib/statement";

const p = (id: string, reference: string, dollars: number, used = false) => ({ id, reference, amountCents: Math.round(dollars * 100), used });
const one = (text: string, reference: string, dollars: number) => matchStatement(text, [p("a", reference, dollars)]).get("a")!;

describe("finding payments on a statement", () => {
  it("finds the reference and the amount on one line, however they are written", () => {
    expect(one("04/01/2027  mp 260104.1123.A55   Received from AMA   USD 87.50   1,240.00", "MP260104.1123.A55", 87.5)).toMatchObject({ sure: true });
    expect(one("TX9912345,2027-01-04,\"1,250.00\",balance", "TX9912345", 1250).sure).toBe(true);
    expect(one("Ref TX9912345 $100", "TX9912345", 100).sure).toBe(true);
  });
  it("reads the columns of a CSV file, and never a part of a larger amount", () => {
    expect(one("2027-01-04,TX9912345,100.00,1250.00", "TX9912345", 100).sure).toBe(true);
    expect(one("TX9912345,2027-01-05,100.00", "TX9912345", 100).sure).toBe(true);
    expect(one("TX9912345,100,5550", "TX9912345", 100).sure).toBe(true);
    for (const line of ["TX9912345 1,100.00", "TX9912345,\"1,100.00\"", "TX9912345 2,001,100.00", "TX9912345 100,000", "TX9912345 100.005", "TX9912345 -100.00"]) expect(one(line, "TX9912345", 100).sure, line).toBe(false);
  });
  it("does not take part of a longer number, or a number in the date or reference, for a match", () => {
    expect(one("Ref 99123456 100.00", "9912345", 100)).toMatchObject({ line: null, sure: false });
    expect(one("Ref 9912345 87.50", "9912345", 100)).toMatchObject({ sure: false, line: "Ref 9912345 87.50" });
    expect(one("04/01/2027 Ref TX100100 50.00", "TX100100", 4).sure).toBe(false);
    expect(one("Ref TX100100 100.50", "TX100100", 100).sure).toBe(false);
  });
  it("leaves doubtful ones to the officer", () => {
    expect(one("CASH deposit 100.00", "CASH", 100).note).toMatch(/too short or general/);
    expect(one("CASHDEPOSIT 100.00", "CASHDEPOSIT", 100).sure).toBe(false);
    expect(one("TX9912345 100.00\nTX9912345 100.00 reversed", "TX9912345", 100).note).toMatch(/more than one line/);
    const two = matchStatement("TX9912345 TX5512345 100.00", [p("a", "TX9912345", 100), p("b", "TX5512345", 100)]);
    expect([...two.values()].map((m) => m.sure)).toEqual([false, false]);
    expect(matchStatement("TX9912345 100.00", [p("a", "TX9912345", 100, true)]).get("a")!.note).toMatch(/already confirmed/);
    expect(one("anything", "A+B(C)*12", 1).sure).toBe(false);
  });
  it("stays quick on a long statement", () => {
    const text = Array.from({ length: 5000 }, (_, i) => `04/01/2027 TX${1000000 + i} Received ${i}.00 balance 99,999.00`).join("\n");
    const start = Date.now();
    const m = matchStatement(text, Array.from({ length: 300 }, (_, i) => p(String(i), `TX${1000000 + i * 3 + 1}`, i * 3 + 1)));
    expect([...m.values()].every((x) => x.sure)).toBe(true);
    expect(Date.now() - start).toBeLessThan(3000);
  });
});
