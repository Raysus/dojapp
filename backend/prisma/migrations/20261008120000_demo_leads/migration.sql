-- CreateTable
CREATE TABLE "DemoLead" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "dojoName" TEXT,
    "contactOk" BOOLEAN NOT NULL DEFAULT false,
    "lastRole" TEXT NOT NULL,
    "visits" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastVisitAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemoLead_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DemoLead_email_key" ON "DemoLead"("email");

-- CreateIndex
CREATE INDEX "DemoLead_lastVisitAt_idx" ON "DemoLead"("lastVisitAt");
