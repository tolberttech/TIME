import { expect, test } from "vitest";
import { cleanReminders, dueNow, remindersText, untilText } from "../../src/lib/reminder-rules";

const MIN = 60_000, start = 1_800_000_000_000;
const t = { reminders: [60, 10], alarm: true, sessions: [{ id: "s", title: "Week 1", course: "QuickBooks", kind: "ONLINE" as const, startsAt: start, href: "/learn/c" }] };

test("keeps only the offered choices", () => {
  expect(cleanReminders(["10", "7", "60", "x", "10"])).toEqual([60, 10]);
  expect(cleanReminders([])).toEqual([]);
});
test("says when, in words", () => {
  expect(remindersText([60, 10], false)).toBe("You are reminded 1 hour and 10 minutes before.");
  expect(remindersText([10], true)).toContain("with an alarm");
  expect(remindersText([], false)).toBe("Reminders are off.");
  expect([0, 1, 10, 60, 180, 1440].map((m) => untilText(m * MIN))).toEqual(["now", "in 1 minute", "in 10 minutes", "in 1 hour", "in 3 hours", "in 1 day"]);
});
test("reminds once at each time, and not after the class began", () => {
  expect(dueNow(t, start - 61 * MIN, start - 60.5 * MIN)).toEqual([]);
  expect(dueNow(t, start - 61 * MIN, start - 60 * MIN)).toMatchObject([{ last: false }]);
  expect(dueNow(t, start - 60 * MIN, start - 59 * MIN)).toEqual([]);
  expect(dueNow(t, start - 70 * MIN, start - 9 * MIN)).toMatchObject([{ last: true }]);
  expect(dueNow(t, start - 70 * MIN, start + 6 * MIN)).toEqual([]);
  expect(dueNow({ ...t, reminders: [] }, 0, start - MIN)).toEqual([]);
});
