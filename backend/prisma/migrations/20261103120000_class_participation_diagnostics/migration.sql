-- CreateTable
CREATE TABLE "ClassConfirmation" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "slotId" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "attending" BOOLEAN NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassQrSession" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "startTime" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassQrSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassCheckin" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "slotId" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassCheckin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushDiagnostic" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "transport" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "code" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushDiagnostic_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassConfirmation_dojoId_date_slotId_idx" ON "ClassConfirmation"("dojoId", "date", "slotId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassConfirmation_dojoId_studentId_date_slotId_key" ON "ClassConfirmation"("dojoId", "studentId", "date", "slotId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassQrSession_tokenHash_key" ON "ClassQrSession"("tokenHash");

-- CreateIndex
CREATE INDEX "ClassQrSession_dojoId_date_slotId_idx" ON "ClassQrSession"("dojoId", "date", "slotId");

-- CreateIndex
CREATE INDEX "ClassCheckin_dojoId_date_slotId_idx" ON "ClassCheckin"("dojoId", "date", "slotId");

-- CreateIndex
CREATE UNIQUE INDEX "ClassCheckin_dojoId_studentId_date_slotId_key" ON "ClassCheckin"("dojoId", "studentId", "date", "slotId");

-- CreateIndex
CREATE INDEX "PushDiagnostic_userId_createdAt_idx" ON "PushDiagnostic"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PushDiagnostic_createdAt_idx" ON "PushDiagnostic"("createdAt");

-- AddForeignKey
ALTER TABLE "ClassConfirmation" ADD CONSTRAINT "ClassConfirmation_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassConfirmation" ADD CONSTRAINT "ClassConfirmation_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassQrSession" ADD CONSTRAINT "ClassQrSession_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassCheckin" ADD CONSTRAINT "ClassCheckin_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassCheckin" ADD CONSTRAINT "ClassCheckin_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDiagnostic" ADD CONSTRAINT "PushDiagnostic_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

