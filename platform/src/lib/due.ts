// When a student's work is due: the class's date, or later for a student who was given more time.
type Extra = { until: Date }[];

export function dueFor(dueAt: Date | null, extra: Extra): Date | null {
  if (!dueAt) return null;
  return extra.reduce((latest, e) => (e.until > latest ? e.until : latest), dueAt);
}
export const isOver = (dueAt: Date | null, extra: Extra, now = new Date()) => { const due = dueFor(dueAt, extra); return due !== null && due <= now; };
