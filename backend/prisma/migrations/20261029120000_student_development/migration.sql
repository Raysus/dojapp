-- CreateTable
CREATE TABLE "PickupAuthorization" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "guardianLinkId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "relationship" TEXT NOT NULL,
    "validUntil" DATE NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PickupAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupCollection" (
    "id" TEXT NOT NULL,
    "authorizationId" TEXT NOT NULL,
    "recordedById" TEXT NOT NULL,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "PickupCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningGoal" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "dueDate" DATE,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningGoalReview" (
    "id" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearningGoalReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExamReadiness" (
    "gradeSince" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "checks" JSONB NOT NULL,
    "note" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT NOT NULL,

    CONSTRAINT "ExamReadiness_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PickupAuthorization_dojoId_studentId_createdAt_idx" ON "PickupAuthorization"("dojoId", "studentId", "createdAt");

-- CreateIndex
CREATE INDEX "PickupCollection_authorizationId_collectedAt_idx" ON "PickupCollection"("authorizationId", "collectedAt");

-- CreateIndex
CREATE INDEX "LearningGoal_dojoId_studentId_createdAt_idx" ON "LearningGoal"("dojoId", "studentId", "createdAt");

-- CreateIndex
CREATE INDEX "LearningGoalReview_goalId_createdAt_idx" ON "LearningGoalReview"("goalId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamReadiness_dojoId_studentId_gradeId_key" ON "ExamReadiness"("dojoId", "studentId", "gradeId");

-- AddForeignKey
ALTER TABLE "PickupAuthorization" ADD CONSTRAINT "PickupAuthorization_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupAuthorization" ADD CONSTRAINT "PickupAuthorization_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupCollection" ADD CONSTRAINT "PickupCollection_authorizationId_fkey" FOREIGN KEY ("authorizationId") REFERENCES "PickupAuthorization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningGoal" ADD CONSTRAINT "LearningGoal_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningGoal" ADD CONSTRAINT "LearningGoal_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningGoalReview" ADD CONSTRAINT "LearningGoalReview_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "LearningGoal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamReadiness" ADD CONSTRAINT "ExamReadiness_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamReadiness" ADD CONSTRAINT "ExamReadiness_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "LearningGoal" ADD CONSTRAINT "LearningGoal_status_check" CHECK ("status" IN ('ACTIVE','ACHIEVED','PAUSED'));
ALTER TABLE "LearningGoalReview" ADD CONSTRAINT "LearningGoalReview_status_check" CHECK ("status" IN ('ACTIVE','ACHIEVED','PAUSED'));
ALTER TABLE "ExamReadiness" ADD CONSTRAINT "ExamReadiness_checks_array_check" CHECK (jsonb_typeof("checks") = 'array');
