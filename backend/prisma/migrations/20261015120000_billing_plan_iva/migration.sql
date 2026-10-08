-- Published prices include 19% IVA, rounded up to the next amount ending in 900.
UPDATE "BillingPlan" SET "priceCents" = 24900 WHERE "slug" = 'escuela' AND "priceCents" = 20900;
UPDATE "BillingPlan" SET "priceCents" = 41900 WHERE "slug" = 'honbu' AND "priceCents" = 34900;
