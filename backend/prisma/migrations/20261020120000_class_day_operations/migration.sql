ALTER TABLE "AbsenceNotice" ADD COLUMN "makeupNoticeVersion" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "MakeupNotification" (
 "id" TEXT NOT NULL, "noticeId" TEXT NOT NULL, "state" "MakeupStatus" NOT NULL, "version" INTEGER NOT NULL,
 "makeupDate" DATE NOT NULL, "makeupSlotId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "attempts" INTEGER NOT NULL DEFAULT 0, "processedAt" TIMESTAMP(3),
 CONSTRAINT "MakeupNotification_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "MakeupNotification_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "AbsenceNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "MakeupNotification_processedAt_nextAttemptAt_idx" ON "MakeupNotification"("processedAt", "nextAttemptAt");
CREATE INDEX "MakeupNotification_noticeId_idx" ON "MakeupNotification"("noticeId");
CREATE TABLE "ClassClosure" (
 "id" TEXT NOT NULL, "dojoId" TEXT NOT NULL, "slotId" TEXT NOT NULL DEFAULT '', "date" DATE NOT NULL,
 "worked" TEXT NOT NULL, "nextClass" TEXT NOT NULL, "notes" TEXT NOT NULL, "summary" JSONB NOT NULL,
 "planTitle" TEXT, "version" INTEGER NOT NULL DEFAULT 1, "requestId" TEXT NOT NULL,
 "payloadHash" TEXT NOT NULL, "closedById" TEXT, "closedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ClassClosure_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "ClassClosure_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ClassClosure_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ClassClosure_dojoId_slotId_date_key" ON "ClassClosure"("dojoId", "slotId", "date");
