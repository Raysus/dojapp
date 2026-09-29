-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'GUARDIAN';

-- CreateTable
CREATE TABLE "GuardianLink" (
    "id" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "relation" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuardianLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonPlan" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "focus" TEXT,
    "blocks" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassPlanDay" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL DEFAULT '',
    "date" DATE NOT NULL,
    "planId" TEXT NOT NULL,

    CONSTRAINT "ClassPlanDay_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GuardianLink_studentId_dojoId_idx" ON "GuardianLink"("studentId", "dojoId");

-- CreateIndex
CREATE UNIQUE INDEX "GuardianLink_guardianId_studentId_dojoId_key" ON "GuardianLink"("guardianId", "studentId", "dojoId");

-- CreateIndex
CREATE INDEX "LessonPlan_dojoId_archivedAt_idx" ON "LessonPlan"("dojoId", "archivedAt");

-- CreateIndex
CREATE INDEX "ClassPlanDay_planId_idx" ON "ClassPlanDay"("planId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassPlanDay_dojoId_slotId_date_key" ON "ClassPlanDay"("dojoId", "slotId", "date");

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuardianLink" ADD CONSTRAINT "GuardianLink_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPlanDay" ADD CONSTRAINT "ClassPlanDay_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassPlanDay" ADD CONSTRAINT "ClassPlanDay_planId_fkey" FOREIGN KEY ("planId") REFERENCES "LessonPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

