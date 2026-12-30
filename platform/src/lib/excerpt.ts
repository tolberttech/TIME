// The words around the first match of a search, in plain text, with each match marked.
const AROUND = 90;

export type Piece = { text: string; hit: boolean };

export const searchWords = (q: string) => [...new Set(q.toLowerCase().split(/\s+/).filter((w) => w.length > 1))].slice(0, 6);

export function excerpt(body: string, words: string[]): Piece[] {
  // Lessons are written with # for headings and ** for bold words: those signs are left out.
  const text = body.replace(/^\s*#+\s*/gm, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const low = text.toLowerCase();
  const at = words.map((w) => low.indexOf(w)).filter((n) => n >= 0);
  const first = at.length ? Math.min(...at) : 0;
  let from = Math.max(0, first - AROUND), to = Math.min(text.length, first + AROUND * 2);
  // Whole words at both ends.
  if (from > 0) { const space = text.indexOf(" ", from); if (space >= 0 && space < first) from = space + 1; }
  if (to < text.length) { const space = text.lastIndexOf(" ", to); if (space > first) to = space; }
  const cut = `${from > 0 ? "…" : ""}${text.slice(from, to)}${to < text.length ? "…" : ""}`;
  if (!words.length) return [{ text: cut, hit: false }];
  const any = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return cut.split(any).filter(Boolean).map((t) => ({ text: t, hit: words.includes(t.toLowerCase()) }));
}
