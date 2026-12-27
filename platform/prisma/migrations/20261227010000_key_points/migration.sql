-- Key points of a live class, for the class chat.
ALTER TABLE "class_call" ADD COLUMN "notes" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "notesTries" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "notesTriedAt" TIMESTAMP(3), ADD COLUMN "notesDoneAt" TIMESTAMP(3), ADD COLUMN "notesCost" DOUBLE PRECISION NOT NULL DEFAULT 0;
-- Calls before today have nothing to write about.
UPDATE "class_call" SET "notes" = false, "notesDoneAt" = CURRENT_TIMESTAMP;
CREATE TYPE "ClassWordKind" AS ENUM ('SAID', 'WROTE', 'LESSON');
CREATE TABLE "class_call_word" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ClassWordKind" NOT NULL,
    "text" TEXT,
    "seconds" INTEGER NOT NULL DEFAULT 0,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "class_call_word_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "class_call_word_callId_at_idx" ON "class_call_word"("callId", "at");
CREATE INDEX "class_call_word_userId_idx" ON "class_call_word"("userId");
CREATE INDEX "class_call_word_createdAt_idx" ON "class_call_word"("createdAt");
ALTER TABLE "class_call_word" ADD CONSTRAINT "class_call_word_callId_fkey" FOREIGN KEY ("callId") REFERENCES "class_call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "class_call_word" ADD CONSTRAINT "class_call_word_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
