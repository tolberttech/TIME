-- Questions students ask about a lesson.
CREATE TABLE "lesson_question" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "enrolmentId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "answer" TEXT,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "answeredById" TEXT,
    "answeredAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lesson_question_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "lesson_question_lessonId_idx" ON "lesson_question"("lessonId");
CREATE INDEX "lesson_question_enrolmentId_createdAt_idx" ON "lesson_question"("enrolmentId", "createdAt");
ALTER TABLE "lesson_question" ADD CONSTRAINT "lesson_question_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_question" ADD CONSTRAINT "lesson_question_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_question" ADD CONSTRAINT "lesson_question_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
