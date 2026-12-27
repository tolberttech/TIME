// Reminders before a class starts. The phone (or the open page) keeps the times and does the reminding.
export const REMINDER_CHOICES = [
  { minutes: 1440, label: "1 day" },
  { minutes: 180, label: "3 hours" },
  { minutes: 60, label: "1 hour" },
  { minutes: 30, label: "30 minutes" },
  { minutes: 10, label: "10 minutes" },
  { minutes: 5, label: "5 minutes" },
] as const;

export type ClassTime = { id: string; title: string; course: string; kind: "ONLINE" | "PRACTICAL"; startsAt: number; href: string };
export type ClassTimes = { reminders: number[]; alarm: boolean; sessions: ClassTime[] };

// Only the offered choices, longest first.
export const cleanReminders = (values: unknown[]): number[] => REMINDER_CHOICES.map((c) => c.minutes as number).filter((m) => values.some((v) => Number(v) === m));

export function remindersText(reminders: number[], alarm: boolean): string {
  const on = REMINDER_CHOICES.filter((c) => reminders.includes(c.minutes)).map((c) => c.label);
  if (!on.length) return "Reminders are off.";
  const list = on.length > 1 ? `${on.slice(0, -1).join(", ")} and ${on[on.length - 1]}` : on[0];
  return `You are reminded ${list} before${alarm ? ", the last time with an alarm" : ""}.`;
}

// "in 10 minutes", from the time that is really left.
export function untilText(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(hours / 24);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

// A reminder that came up since the last look, for classes that have not long begun: at most one for each class.
export const LATE_MS = 5 * 60_000;
export function dueNow(t: ClassTimes, since: number, now: number): { session: ClassTime; last: boolean }[] {
  const lastOne = Math.min(...t.reminders);
  return t.sessions.flatMap((session) => {
    if (now > session.startsAt + LATE_MS) return [];
    const due = t.reminders.filter((m) => { const at = session.startsAt - m * 60_000; return at > since && at <= now; });
    return due.length ? [{ session, last: due.includes(lastOne) }] : [];
  });
}
