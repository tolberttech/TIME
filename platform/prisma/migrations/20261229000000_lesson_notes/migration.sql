-- A student's own notes on a lesson. One for each lesson, seen by nobody else.
CREATE TABLE "lesson_note" (
  "enrolmentId" TEXT NOT NULL,
  "lessonId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "lesson_note_pkey" PRIMARY KEY ("enrolmentId", "lessonId")
);
CREATE INDEX "lesson_note_lessonId_idx" ON "lesson_note"("lessonId");
ALTER TABLE "lesson_note" ADD CONSTRAINT "lesson_note_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "lesson_note" ADD CONSTRAINT "lesson_note_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;
