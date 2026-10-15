ALTER TABLE "AbsenceNotice" ADD COLUMN "makeupQueuedAt" TIMESTAMP(3);
UPDATE "AbsenceNotice" SET "makeupQueuedAt" = "updatedAt" WHERE "makeupStatus" IN ('WAITLISTED', 'CONFIRMED');
CREATE TABLE "ClassRequestSubmission" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL,
  "dojoId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "noticeId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClassRequestSubmission_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ClassRequestSubmission_noticeId_fkey" FOREIGN KEY ("noticeId") REFERENCES "AbsenceNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ClassRequestSubmission_noticeId_idx" ON "ClassRequestSubmission"("noticeId");
