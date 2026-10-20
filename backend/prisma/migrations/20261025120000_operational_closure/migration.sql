ALTER TABLE "FeeCheckout" ADD COLUMN "groupId" TEXT, ADD COLUMN "groupTotalCents" INTEGER, ADD COLUMN "reconciledAt" TIMESTAMP(3);
CREATE INDEX "FeeCheckout_groupId_idx" ON "FeeCheckout"("groupId");
ALTER TABLE "StudentFamilyReport" ADD COLUMN "noticePending" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "noticeVersion" INTEGER NOT NULL DEFAULT 0;
