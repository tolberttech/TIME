// The same class every week: one form fills the whole term.
export const MOST_WEEKS = 26;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// "Week 1 live class" becomes "Week 2 live class" a week later; a title without a week number stays as it is.
// Liberia has no summer time, so a week is always the same number of hours.
export function weekly(title: string, startsAt: Date, weeks: number): { title: string; startsAt: Date }[] {
  return Array.from({ length: weeks }, (_, i) => ({
    title: title.replace(/\b(week\s+)(\d{1,2})\b/i, (_all, word: string, n: string) => `${word}${Number(n) + i}`),
    startsAt: new Date(startsAt.getTime() + i * WEEK_MS),
  }));
}

// The sessions after this one on the same weekday at the same time.
export const sameWeekly = <T extends { startsAt: Date }>(first: { startsAt: Date }, all: T[]): T[] =>
  all.filter((s) => s.startsAt > first.startsAt && (s.startsAt.getTime() - first.startsAt.getTime()) % WEEK_MS === 0);
