CREATE TYPE "StudentAccessMode" AS ENUM ('MANAGED', 'SHARED', 'INDEPENDENT');
ALTER TABLE "User" ADD COLUMN "accessMode" "StudentAccessMode" NOT NULL DEFAULT 'INDEPENDENT';
UPDATE "User" SET "accessMode" = 'SHARED'
 WHERE "role" = 'STUDENT' AND "birthDate" > ((CURRENT_TIMESTAMP AT TIME ZONE 'America/Santiago')::date - INTERVAL '18 years');
ALTER TABLE "Dojo" ADD COLUMN "enrollmentOpen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "GuardianLink" ADD COLUMN "paymentResponsible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ConsentRecord" ADD COLUMN "textSnapshot" TEXT;
UPDATE "GuardianLink" SET "paymentResponsible" = true WHERE "id" IN (
 SELECT DISTINCT ON ("studentId", "dojoId") "id" FROM "GuardianLink" ORDER BY "studentId", "dojoId", "createdAt", "id"
);
CREATE UNIQUE INDEX "GuardianLink_one_payer" ON "GuardianLink" ("studentId", "dojoId") WHERE "paymentResponsible" = true;
CREATE TABLE "EnrollmentRequest" (
 "id" TEXT NOT NULL PRIMARY KEY, "dojoId" TEXT NOT NULL REFERENCES "Dojo"("id") ON DELETE CASCADE,
 "studentName" TEXT NOT NULL, "studentRut" TEXT NOT NULL, "birthDate" DATE NOT NULL,
 "studentEmail" TEXT, "accessMode" "StudentAccessMode" NOT NULL,
 "contactName" TEXT NOT NULL, "contactEmail" TEXT NOT NULL, "contactPhone" TEXT NOT NULL,
 "relation" TEXT, "forChild" BOOLEAN NOT NULL, "emergencyName" TEXT NOT NULL, "emergencyPhone" TEXT NOT NULL,
 "medicalNotes" TEXT, "decisions" JSONB NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING_EMAIL',
 "tokenHash" TEXT, "tokenExpiresAt" TIMESTAMP(3), "verifiedAt" TIMESTAMP(3), "studentId" TEXT,
 "reviewedById" TEXT, "reviewedAt" TIMESTAMP(3), "reviewNote" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "EnrollmentRequest_tokenHash_key" ON "EnrollmentRequest"("tokenHash");
CREATE INDEX "EnrollmentRequest_dojoId_status_createdAt_idx" ON "EnrollmentRequest"("dojoId", "status", "createdAt");
CREATE INDEX "EnrollmentRequest_contactEmail_createdAt_idx" ON "EnrollmentRequest"("contactEmail", "createdAt");
