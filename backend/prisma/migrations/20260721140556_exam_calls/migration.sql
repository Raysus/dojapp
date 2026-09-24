-- CreateEnum
CREATE TYPE "ExamCallStatus" AS ENUM ('PENDING', 'CANCELLED');

-- CreateTable
CREATE TABLE "ExamCall" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "calledById" TEXT NOT NULL,
    "targetGradeId" TEXT,
    "status" "ExamCallStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "calledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExamCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExamCall_dojoId_status_idx" ON "ExamCall"("dojoId", "status");

-- CreateIndex
CREATE INDEX "ExamCall_userId_status_idx" ON "ExamCall"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ExamCall_dojoId_userId_key" ON "ExamCall"("dojoId", "userId");

-- AddForeignKey
ALTER TABLE "ExamCall" ADD CONSTRAINT "ExamCall_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamCall" ADD CONSTRAINT "ExamCall_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamCall" ADD CONSTRAINT "ExamCall_calledById_fkey" FOREIGN KEY ("calledById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamCall" ADD CONSTRAINT "ExamCall_targetGradeId_fkey" FOREIGN KEY ("targetGradeId") REFERENCES "Grade"("id") ON DELETE SET NULL ON UPDATE CASCADE;
