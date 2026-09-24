CREATE TYPE "LedgerKind" AS ENUM ('INCOME', 'EXPENSE');
CREATE TYPE "LedgerStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED');

CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "status" "LedgerStatus" NOT NULL DEFAULT 'PENDING',
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "note" TEXT,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'CLP',
    "occurredOn" DATE NOT NULL,
    "dueOn" DATE,
    "paidOn" DATE,
    "dojoId" TEXT NOT NULL,
    "organizationId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LedgerEntry_dojoId_occurredOn_idx" ON "LedgerEntry"("dojoId", "occurredOn");
CREATE INDEX "LedgerEntry_dojoId_status_dueOn_idx" ON "LedgerEntry"("dojoId", "status", "dueOn");
CREATE INDEX "LedgerEntry_organizationId_occurredOn_idx" ON "LedgerEntry"("organizationId", "occurredOn");

ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
