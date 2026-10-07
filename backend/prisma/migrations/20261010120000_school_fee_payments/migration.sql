-- CreateTable
CREATE TABLE "DojoPaymentAccount" (
    "dojoId" TEXT NOT NULL,
    "provider" "PaymentProvider" NOT NULL DEFAULT 'MERCADOPAGO',
    "externalUserId" TEXT NOT NULL,
    "nickname" TEXT,
    "accessToken" TEXT NOT NULL,
    "refreshToken" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "connectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DojoPaymentAccount_pkey" PRIMARY KEY ("dojoId")
);

-- CreateTable
CREATE TABLE "FeeCheckout" (
    "id" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "entryId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "payerId" TEXT,
    "preferenceId" TEXT,
    "paymentId" TEXT,
    "paymentStatus" TEXT,
    "amountCents" INTEGER NOT NULL,
    "feeCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeeCheckout_paymentId_key" ON "FeeCheckout"("paymentId");

-- CreateIndex
CREATE INDEX "FeeCheckout_entryId_idx" ON "FeeCheckout"("entryId");

-- CreateIndex
CREATE INDEX "FeeCheckout_dojoId_createdAt_idx" ON "FeeCheckout"("dojoId", "createdAt");

-- AddForeignKey
ALTER TABLE "DojoPaymentAccount" ADD CONSTRAINT "DojoPaymentAccount_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DojoPaymentAccount" ADD CONSTRAINT "DojoPaymentAccount_connectedById_fkey" FOREIGN KEY ("connectedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeCheckout" ADD CONSTRAINT "FeeCheckout_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "LedgerEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeCheckout" ADD CONSTRAINT "FeeCheckout_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeeCheckout" ADD CONSTRAINT "FeeCheckout_payerId_fkey" FOREIGN KEY ("payerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

