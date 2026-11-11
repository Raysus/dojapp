-- AlterTable
ALTER TABLE "EnrollmentRequest" ADD COLUMN     "firstTrialReservedAt" TIMESTAMP(3),
ADD COLUMN     "trialAttendance" TEXT,
ADD COLUMN     "trialAttendanceOn" DATE;

-- AlterTable
ALTER TABLE "DojoEvent" ADD COLUMN     "registrationCapacity" INTEGER,
ADD COLUMN     "registrationClosedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "BudoRecord" ADD COLUMN     "eventId" TEXT;

-- CreateTable
CREATE TABLE "EventRegistration" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "queuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attendedAt" TIMESTAMP(3),

    CONSTRAINT "EventRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassPass" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "sessions" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassPass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassPassUse" (
    "attendanceId" TEXT NOT NULL,
    "passId" TEXT NOT NULL,

    CONSTRAINT "ClassPassUse_pkey" PRIMARY KEY ("attendanceId")
);

-- CreateIndex
CREATE INDEX "EventRegistration_eventId_status_queuedAt_idx" ON "EventRegistration"("eventId", "status", "queuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistration_eventId_studentId_key" ON "EventRegistration"("eventId", "studentId");

-- CreateIndex
CREATE INDEX "ClassPass_dojoId_studentId_startsOn_endsOn_idx" ON "ClassPass"("dojoId", "studentId", "startsOn", "endsOn");

-- CreateIndex
CREATE INDEX "ClassPassUse_passId_idx" ON "ClassPassUse"("passId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_dojoId_createdAt_idx" ON "EnrollmentRequest"("dojoId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BudoRecord_eventId_userId_key" ON "BudoRecord"("eventId", "userId");

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "DojoEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPass" ADD CONSTRAINT "ClassPass_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPass" ADD CONSTRAINT "ClassPass_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPassUse" ADD CONSTRAINT "ClassPassUse_attendanceId_fkey" FOREIGN KEY ("attendanceId") REFERENCES "Attendance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPassUse" ADD CONSTRAINT "ClassPassUse_passId_fkey" FOREIGN KEY ("passId") REFERENCES "ClassPass"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudoRecord" ADD CONSTRAINT "BudoRecord_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "DojoEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Preserve every reservation still present at the time of the upgrade.
UPDATE "EnrollmentRequest" SET "firstTrialReservedAt" = "trialReservedAt"
WHERE "trialReservedAt" IS NOT NULL;

ALTER TABLE "EnrollmentRequest" ADD CONSTRAINT "EnrollmentRequest_trial_attendance_check"
CHECK (("trialAttendance" IS NULL AND "trialAttendanceOn" IS NULL)
    OR ("trialAttendance" IS NOT NULL AND "trialAttendance" IN ('ATTENDED', 'MISSED') AND "trialAttendanceOn" IS NOT NULL));
ALTER TABLE "DojoEvent" ADD CONSTRAINT "DojoEvent_registration_capacity_check"
CHECK ("registrationCapacity" BETWEEN 1 AND 500);
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_status_check"
CHECK ("status" IN ('CONFIRMED', 'WAITLISTED', 'CANCELLED') AND ("attendedAt" IS NULL OR "status" = 'CONFIRMED'));
ALTER TABLE "ClassPass" ADD CONSTRAINT "ClassPass_limits_check"
CHECK ("sessions" IN (4, 8) AND "startsOn" <= "endsOn");
