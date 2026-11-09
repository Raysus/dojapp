BEGIN;

ALTER TABLE "DojoSubscription" ADD COLUMN "agreedAmountCents" INTEGER;
ALTER TABLE "BillingCheckout" ADD COLUMN "activatedAt" TIMESTAMP(3);

UPDATE "DojoSubscription" AS subscription
SET "agreedAmountCents" = checkout."amountCents"
FROM "BillingCheckout" AS checkout
WHERE subscription."provider" = 'MERCADOPAGO'
  AND subscription."externalId" = checkout."externalId"
  AND subscription."dojoId" = checkout."dojoId"
  AND checkout."amountCents" > 0;

UPDATE "BillingCheckout" AS checkout
SET "activatedAt" = checkout."updatedAt"
WHERE checkout."status" = 'AUTHORIZED'
  AND (
    EXISTS (
      SELECT 1 FROM "DojoSubscription" AS subscription
      WHERE subscription."externalId" = checkout."externalId"
        AND subscription."dojoId" = checkout."dojoId"
    )
    OR EXISTS (
      SELECT 1 FROM "BillingCharge" AS charge
      WHERE charge."preapprovalId" = checkout."externalId"
        AND charge."dojoId" = checkout."dojoId"
        AND charge."paymentStatus" = 'approved'
    )
  );

UPDATE "BillingPlan"
SET "priceCents" = 32900
WHERE "slug" = 'honbu' AND "priceCents" = 41900;

COMMIT;
