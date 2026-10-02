-- CreateEnum
CREATE TYPE "TrialStatus" AS ENUM ('NEW', 'CONTACTED', 'CLOSED');

-- AlterTable
ALTER TABLE "Dojo" ADD COLUMN     "pageAbout" TEXT,
ADD COLUMN     "pageAddress" TEXT,
ADD COLUMN     "pageCity" TEXT,
ADD COLUMN     "pageEmail" TEXT,
ADD COLUMN     "pageEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "pageInstagram" TEXT,
ADD COLUMN     "pageWhatsapp" TEXT,
ADD COLUMN     "trialOpen" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "TrialRequest" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "forChild" BOOLEAN NOT NULL DEFAULT false,
    "age" INTEGER,
    "slotLabel" TEXT,
    "message" TEXT,
    "status" "TrialStatus" NOT NULL DEFAULT 'NEW',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrialRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TrialRequest_dojoId_status_createdAt_idx" ON "TrialRequest"("dojoId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "TrialRequest_createdAt_idx" ON "TrialRequest"("createdAt");

-- AddForeignKey
ALTER TABLE "TrialRequest" ADD CONSTRAINT "TrialRequest_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

