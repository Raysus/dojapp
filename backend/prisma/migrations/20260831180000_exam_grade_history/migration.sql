-- AlterEnum (transaction-safe)
CREATE TYPE "ExamCallStatus_new" AS ENUM ('PENDING', 'CANCELLED', 'PASSED', 'FAILED', 'DEFERRED');
ALTER TABLE "ExamCall" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "ExamCall" ALTER COLUMN "status" TYPE "ExamCallStatus_new" USING ("status"::text::"ExamCallStatus_new");
ALTER TYPE "ExamCallStatus" RENAME TO "ExamCallStatus_old";
ALTER TYPE "ExamCallStatus_new" RENAME TO "ExamCallStatus";
DROP TYPE "ExamCallStatus_old";
ALTER TABLE "ExamCall" ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- AlterTable Attendance
ALTER TABLE "Attendance" ADD COLUMN "late" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Attendance" ADD COLUMN "note" TEXT;

-- AlterTable ExamCall
ALTER TABLE "ExamCall" ADD COLUMN "resolvedAt" TIMESTAMP(3);
ALTER TABLE "ExamCall" ADD COLUMN "resolvedById" TEXT;

DROP INDEX IF EXISTS "ExamCall_dojoId_userId_key";

CREATE INDEX "ExamCall_dojoId_userId_status_idx" ON "ExamCall"("dojoId", "userId", "status");

ALTER TABLE "ExamCall" ADD CONSTRAINT "ExamCall_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable GradePromotion
CREATE TABLE "GradePromotion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "fromGradeId" TEXT,
    "toGradeId" TEXT NOT NULL,
    "examCallId" TEXT,
    "promotedById" TEXT NOT NULL,
    "notes" TEXT,
    "promotedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GradePromotion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "GradePromotion_userId_dojoId_promotedAt_idx" ON "GradePromotion"("userId", "dojoId", "promotedAt");
CREATE INDEX "GradePromotion_dojoId_promotedAt_idx" ON "GradePromotion"("dojoId", "promotedAt");

ALTER TABLE "GradePromotion" ADD CONSTRAINT "GradePromotion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GradePromotion" ADD CONSTRAINT "GradePromotion_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GradePromotion" ADD CONSTRAINT "GradePromotion_fromGradeId_fkey" FOREIGN KEY ("fromGradeId") REFERENCES "Grade"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GradePromotion" ADD CONSTRAINT "GradePromotion_toGradeId_fkey" FOREIGN KEY ("toGradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "GradePromotion" ADD CONSTRAINT "GradePromotion_examCallId_fkey" FOREIGN KEY ("examCallId") REFERENCES "ExamCall"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GradePromotion" ADD CONSTRAINT "GradePromotion_promotedById_fkey" FOREIGN KEY ("promotedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill current belts as the first history row
INSERT INTO "GradePromotion" ("id", "userId", "dojoId", "fromGradeId", "toGradeId", "promotedById", "notes", "promotedAt")
SELECT 'promo-' || sg."id", sg."userId", sg."dojoId", NULL, sg."gradeId", sg."userId", 'Migración: grado vigente', sg."createdAt"
FROM "StudentGrade" sg;
