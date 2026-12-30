-- More time for one student to hand in one piece of work.
CREATE TABLE "extra_time" (
  "assessmentId" TEXT NOT NULL,
  "enrolmentId" TEXT NOT NULL,
  "until" TIMESTAMP(3) NOT NULL,
  "remindedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "extra_time_pkey" PRIMARY KEY ("assessmentId", "enrolmentId")
);
CREATE INDEX "extra_time_enrolmentId_idx" ON "extra_time"("enrolmentId");
CREATE INDEX "extra_time_until_idx" ON "extra_time"("until");
ALTER TABLE "extra_time" ADD CONSTRAINT "extra_time_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "extra_time" ADD CONSTRAINT "extra_time_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "enrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
