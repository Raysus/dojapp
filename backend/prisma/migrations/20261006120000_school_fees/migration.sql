-- CreateEnum
CREATE TYPE "FeeAgreementMode" AS ENUM ('PERCENT_OFF', 'AMOUNT_OFF', 'FIXED_PRICE');

-- AlterTable
ALTER TABLE "Dojo" ADD COLUMN     "feeAutoDues" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "feeDueDay" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "feeDuesFrom" TEXT;

-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN     "period" TEXT,
ADD COLUMN     "studentId" TEXT;

-- CreateTable
CREATE TABLE "FeePlan" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "amountCents" INTEGER NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeePlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeeAgreement" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "mode" "FeeAgreementMode" NOT NULL,
    "value" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentFee" (
    "userId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "planId" TEXT,
    "agreementId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentFee_pkey" PRIMARY KEY ("userId","dojoId")
);

-- CreateIndex
CREATE INDEX "FeePlan_dojoId_idx" ON "FeePlan"("dojoId");

-- CreateIndex
CREATE INDEX "FeeAgreement_dojoId_idx" ON "FeeAgreement"("dojoId");

-- CreateIndex
CREATE INDEX "LedgerEntry_studentId_period_idx" ON "LedgerEntry"("studentId", "period");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_dojoId_studentId_period_key" ON "LedgerEntry"("dojoId", "studentId", "period");

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeePlan" ADD CONSTRAINT "FeePlan_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeAgreement" ADD CONSTRAINT "FeeAgreement_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFee" ADD CONSTRAINT "StudentFee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFee" ADD CONSTRAINT "StudentFee_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFee" ADD CONSTRAINT "StudentFee_planId_fkey" FOREIGN KEY ("planId") REFERENCES "FeePlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFee" ADD CONSTRAINT "StudentFee_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "FeeAgreement"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Plan features mention monthly fees
UPDATE "BillingPlan" SET
  "features" = (
    SELECT jsonb_agg(
      CASE f
        WHEN 'Caja: ingresos, gastos y vencimientos' THEN 'Caja y mensualidades con planes y convenios'
        ELSE f
      END
      ORDER BY ord
    )
    FROM jsonb_array_elements_text("features") WITH ORDINALITY AS t(f, ord)
  )
WHERE "features" IS NOT NULL AND jsonb_typeof("features") = 'array';
