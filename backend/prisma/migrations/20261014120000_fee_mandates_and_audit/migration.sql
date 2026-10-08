-- CreateEnum
CREATE TYPE "FeeMandateStatus" AS ENUM ('PENDING', 'AUTHORIZED', 'CANCELLED');

-- CreateTable
CREATE TABLE "FeeMandate" (
    "id" TEXT NOT NULL,
    "status" "FeeMandateStatus" NOT NULL DEFAULT 'PENDING',
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "payerId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CLP',
    "externalId" TEXT,
    "nextChargeAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeMandate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeeMandate_externalId_key" ON "FeeMandate"("externalId");

-- CreateIndex
CREATE INDEX "FeeMandate_dojoId_studentId_status_idx" ON "FeeMandate"("dojoId", "studentId", "status");

-- CreateIndex
CREATE INDEX "FeeMandate_payerId_idx" ON "FeeMandate"("payerId");

-- CreateIndex
CREATE INDEX "AuditEvent_dojoId_createdAt_idx" ON "AuditEvent"("dojoId", "createdAt");

-- AddForeignKey
ALTER TABLE "FeeMandate" ADD CONSTRAINT "FeeMandate_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeMandate" ADD CONSTRAINT "FeeMandate_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeMandate" ADD CONSTRAINT "FeeMandate_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
