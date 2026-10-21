-- AlterTable
ALTER TABLE "EnrollmentRequest" ADD COLUMN     "trialReservedAt" TIMESTAMP(3),
ADD COLUMN     "trialSlotId" TEXT;

-- CreateTable
CREATE TABLE "EnrollmentDocument" (
    "withdrawnAt" TIMESTAMP(3),
    "id" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnrollmentDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrainingCycle" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrainingCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CycleSession" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "focus" TEXT NOT NULL,
    "planId" TEXT,
    "completedAt" TIMESTAMP(3),
    "note" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CycleSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockItem" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "archivedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockLoan" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "returned" INTEGER NOT NULL DEFAULT 0,
    "dueDate" DATE NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockLoan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "loanId" TEXT,
    "actorId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BudgetLine" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "category" TEXT NOT NULL,
    "plannedCents" INTEGER NOT NULL,
    "note" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CalendarSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CalendarSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementPreference" (
    "dojoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emailOn" BOOLEAN NOT NULL DEFAULT false,
    "pushOn" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AnnouncementPreference_pkey" PRIMARY KEY ("dojoId","userId")
);

-- CreateTable
CREATE TABLE "AnnouncementDispatch" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "requestedById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EnrollmentDocument_enrollmentId_createdAt_idx" ON "EnrollmentDocument"("enrollmentId", "createdAt");

-- CreateIndex
CREATE INDEX "TrainingCycle_dojoId_startDate_idx" ON "TrainingCycle"("dojoId", "startDate");

-- CreateIndex
CREATE UNIQUE INDEX "CycleSession_cycleId_date_slotId_key" ON "CycleSession"("cycleId", "date", "slotId");

-- CreateIndex
CREATE INDEX "StockItem_dojoId_archivedAt_idx" ON "StockItem"("dojoId", "archivedAt");

-- CreateIndex
CREATE INDEX "StockLoan_itemId_createdAt_idx" ON "StockLoan"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMovement_itemId_createdAt_idx" ON "StockMovement"("itemId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetLine_dojoId_month_kind_category_key" ON "BudgetLine"("dojoId", "month", "kind", "category");

-- CreateIndex
CREATE UNIQUE INDEX "CalendarSubscription_tokenHash_key" ON "CalendarSubscription"("tokenHash");

-- CreateIndex
CREATE INDEX "CalendarSubscription_userId_revokedAt_idx" ON "CalendarSubscription"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "AnnouncementDispatch_status_createdAt_idx" ON "AnnouncementDispatch"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnnouncementDispatch_announcementId_userId_channel_key" ON "AnnouncementDispatch"("announcementId", "userId", "channel");

-- AddForeignKey
ALTER TABLE "EnrollmentDocument" ADD CONSTRAINT "EnrollmentDocument_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "EnrollmentRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrainingCycle" ADD CONSTRAINT "TrainingCycle_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CycleSession" ADD CONSTRAINT "CycleSession_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "TrainingCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockLoan" ADD CONSTRAINT "StockLoan_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CalendarSubscription" ADD CONSTRAINT "CalendarSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementPreference" ADD CONSTRAINT "AnnouncementPreference_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementPreference" ADD CONSTRAINT "AnnouncementPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementDispatch" ADD CONSTRAINT "AnnouncementDispatch_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "SchoolAnnouncement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementDispatch" ADD CONSTRAINT "AnnouncementDispatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "EnrollmentDocument" ADD CONSTRAINT "EnrollmentDocument_status_check" CHECK ("status" IN ('PENDING','ACCEPTED','REUPLOAD'));
ALTER TABLE "EnrollmentDocument" ADD CONSTRAINT "EnrollmentDocument_size_check" CHECK ("size" > 0 AND "size" <= 3145728);
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_quantity_check" CHECK ("quantity" >= 0);
ALTER TABLE "StockLoan" ADD CONSTRAINT "StockLoan_quantity_check" CHECK ("quantity" > 0 AND "returned" >= 0 AND "returned" <= "quantity");
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_kind_check" CHECK ("kind" IN ('INITIAL','ADJUST','LOAN','RETURN'));
ALTER TABLE "BudgetLine" ADD CONSTRAINT "BudgetLine_amount_check" CHECK ("plannedCents" >= 0);
ALTER TABLE "AnnouncementDispatch" ADD CONSTRAINT "AnnouncementDispatch_channel_check" CHECK ("channel" IN ('EMAIL','PUSH'));
ALTER TABLE "AnnouncementDispatch" ADD CONSTRAINT "AnnouncementDispatch_status_check" CHECK ("status" IN ('PENDING','SENDING','SENT','FAILED','SKIPPED'));
ALTER TABLE "AnnouncementDispatch" ADD CONSTRAINT "AnnouncementDispatch_attempts_check" CHECK ("attempts" >= 0 AND "attempts" <= 5);
CREATE INDEX "EnrollmentRequest_trialSlotId_trialDate_idx" ON "EnrollmentRequest"("trialSlotId", "trialDate");
