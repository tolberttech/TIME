// Comments a lecturer has written before, offered again while marking. Only their own words, one
// sentence at a time, the ones used most first (newest first when equal).
export type Written = { feedback: string; student: string; here: boolean };

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").replace(/\s+/g, " ").trim();

export function commentsAgain(written: Written[], most = 6): string[] {
  const found = new Map<string, { text: string; used: number; at: number }>();
  written.forEach(({ feedback, student, here }, at) => {
    const names = plain(student).split(" ").filter((n) => n.length > 2);
    for (const part of new Set(feedback.split(/(?<=[.!?])\s+|\n+/).map((p) => p.trim()))) {
      const key = plain(part);
      if (key.length < 8 || part.length > 140) continue;
      // A sentence that names the student it was written for never reaches another one.
      if (key.split(" ").some((w) => names.includes(w) || names.includes(w.replace(/s$/, "")))) continue;
      const f = found.get(key) ?? { text: part, used: 0, at };
      // The same piece of work counts for more: its comments fit best.
      f.used += here ? 3 : 1;
      found.set(key, f);
    }
  });
  return [...found.values()].sort((a, b) => b.used - a.used || a.at - b.at).slice(0, most).map((f) => f.text);
}
