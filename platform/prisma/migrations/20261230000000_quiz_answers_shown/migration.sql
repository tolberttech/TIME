-- When the lecturer showed the right answers of a closed quiz to the students who handed it in.
ALTER TABLE "assessment" ADD COLUMN "answersShownAt" TIMESTAMP(3);
