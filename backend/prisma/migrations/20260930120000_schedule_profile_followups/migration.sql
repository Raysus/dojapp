-- DropIndex
DROP INDEX "Attendance_dojoId_userId_date_key";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "birthDate" DATE,
ADD COLUMN     "phone" TEXT;

-- AlterTable
ALTER TABLE "DojoMembership" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Existing members: enrollment is the first grade record or attendance in that dojo.
UPDATE "DojoMembership" m
SET "createdAt" = COALESCE(
  LEAST(
    (SELECT MIN(g."promotedAt") FROM "GradePromotion" g WHERE g."userId" = m."userId" AND g."dojoId" = m."dojoId"),
    (SELECT MIN(a."date") FROM "Attendance" a WHERE a."userId" = m."userId" AND a."dojoId" = m."dojoId")
  ),
  TIMESTAMP '2026-01-01 00:00:00'
);

-- AlterTable
ALTER TABLE "Attendance" ADD COLUMN     "slotId" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "ClassSlot" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT,
    "name" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentProfile" (
    "userId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "emergencyName" TEXT,
    "emergencyPhone" TEXT,
    "medicalNotes" TEXT,
    "privateNotes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("userId","dojoId")
);

-- CreateTable
CREATE TABLE "StudentFollowUp" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "contactedById" TEXT NOT NULL,
    "contactedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "StudentFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassSlot_dojoId_weekday_idx" ON "ClassSlot"("dojoId", "weekday");

-- CreateIndex
CREATE INDEX "StudentFollowUp_dojoId_userId_contactedAt_idx" ON "StudentFollowUp"("dojoId", "userId", "contactedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_dojoId_userId_date_slotId_key" ON "Attendance"("dojoId", "userId", "date", "slotId");

-- AddForeignKey
ALTER TABLE "ClassSlot" ADD CONSTRAINT "ClassSlot_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFollowUp" ADD CONSTRAINT "StudentFollowUp_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFollowUp" ADD CONSTRAINT "StudentFollowUp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentFollowUp" ADD CONSTRAINT "StudentFollowUp_contactedById_fkey" FOREIGN KEY ("contactedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
