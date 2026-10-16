CREATE TYPE "FeePaymentProvider" AS ENUM ('MERCADOPAGO', 'TUU');
ALTER TABLE "FeeCheckout"
 ADD COLUMN "provider" "FeePaymentProvider" NOT NULL DEFAULT 'MERCADOPAGO',
 ADD COLUMN "checkoutUrl" TEXT,
 ADD COLUMN "testMode" BOOLEAN NOT NULL DEFAULT false,
 ADD COLUMN "tuuAccountId" TEXT,
 ADD COLUMN "tuuSecret" TEXT,
 ADD COLUMN "callbackAt" TIMESTAMP(3);
CREATE TABLE "DojoTuuAccount" (
 "dojoId" TEXT NOT NULL PRIMARY KEY,
 "accountId" TEXT NOT NULL,
 "secret" TEXT NOT NULL,
 "environment" TEXT NOT NULL DEFAULT 'production',
 "enabled" BOOLEAN NOT NULL DEFAULT false,
 "connectedById" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "DojoTuuAccount_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
