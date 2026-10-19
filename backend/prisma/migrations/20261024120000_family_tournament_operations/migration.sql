-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN     "parentChargeId" TEXT;

-- AlterTable
ALTER TABLE "Tournament" ADD COLUMN     "screenExpiresAt" TIMESTAMP(3),
ADD COLUMN     "screenHash" TEXT;

-- AlterTable
ALTER TABLE "TournamentEntry" ADD COLUMN     "screenNumber" SERIAL NOT NULL;

-- AlterTable
ALTER TABLE "TournamentMatch" ADD COLUMN     "refereeState" JSONB,
ADD COLUMN     "refereeVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "TournamentDeskEvent" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "action" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TournamentDeskEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyLedgerAdjustment" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "entryId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "paymentEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilyLedgerAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentFamilyReport" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "goals" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentFamilyReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TournamentDeskEvent_requestId_key" ON "TournamentDeskEvent"("requestId");

-- CreateIndex
CREATE INDEX "TournamentDeskEvent_matchId_createdAt_idx" ON "TournamentDeskEvent"("matchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyLedgerAdjustment_paymentEntryId_key" ON "FamilyLedgerAdjustment"("paymentEntryId");

-- CreateIndex
CREATE INDEX "FamilyLedgerAdjustment_guardianId_createdAt_idx" ON "FamilyLedgerAdjustment"("guardianId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyLedgerAdjustment_requestId_entryId_key" ON "FamilyLedgerAdjustment"("requestId", "entryId");

-- CreateIndex
CREATE INDEX "StudentFamilyReport_studentId_dojoId_publishedAt_idx" ON "StudentFamilyReport"("studentId", "dojoId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudentFamilyReport_dojoId_studentId_period_key" ON "StudentFamilyReport"("dojoId", "studentId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "Tournament_screenHash_key" ON "Tournament"("screenHash");

-- CreateIndex
CREATE UNIQUE INDEX "TournamentEntry_screenNumber_key" ON "TournamentEntry"("screenNumber");

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_parentChargeId_fkey" FOREIGN KEY ("parentChargeId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TournamentDeskEvent" ADD CONSTRAINT "TournamentDeskEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "TournamentMatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyLedgerAdjustment" ADD CONSTRAINT "FamilyLedgerAdjustment_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "LedgerEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFamilyReport" ADD CONSTRAINT "StudentFamilyReport_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFamilyReport" ADD CONSTRAINT "StudentFamilyReport_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFamilyReport" ADD CONSTRAINT "StudentFamilyReport_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

