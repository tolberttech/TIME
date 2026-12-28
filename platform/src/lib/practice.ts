// Practice questions: small rules shared by the pages and actions.
export const PRACTICE_MAX = 10;

export type Tried = { tried: number; first: number };

// How a class did, in words for the lecturer. "First" is how many were right on the first try.
export const share = ({ tried, first }: Tried) => (tried ? Math.round((first / tried) * 100) : 0);
// Worth teaching again: at least three students tried, and fewer than half were right the first time.
export const isHard = (t: Tried) => t.tried >= 3 && t.first * 2 < t.tried;
export const rightAnswer = (q: { type: string; options: string[]; correctIndex: number; accepted: string[] }) =>
  (q.type === "SHORT" ? q.accepted[0] : q.options[q.correctIndex]) ?? "";
