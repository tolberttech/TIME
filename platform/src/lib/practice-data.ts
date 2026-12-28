import { prisma } from "@/lib/db";
import type { Tried } from "@/lib/practice";

// For each practice question, how many of this class's students tried it and were right first time.
export async function practiceResults(classId: string, questions: string[]): Promise<Map<string, Tried>> {
  const found = new Map<string, Tried>();
  if (!questions.length) return found;
  const rows = await prisma.practiceAnswer.groupBy({
    by: ["questionId", "firstRight"], _count: true,
    where: { questionId: { in: questions }, enrolment: { classId, status: { in: ["ACTIVE", "COMPLETED"] } } },
  });
  for (const r of rows) {
    const t = found.get(r.questionId) ?? { tried: 0, first: 0 };
    found.set(r.questionId, { tried: t.tried + r._count, first: t.first + (r.firstRight ? r._count : 0) });
  }
  return found;
}
