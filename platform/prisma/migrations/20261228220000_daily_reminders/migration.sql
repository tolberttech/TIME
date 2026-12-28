-- One reminder for each due date of a balance, and an invitation back to the lessons.
ALTER TABLE "enrolment" ADD COLUMN "feeReminderFor" TIMESTAMP(3), ADD COLUMN "invitedBackAt" TIMESTAMP(3);
