-- CreateEnum
CREATE TYPE "SchoolFunctionKind" AS ENUM ('COORDINATOR', 'AUDITOR', 'TOURNAMENT_JUDGE');

-- CreateEnum
CREATE TYPE "StudentContinuityKind" AS ENUM ('PAUSE', 'WITHDRAWAL', 'RETURN');

-- CreateEnum
CREATE TYPE "RecordImportKind" AS ENUM ('HISTORY_ATTENDANCE', 'HISTORY_PAYMENT', 'BANK');

-- AlterTable
ALTER TABLE "FamilySurvey" ADD COLUMN     "noticeChannels" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "notifyOnPublish" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reminderDaysBefore" INTEGER;

-- CreateTable
CREATE TABLE "SchoolFunctionGrant" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "SchoolFunctionKind" NOT NULL,
    "scopeKey" TEXT NOT NULL DEFAULT '',
    "tournamentId" TEXT,
    "tatami" TEXT,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "revokedAt" TIMESTAMP(3),
    "version" UUID NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolFunctionGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SurveyNoticeDispatch" (
    "id" TEXT NOT NULL,
    "surveyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SurveyNoticeDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamTheoryQuestionBank" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "gradeId" TEXT,
    "text" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "correctIndex" INTEGER NOT NULL,
    "version" UUID NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamTheoryQuestionBank_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentContinuityRecord" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "version" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentContinuityRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentContinuityEvent" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "kind" "StudentContinuityKind" NOT NULL,
    "sequence" INTEGER NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "reason" TEXT NOT NULL,
    "requestId" UUID NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "cancelledFrom" DATE,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentContinuityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordImportBatch" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "kind" "RecordImportKind" NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecordImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecordImportRow" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "kind" "RecordImportKind" NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,

    CONSTRAINT "RecordImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolQuickRecord" (
    "id" UUID NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "actorId" TEXT,
    "kind" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "slotId" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolQuickRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SchoolFunctionGrant_userId_revokedAt_startDate_endDate_idx" ON "SchoolFunctionGrant"("userId", "revokedAt", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "SchoolFunctionGrant_dojoId_kind_revokedAt_idx" ON "SchoolFunctionGrant"("dojoId", "kind", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolFunctionGrant_dojoId_userId_kind_scopeKey_key" ON "SchoolFunctionGrant"("dojoId", "userId", "kind", "scopeKey");

-- CreateIndex
CREATE INDEX "SurveyNoticeDispatch_status_nextAttemptAt_idx" ON "SurveyNoticeDispatch"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "SurveyNoticeDispatch_surveyId_userId_kind_channel_key" ON "SurveyNoticeDispatch"("surveyId", "userId", "kind", "channel");

-- CreateIndex
CREATE INDEX "ExamTheoryQuestionBank_dojoId_gradeId_archivedAt_idx" ON "ExamTheoryQuestionBank"("dojoId", "gradeId", "archivedAt");

-- CreateIndex
CREATE INDEX "StudentContinuityRecord_dojoId_idx" ON "StudentContinuityRecord"("dojoId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentContinuityRecord_dojoId_studentId_key" ON "StudentContinuityRecord"("dojoId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentContinuityEvent_requestId_key" ON "StudentContinuityEvent"("requestId");

-- CreateIndex
CREATE INDEX "StudentContinuityEvent_recordId_startDate_createdAt_idx" ON "StudentContinuityEvent"("recordId", "startDate", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudentContinuityEvent_recordId_sequence_key" ON "StudentContinuityEvent"("recordId", "sequence");

-- CreateIndex
CREATE INDEX "RecordImportBatch_dojoId_createdAt_idx" ON "RecordImportBatch"("dojoId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecordImportBatch_dojoId_kind_fingerprint_key" ON "RecordImportBatch"("dojoId", "kind", "fingerprint");

-- CreateIndex
CREATE INDEX "RecordImportRow_batchId_idx" ON "RecordImportRow"("batchId");

-- CreateIndex
CREATE UNIQUE INDEX "RecordImportRow_dojoId_kind_fingerprint_key" ON "RecordImportRow"("dojoId", "kind", "fingerprint");

-- CreateIndex
CREATE INDEX "SchoolQuickRecord_dojoId_studentId_createdAt_idx" ON "SchoolQuickRecord"("dojoId", "studentId", "createdAt");

-- AddForeignKey
ALTER TABLE "SchoolFunctionGrant" ADD CONSTRAINT "SchoolFunctionGrant_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolFunctionGrant" ADD CONSTRAINT "SchoolFunctionGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolFunctionGrant" ADD CONSTRAINT "SchoolFunctionGrant_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolFunctionGrant" ADD CONSTRAINT "SchoolFunctionGrant_tournamentId_fkey" FOREIGN KEY ("tournamentId") REFERENCES "Tournament"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyNoticeDispatch" ADD CONSTRAINT "SurveyNoticeDispatch_surveyId_fkey" FOREIGN KEY ("surveyId") REFERENCES "FamilySurvey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SurveyNoticeDispatch" ADD CONSTRAINT "SurveyNoticeDispatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamTheoryQuestionBank" ADD CONSTRAINT "ExamTheoryQuestionBank_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamTheoryQuestionBank" ADD CONSTRAINT "ExamTheoryQuestionBank_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentContinuityRecord" ADD CONSTRAINT "StudentContinuityRecord_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentContinuityRecord" ADD CONSTRAINT "StudentContinuityRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentContinuityEvent" ADD CONSTRAINT "StudentContinuityEvent_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "StudentContinuityRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentContinuityEvent" ADD CONSTRAINT "StudentContinuityEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordImportBatch" ADD CONSTRAINT "RecordImportBatch_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecordImportRow" ADD CONSTRAINT "RecordImportRow_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "RecordImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolQuickRecord" ADD CONSTRAINT "SchoolQuickRecord_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolQuickRecord" ADD CONSTRAINT "SchoolQuickRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolQuickRecord" ADD CONSTRAINT "SchoolQuickRecord_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Constrain the new operations without changing any existing role or consent.
ALTER TABLE "SchoolFunctionGrant" ADD CONSTRAINT "SchoolFunctionGrant_valid_scope" CHECK (
  ("endDate" IS NULL OR "endDate" >= "startDate") AND
  (("kind" = 'TOURNAMENT_JUDGE' AND "tournamentId" IS NOT NULL AND "scopeKey" = "tournamentId" AND "endDate" IS NOT NULL)
   OR ("kind" <> 'TOURNAMENT_JUDGE' AND "tournamentId" IS NULL AND "scopeKey" = '' AND "tatami" IS NULL))
);
ALTER TABLE "StudentContinuityEvent" ADD CONSTRAINT "StudentContinuityEvent_valid_dates" CHECK (
  "sequence" > 0 AND length(trim("reason")) BETWEEN 3 AND 500 AND
  (("kind" = 'PAUSE' AND "endDate" IS NOT NULL AND "endDate" >= "startDate") OR ("kind" <> 'PAUSE' AND "endDate" IS NULL)) AND
  ("cancelledFrom" IS NULL OR "kind" = 'PAUSE')
);
ALTER TABLE "SchoolQuickRecord" ADD CONSTRAINT "SchoolQuickRecord_valid_content" CHECK ("kind" IN ('OBSERVATION','JUSTIFICATION') AND length(trim("note")) BETWEEN 3 AND 500);
ALTER TABLE "FamilySurvey" ADD CONSTRAINT "FamilySurvey_valid_notices" CHECK (("reminderDaysBefore" IS NULL OR "reminderDaysBefore" IN (1,2,3,7)) AND "noticeChannels" <@ ARRAY['EMAIL','PUSH']::TEXT[]);
ALTER TABLE "SurveyNoticeDispatch" ADD CONSTRAINT "SurveyNoticeDispatch_valid_state" CHECK ("kind" IN ('PUBLISHED','REMINDER') AND "channel" IN ('EMAIL','PUSH') AND "status" IN ('PENDING','SENDING','SENT','SKIPPED','FAILED') AND "attempts" >= 0);
ALTER TABLE "ExamTheoryQuestionBank" ADD CONSTRAINT "ExamTheoryQuestionBank_valid_options" CHECK (jsonb_typeof("options") = 'array' AND jsonb_array_length("options") BETWEEN 2 AND 6 AND "correctIndex" >= 0 AND "correctIndex" < jsonb_array_length("options"));
