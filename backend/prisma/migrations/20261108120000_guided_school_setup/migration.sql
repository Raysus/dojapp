CREATE TABLE "SchoolSetupProgress" (
  "dojoId" TEXT PRIMARY KEY REFERENCES "Dojo"("id") ON DELETE CASCADE,
  "version" INTEGER NOT NULL DEFAULT 0 CHECK ("version" >= 0),
  "step" INTEGER NOT NULL DEFAULT 1 CHECK ("step" BETWEEN 1 AND 5),
  "detailsReviewed" BOOLEAN NOT NULL DEFAULT false,
  "studentApproach" TEXT CHECK ("studentApproach" IN ('MANUAL', 'IMPORT', 'ENROLLMENT', 'LATER')),
  "completedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
