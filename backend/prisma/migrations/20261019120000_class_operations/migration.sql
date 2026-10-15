ALTER TABLE "ClassSlot" ADD COLUMN "capacity" INTEGER,
  ADD COLUMN "waitlistStudentIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "ClassSlot" ADD CONSTRAINT "ClassSlot_capacity_positive" CHECK ("capacity" IS NULL OR "capacity" > 0);
CREATE TYPE "AbsenceReviewStatus" AS ENUM ('PENDING', 'JUSTIFIED', 'REJECTED', 'CANCELLED');
CREATE TYPE "MakeupStatus" AS ENUM ('NONE', 'REQUESTED', 'CONFIRMED', 'WAITLISTED', 'CANCELLED');
CREATE TABLE "AbsenceNotice" (
  "id" TEXT PRIMARY KEY, "dojoId" TEXT NOT NULL, "studentId" TEXT NOT NULL,
  "createdById" TEXT, "reviewedById" TEXT, "date" DATE NOT NULL, "slotId" TEXT NOT NULL DEFAULT '',
  "reason" TEXT NOT NULL, "status" "AbsenceReviewStatus" NOT NULL DEFAULT 'PENDING', "reviewNote" TEXT,
  "makeupDate" DATE, "makeupSlotId" TEXT, "makeupStatus" "MakeupStatus" NOT NULL DEFAULT 'NONE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AbsenceNotice_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AbsenceNotice_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AbsenceNotice_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "AbsenceNotice_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AbsenceNotice_dojoId_studentId_date_slotId_key" ON "AbsenceNotice"("dojoId", "studentId", "date", "slotId");
CREATE INDEX "AbsenceNotice_dojoId_date_idx" ON "AbsenceNotice"("dojoId", "date");
CREATE INDEX "AbsenceNotice_dojoId_makeupDate_makeupSlotId_makeupStatus_idx" ON "AbsenceNotice"("dojoId", "makeupDate", "makeupSlotId", "makeupStatus");
ALTER TABLE "TournamentMatch" ADD COLUMN "tatami" TEXT, ADD COLUMN "scheduledTime" TEXT,
  ADD COLUMN "durationMinutes" INTEGER NOT NULL DEFAULT 5, ADD COLUMN "operationStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "TournamentMatch" ADD CONSTRAINT "TournamentMatch_duration_positive" CHECK ("durationMinutes" BETWEEN 1 AND 120);
ALTER TABLE "TournamentMatch" ADD CONSTRAINT "TournamentMatch_operation_status" CHECK ("operationStatus" IN ('PENDING','CALLED','IN_PROGRESS','FINISHED'));
