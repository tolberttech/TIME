// How many there are, and how many of them this list shows, so nobody takes a cut list for a whole one.
export function Shown({ shown, total, one, many, hint }: { shown: number; total: number; one: string; many: string; hint: string }) {
  if (!total) return null;
  return <p className="muted small">{total > shown ? `Showing ${shown} of ${total} ${many}. ${hint}` : `${total} ${total === 1 ? one : many}`}</p>;
}
