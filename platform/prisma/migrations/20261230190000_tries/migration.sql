-- Counts tries (wrong passwords, new accounts) for a short while. No address or account is stored, only a code for it.
CREATE TABLE "tries" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "until" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "tries_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "tries_until_idx" ON "tries"("until");
