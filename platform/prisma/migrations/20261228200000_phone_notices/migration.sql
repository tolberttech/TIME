-- Notifications on phones, and one reminder before work is due.
ALTER TABLE "user" ADD COLUMN "pushNotices" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "push_device" ADD COLUMN "notices" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "assessment" ADD COLUMN "remindedAt" TIMESTAMP(3);
