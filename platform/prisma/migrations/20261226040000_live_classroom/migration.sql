-- The live classroom: what is on the board, and who came.
ALTER TABLE "class_call" ADD COLUMN "lessonId" TEXT, ADD COLUMN "note" TEXT NOT NULL DEFAULT '';
ALTER TABLE "class_call" ADD CONSTRAINT "class_call_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE TABLE "class_call_join" (
    "callId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "class_call_join_pkey" PRIMARY KEY ("callId", "userId")
);
CREATE INDEX "class_call_join_userId_idx" ON "class_call_join"("userId");
ALTER TABLE "class_call_join" ADD CONSTRAINT "class_call_join_callId_fkey" FOREIGN KEY ("callId") REFERENCES "class_call"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "class_call_join" ADD CONSTRAINT "class_call_join_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
