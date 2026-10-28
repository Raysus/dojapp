-- AlterTable
ALTER TABLE "ClassException" ADD COLUMN     "resourceEndTime" TEXT,
ADD COLUMN     "resourceInstructorName" TEXT,
ADD COLUMN     "resourceManaged" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resourceNote" TEXT,
ADD COLUMN     "resourceReplacement" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resourceSpaceName" TEXT;

-- CreateTable
CREATE TABLE "WorkflowPreference" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "version" UUID NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkflowPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAllocation" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "paymentEntryId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "sourceFingerprint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingSpace" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER,
    "archivedAt" TIMESTAMP(3),
    "version" UUID NOT NULL,

    CONSTRAINT "TrainingSpace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassResourcePlan" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "slotId" TEXT,
    "eventId" TEXT,
    "title" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "instructorId" TEXT,
    "spaceId" TEXT,
    "replacement" BOOLEAN NOT NULL DEFAULT false,
    "cancelledFrom" DATE,
    "note" TEXT NOT NULL,
    "version" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "announcementId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassResourcePlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkflowPreference_userId_scope_kind_key" ON "WorkflowPreference"("userId", "scope", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "BankAllocation_paymentEntryId_key" ON "BankAllocation"("paymentEntryId");

-- CreateIndex
CREATE INDEX "BankAllocation_entryId_idx" ON "BankAllocation"("entryId");

-- CreateIndex
CREATE UNIQUE INDEX "BankAllocation_batchId_line_entryId_key" ON "BankAllocation"("batchId", "line", "entryId");

-- CreateIndex
CREATE INDEX "TrainingSpace_dojoId_archivedAt_idx" ON "TrainingSpace"("dojoId", "archivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingSpace_dojoId_name_key" ON "TrainingSpace"("dojoId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "ClassResourcePlan_requestId_key" ON "ClassResourcePlan"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassResourcePlan_announcementId_key" ON "ClassResourcePlan"("announcementId");

-- CreateIndex
CREATE INDEX "ClassResourcePlan_dojoId_startDate_endDate_idx" ON "ClassResourcePlan"("dojoId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "ClassResourcePlan_instructorId_idx" ON "ClassResourcePlan"("instructorId");

-- AddForeignKey
ALTER TABLE "WorkflowPreference" ADD CONSTRAINT "WorkflowPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAllocation" ADD CONSTRAINT "BankAllocation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "RecordImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAllocation" ADD CONSTRAINT "BankAllocation_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAllocation" ADD CONSTRAINT "BankAllocation_paymentEntryId_fkey" FOREIGN KEY ("paymentEntryId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingSpace" ADD CONSTRAINT "TrainingSpace_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "ClassSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "DojoEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_instructorId_fkey" FOREIGN KEY ("instructorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "TrainingSpace"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "SchoolAnnouncement"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "BankAllocation" ADD CONSTRAINT "BankAllocation_positive_amount" CHECK ("amountCents" > 0 AND "line" >= 2);
ALTER TABLE "TrainingSpace" ADD CONSTRAINT "TrainingSpace_capacity_range" CHECK ("capacity" IS NULL OR "capacity" BETWEEN 1 AND 10000);
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_period" CHECK ("endDate" >= "startDate" AND "durationMinutes" BETWEEN 1 AND 1439);
ALTER TABLE "ClassResourcePlan" ADD CONSTRAINT "ClassResourcePlan_source" CHECK (NOT ("slotId" IS NOT NULL AND "eventId" IS NOT NULL));
ALTER TABLE "WorkflowPreference" ADD CONSTRAINT "WorkflowPreference_kind" CHECK ("kind" IN ('FAVORITES','NOTES','IMPORT_ATTENDANCE','IMPORT_PAYMENT','IMPORT_BANK'));
