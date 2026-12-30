
// The questions a student can revise: from published lessons they finished, or that they tried before.
export const revisable = (courseId: string, enrolmentId: string) => ({
  lesson: { status: "PUBLISHED" as const, module: { courseId } },
  OR: [{ lesson: { progress: { some: { enrolmentId } } } }, { answers: { some: { enrolmentId } } }],
});
