ALTER TABLE "PushPreference" ADD COLUMN "consentOn" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "reminderDays" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "PushPreference" ADD CONSTRAINT "PushPreference_reminderDays_check" CHECK ("reminderDays" IN (1, 3, 7));
CREATE INDEX "PushDelivery_userId_createdAt_idx" ON "PushDelivery"("userId", "createdAt");
