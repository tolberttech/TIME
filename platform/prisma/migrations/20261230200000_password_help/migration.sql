-- When someone who forgot their password asked for a new one, and whether their password was set by the office
-- and must be replaced by one of their own when they sign in.
ALTER TABLE "user" ADD COLUMN "passwordHelpAt" TIMESTAMP(3), ADD COLUMN "passwordTemporary" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "user_passwordHelpAt_idx" ON "user"("passwordHelpAt");
