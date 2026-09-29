-- AlterTable
ALTER TABLE "StudentGrade" ADD COLUMN     "stripes" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "ExamCall" ADD COLUMN     "certificateCode" TEXT,
ADD COLUMN     "certificateNumber" INTEGER,
ADD COLUMN     "finalScore" DOUBLE PRECISION,
ADD COLUMN     "scores" JSONB;

-- CreateTable
CREATE TABLE "GradeRequirement" (
    "dojoId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "minMonths" INTEGER,
    "minClasses" INTEGER,
    "minAge" INTEGER,
    "stripes" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GradeRequirement_pkey" PRIMARY KEY ("dojoId","gradeId")
);

-- CreateTable
CREATE TABLE "StripeAward" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "stripe" INTEGER NOT NULL,
    "awardedById" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StripeAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StripeAward_dojoId_userId_awardedAt_idx" ON "StripeAward"("dojoId", "userId", "awardedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExamCall_certificateCode_key" ON "ExamCall"("certificateCode");

-- CreateIndex
CREATE UNIQUE INDEX "ExamCall_dojoId_certificateNumber_key" ON "ExamCall"("dojoId", "certificateNumber");

-- AddForeignKey
ALTER TABLE "GradeRequirement" ADD CONSTRAINT "GradeRequirement_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GradeRequirement" ADD CONSTRAINT "GradeRequirement_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeAward" ADD CONSTRAINT "StripeAward_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeAward" ADD CONSTRAINT "StripeAward_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeAward" ADD CONSTRAINT "StripeAward_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StripeAward" ADD CONSTRAINT "StripeAward_awardedById_fkey" FOREIGN KEY ("awardedById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

