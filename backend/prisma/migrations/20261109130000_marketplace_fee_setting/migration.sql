CREATE TABLE "MarketplaceFeeSetting" (
    "id" TEXT NOT NULL,
    "feeBasisPoints" INTEGER NOT NULL,
    CONSTRAINT "MarketplaceFeeSetting_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MarketplaceFeeSetting_singleton" CHECK ("id" = 'default'),
    CONSTRAINT "MarketplaceFeeSetting_fee_range" CHECK ("feeBasisPoints" BETWEEN 0 AND 1999)
);
