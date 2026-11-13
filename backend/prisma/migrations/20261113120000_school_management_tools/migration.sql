-- CreateEnum
CREATE TYPE "SchoolReportCadence" AS ENUM ('WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "ClassIncidentCategory" AS ENUM ('SAFETY', 'CONDUCT', 'FACILITIES', 'OTHER');

-- CreateTable
CREATE TABLE "SchoolPassBatch" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolPassBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolReportSchedule" (
    "dojoId" TEXT NOT NULL,
    "cadence" "SchoolReportCadence" NOT NULL,
    "nextFrom" DATE NOT NULL,
    "nextDueOn" DATE NOT NULL,

    CONSTRAINT "SchoolReportSchedule_pkey" PRIMARY KEY ("dojoId","cadence")
);

-- CreateTable
CREATE TABLE "SchoolScheduledReport" (
    "dojoId" TEXT NOT NULL,
    "cadence" "SchoolReportCadence" NOT NULL,
    "from" DATE NOT NULL,
    "until" DATE NOT NULL,
    "present" INTEGER NOT NULL,
    "absent" INTEGER NOT NULL,
    "closedClasses" INTEGER NOT NULL,
    "applications" INTEGER NOT NULL,
    "enrollments" INTEGER NOT NULL,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolScheduledReport_pkey" PRIMARY KEY ("dojoId","cadence","from")
);

-- CreateTable
CREATE TABLE "ClassIncident" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "occurredOn" DATE NOT NULL,
    "slotId" TEXT,
    "className" TEXT,
    "category" "ClassIncidentCategory" NOT NULL,
    "facts" TEXT NOT NULL,
    "actionTaken" TEXT NOT NULL,
    "followUp" TEXT NOT NULL,
    "nextReviewOn" DATE,
    "version" INTEGER NOT NULL DEFAULT 1,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassIncident_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SchoolPassBatch_dojoId_idx" ON "SchoolPassBatch"("dojoId");

-- CreateIndex
CREATE INDEX "SchoolReportSchedule_nextDueOn_idx" ON "SchoolReportSchedule"("nextDueOn");

-- CreateIndex
CREATE INDEX "SchoolScheduledReport_dojoId_from_idx" ON "SchoolScheduledReport"("dojoId", "from");

-- CreateIndex
CREATE INDEX "ClassIncident_dojoId_occurredOn_id_idx" ON "ClassIncident"("dojoId", "occurredOn", "id");

-- CreateIndex
CREATE INDEX "ClassIncident_closedAt_idx" ON "ClassIncident"("closedAt");

-- AddForeignKey
ALTER TABLE "SchoolPassBatch" ADD CONSTRAINT "SchoolPassBatch_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolReportSchedule" ADD CONSTRAINT "SchoolReportSchedule_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolScheduledReport" ADD CONSTRAINT "SchoolScheduledReport_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassIncident" ADD CONSTRAINT "ClassIncident_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
