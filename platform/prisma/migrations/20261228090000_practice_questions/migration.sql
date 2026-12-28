-- Practice questions at the end of a lesson, and how each student did on them.
CREATE TABLE "practice_question" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "type" "QuestionType" NOT NULL,
    "text" TEXT NOT NULL,
    "options" TEXT[],
    "correctIndex" INTEGER NOT NULL,
    "accepted" TEXT[],
    "reason" TEXT NOT NULL DEFAULT '',
    "sort" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "practice_question_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "practice_question_lessonId_sort_idx" ON "practice_question"("lessonId", "sort");
ALTER TABLE "practice_question" ADD CONSTRAINT "practice_question_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "practice_answer" (
    "questionId" TEXT NOT NULL,
    "enrolmentId" TEXT NOT NULL,
    "firstRight" BOOLEAN NOT NULL,
    "right" BOOLEAN NOT NULL,
    "tries" INTEGER NOT NULL DEFAULT 1,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "practice_answer_pkey" PRIMARY KEY ("questionId", "enrolmentId")
);
CREATE INDEX "practice_answer_enrolmentId_idx" ON "practice_answer"("enrolmentId");
ALTER TABLE "practice_answer" ADD CONSTRAINT "practice_answer_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "practice_question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "practice_answer" ADD CONSTRAINT "practice_answer_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
