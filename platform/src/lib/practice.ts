// Practice questions: small rules shared by the pages and actions.
export const PRACTICE_MAX = 10;

export type Tried = { tried: number; first: number };

// How a class did, in words for the lecturer. "First" is how many were right on the first try.
export const share = ({ tried, first }: Tried) => (tried ? Math.round((first / tried) * 100) : 0);
// Worth teaching again: at least three students tried, and fewer than half were right the first time.
export const isHard = (t: Tried) => t.tried >= 3 && t.first * 2 < t.tried;
export const rightAnswer = (q: { type: string; options: string[]; correctIndex: number; accepted: string[] }) =>
  (q.type === "SHORT" ? q.accepted[0] : q.options[q.correctIndex]) ?? "";

// Quick revision: which questions to ask again, the ones that help most first.
export const REVISE = 10;
export type Asked = { id: string; answer: { right: boolean; firstRight: boolean; answeredAt: Date } | null };
export function pickRevision<Q extends Asked>(questions: Q[], most = REVISE): Q[] {
  // Never right yet, then never tried, then once wrong, then the rest; in each, the longest ago first.
  const group = ({ answer: a }: Asked) => (!a ? 1 : !a.right ? 0 : !a.firstRight ? 2 : 3);
  // Something answered in the last day waits its turn behind everything else.
  const fresh = Date.now() - 86_400_000;
  const rank = (q: Asked) => group(q) + (q.answer?.right && q.answer.answeredAt.getTime() > fresh ? 4 : 0);
  return [...questions].sort((x, y) => rank(x) - rank(y) || (x.answer?.answeredAt.getTime() ?? 0) - (y.answer?.answeredAt.getTime() ?? 0)).slice(0, most);
}
