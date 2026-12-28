-- Files a student hands in, and marking guides.
ALTER TABLE "lesson_file" ADD COLUMN "submissionId" TEXT;
CREATE INDEX "lesson_file_submissionId_idx" ON "lesson_file"("submissionId");
ALTER TABLE "lesson_file" ADD CONSTRAINT "lesson_file_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment" ADD COLUMN "guide" JSONB;
ALTER TABLE "submission" ADD COLUMN "parts" DOUBLE PRECISION[] DEFAULT ARRAY[]::DOUBLE PRECISION[];
