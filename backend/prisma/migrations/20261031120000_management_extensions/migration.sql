ALTER TABLE "EnrollmentDocument" ADD COLUMN "requirementId" TEXT, ADD COLUMN "validUntil" DATE;
ALTER TABLE "StockItem" ADD COLUMN "minimumAvailable" INTEGER NOT NULL DEFAULT 0 CHECK ("minimumAvailable" BETWEEN 0 AND 10000), ADD COLUMN "maintenanceDate" DATE;
CREATE TABLE "EnrollmentRequirement" ("id" TEXT PRIMARY KEY, "dojoId" TEXT NOT NULL REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE, "title" TEXT NOT NULL, "required" BOOLEAN NOT NULL DEFAULT true, "expiryRequired" BOOLEAN NOT NULL DEFAULT false, "archivedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "EnrollmentRequirement_dojoId_archivedAt_idx" ON "EnrollmentRequirement"("dojoId", "archivedAt");
CREATE TABLE "TrialOffer" ("id" TEXT PRIMARY KEY, "dojoId" TEXT NOT NULL REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE, "slotId" TEXT NOT NULL);
CREATE UNIQUE INDEX "TrialOffer_dojoId_slotId_key" ON "TrialOffer"("dojoId", "slotId");
CREATE TABLE "CycleTemplate" ("id" TEXT PRIMARY KEY, "dojoId" TEXT NOT NULL REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE, "title" TEXT NOT NULL, "objective" TEXT NOT NULL, "audience" TEXT NOT NULL, "weeks" JSONB NOT NULL, "archivedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "CycleTemplate_dojoId_archivedAt_idx" ON "CycleTemplate"("dojoId", "archivedAt");
CREATE TABLE "StockAlertPreference" ("dojoId" TEXT NOT NULL REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE, "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE, "enabled" BOOLEAN NOT NULL DEFAULT false, PRIMARY KEY ("dojoId", "userId"));
