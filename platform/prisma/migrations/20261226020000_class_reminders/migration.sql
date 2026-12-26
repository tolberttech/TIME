-- Reminders before a class starts: when, and whether the last one rings like an alarm.
ALTER TABLE "user" ADD COLUMN "classReminders" INTEGER[] NOT NULL DEFAULT ARRAY[60, 10]::INTEGER[];
ALTER TABLE "user" ADD COLUMN "classAlarm" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "push_device" ADD COLUMN "classTimes" BOOLEAN NOT NULL DEFAULT false;
