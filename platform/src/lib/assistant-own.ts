// Questions the platform answers from its own records, with no wait and no cost: greetings, and which
// classes a person teaches. These work even when Grandpa AI does not.
const plain = (q: string) => q.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, " ").trim();

export type OwnQuestion = "hello" | "classes" | null;

export function ownQuestion(question: string): OwnQuestion {
  const q = plain(question);
  if (/^(hi|hello|hey|good (morning|afternoon|evening|day))( (there|grandpa|grandpa ai|assistant|sir))?\W*$/.test(q)) return "hello";
  if (/^(what|which|how many|list|show me|tell me)( (are|is|the|all|which|what))* (class|classes|course|courses) (that )?(i'm|im|i am|am i|do i|i) (currently |now )?(teach|teaching|assigned|assigned to|handling)\W*$/.test(q)) return "classes";
  if (/^((what|which|list|show me|tell me)( (are|is|all))* )?my (class|classes|courses)\W*$/.test(q)) return "classes";
  return null;
}

// Questions about waiting work, answered from the same summary Grandpa AI would be given.
export const asksWhatWaits = (question: string) => /\b(waiting|my attention|needs? checking|coming up|to do today)\b/.test(plain(question));
