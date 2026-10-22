-- CreateEnum
CREATE TYPE "StockMaintenanceStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Dojo" ADD COLUMN     "examTheoryEnabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ExamCall" ADD COLUMN     "theoryDeadline" TIMESTAMP(3),
ADD COLUMN     "theoryRequired" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ExamTheoryQuestionnaire" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "content" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamTheoryQuestionnaire_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamTheoryAssignment" (
    "id" TEXT NOT NULL,
    "callId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExamTheoryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamTheoryAttempt" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "answers" JSONB NOT NULL,
    "score" INTEGER,
    "passed" BOOLEAN,
    "startedById" TEXT NOT NULL,
    "submittedById" TEXT,
    "supervised" BOOLEAN NOT NULL DEFAULT false,
    "submittedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamTheoryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMaintenance" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "StockMaintenanceStatus" NOT NULL DEFAULT 'OPEN',
    "assignedToId" TEXT,
    "reviewDate" DATE,
    "costClp" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StockMaintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockMaintenanceHistory" (
    "id" TEXT NOT NULL,
    "maintenanceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "changes" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMaintenanceHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilySurvey" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "questions" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "closesOn" DATE,
    "publishedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FamilySurvey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilySurveyResponse" (
    "id" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "actorId" TEXT,
    "answers" JSONB NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilySurveyResponse_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamTheoryQuestionnaire_dojoId_gradeId_createdAt_idx" ON "ExamTheoryQuestionnaire"("dojoId", "gradeId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamTheoryQuestionnaire_dojoId_gradeId_version_key" ON "ExamTheoryQuestionnaire"("dojoId", "gradeId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ExamTheoryAssignment_callId_key" ON "ExamTheoryAssignment"("callId");

-- CreateIndex
CREATE INDEX "ExamTheoryAssignment_dojoId_studentId_idx" ON "ExamTheoryAssignment"("dojoId", "studentId");

-- CreateIndex
CREATE INDEX "ExamTheoryAttempt_assignmentId_submittedAt_idx" ON "ExamTheoryAttempt"("assignmentId", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamTheoryAttempt_assignmentId_number_key" ON "ExamTheoryAttempt"("assignmentId", "number");

-- CreateIndex
CREATE INDEX "StockMaintenance_dojoId_status_updatedAt_idx" ON "StockMaintenance"("dojoId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "StockMaintenance_itemId_createdAt_idx" ON "StockMaintenance"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "StockMaintenanceHistory_maintenanceId_createdAt_idx" ON "StockMaintenanceHistory"("maintenanceId", "createdAt");

-- CreateIndex
CREATE INDEX "FamilySurvey_dojoId_status_createdAt_idx" ON "FamilySurvey"("dojoId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "FamilySurveyResponse_actorId_submittedAt_idx" ON "FamilySurveyResponse"("actorId", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "FamilySurveyResponse_surveyId_actorId_key" ON "FamilySurveyResponse"("surveyId", "actorId");

-- AddForeignKey
ALTER TABLE "ExamTheoryQuestionnaire" ADD CONSTRAINT "ExamTheoryQuestionnaire_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamTheoryAssignment" ADD CONSTRAINT "ExamTheoryAssignment_callId_fkey" FOREIGN KEY ("callId") REFERENCES "ExamCall"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamTheoryAttempt" ADD CONSTRAINT "ExamTheoryAttempt_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "ExamTheoryAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMaintenance" ADD CONSTRAINT "StockMaintenance_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMaintenance" ADD CONSTRAINT "StockMaintenance_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "StockItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockMaintenanceHistory" ADD CONSTRAINT "StockMaintenanceHistory_maintenanceId_fkey" FOREIGN KEY ("maintenanceId") REFERENCES "StockMaintenance"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilySurvey" ADD CONSTRAINT "FamilySurvey_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilySurvey" ADD CONSTRAINT "FamilySurvey_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilySurveyResponse" ADD CONSTRAINT "FamilySurveyResponse_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "FamilySurvey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilySurveyResponse" ADD CONSTRAINT "FamilySurveyResponse_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep invalid financial, attempt and survey states out of the new records.
ALTER TABLE "StockMaintenance" ADD CONSTRAINT "StockMaintenance_costClp_check" CHECK ("costClp" >= 0);
ALTER TABLE "ExamTheoryQuestionnaire" ADD CONSTRAINT "ExamTheoryQuestionnaire_version_check" CHECK ("version" > 0);
ALTER TABLE "ExamTheoryAttempt" ADD CONSTRAINT "ExamTheoryAttempt_number_check" CHECK ("number" > 0);
ALTER TABLE "ExamTheoryAttempt" ADD CONSTRAINT "ExamTheoryAttempt_score_check" CHECK ("score" IS NULL OR ("score" >= 0 AND "score" <= 100));
ALTER TABLE "FamilySurvey" ADD CONSTRAINT "FamilySurvey_status_check" CHECK ("status" IN ('DRAFT', 'PUBLISHED', 'CLOSED', 'ARCHIVED'));
