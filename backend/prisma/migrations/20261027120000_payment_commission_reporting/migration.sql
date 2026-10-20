ALTER TABLE "FeeCheckout" ADD COLUMN "financeSnapshot" JSONB;
ALTER TABLE "FeeMandate" ADD COLUMN "requestedFeeCents" INTEGER;
