-- An optional second step when staff sign in: a code from an app on their phone.
ALTER TABLE "user" ADD COLUMN "twoStepAt" TIMESTAMP(3);
ALTER TABLE "session" ADD COLUMN "codeAt" TIMESTAMP(3);
CREATE TABLE "two_step" (
  "userId" TEXT NOT NULL,
  "secret" TEXT NOT NULL,
  "lastStep" INTEGER NOT NULL DEFAULT 0,
  "codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "tries" INTEGER NOT NULL DEFAULT 0,
  "triesFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "two_step_pkey" PRIMARY KEY ("userId")
);
ALTER TABLE "two_step" ADD CONSTRAINT "two_step_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
