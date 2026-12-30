import { describe, expect, it } from "vitest";
import { forgetDrafts, keepDraft, readDraft } from "../../src/lib/drafts";

const store = () => { const s = {} as Record<string, unknown>; for (const [k, v] of Object.entries({ getItem: (x: string) => (s[x] as string) ?? null, setItem: (x: string, y: string) => { s[x] = y; }, removeItem: (x: string) => { delete s[x]; } })) Object.defineProperty(s, k, { value: v, enumerable: false, configurable: true }); return s as unknown as Storage; };
const draft = (at = Date.now()) => ({ base: "", values: { text: "Money in" }, at });
describe("drafts", () => {
  it("comes back for the same person, work and attempt only", () => {
    const s = store(); keepDraft(s, "ama", "w1", draft());
    expect(readDraft(s, "ama", "w1", "")?.values.text).toBe("Money in");
    expect(readDraft(s, "ben", "w1", "")).toBeNull();
    expect(readDraft(s, "ama", "w1", "2026-12-30")).toBeNull();
    expect(readDraft(s, "ama", "w1", "")).toBeNull();
  });
  it("another person's and very old ones are removed", () => {
    const s = store(); keepDraft(s, "ama", "w1", draft()); keepDraft(s, "ben", "w1", draft()); keepDraft(s, "ben", "w2", draft(1)); s.setItem("other", "stays");
    forgetDrafts(s, "ben");
    expect(Object.keys(s).sort()).toEqual(["other", "time-draft:ben:w1"]);
  });
  it("storage that is full is reported, not thrown", () => {
    const s = store(); Object.defineProperty(s, "setItem", { value: () => { throw new Error("full"); } });
    expect(keepDraft(s, "ama", "w1", draft())).toBe(false);
  });
});
