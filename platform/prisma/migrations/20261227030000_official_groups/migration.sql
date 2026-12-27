-- Official group chats: one for all students, one for all lecturers, and any an administrator makes.
ALTER TABLE "conversation" ADD COLUMN "managed" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "autoRole" "Role", ADD COLUMN "leftOut" TEXT[] DEFAULT ARRAY[]::TEXT[], ADD COLUMN "locked" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "conversation_member" ADD COLUMN "auto" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "conversation_message" ADD COLUMN "hiddenAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "conversation_autoRole_key" ON "conversation"("autoRole");
INSERT INTO "conversation" ("id", "title", "managed", "autoRole") VALUES
  ('group-students', 'TIME Students', true, 'STUDENT'),
  ('group-lecturers', 'TIME Lecturers', true, 'LECTURER');
