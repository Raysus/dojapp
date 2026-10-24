CREATE TYPE "InstructorCredentialStatus" AS ENUM ('DECLARED', 'PENDING', 'VERIFIED', 'REUPLOAD');

CREATE TABLE "InstructorCredential" (
    "userId" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "discipline" TEXT,
    "awardingBody" TEXT,
    "status" "InstructorCredentialStatus" NOT NULL DEFAULT 'DECLARED',
    "version" TEXT NOT NULL,
    "documentName" TEXT,
    "documentMime" TEXT,
    "documentSize" INTEGER,
    "documentBytes" BYTEA,
    "documentUploadedAt" TIMESTAMP(3),
    "reviewNote" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstructorCredential_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "InstructorCredential_evidence_check" CHECK (
      ("documentName" IS NULL AND "documentMime" IS NULL AND "documentSize" IS NULL
       AND "documentBytes" IS NULL AND "documentUploadedAt" IS NULL AND "status" = 'DECLARED')
      OR
      ("documentName" IS NOT NULL AND "documentMime" IS NOT NULL
       AND "documentMime" IN ('application/pdf', 'image/jpeg', 'image/png')
       AND "documentSize" IS NOT NULL AND "documentSize" BETWEEN 1 AND 3145728 AND "documentBytes" IS NOT NULL
       AND octet_length("documentBytes") = "documentSize" AND "documentUploadedAt" IS NOT NULL
       AND "status" <> 'DECLARED')
    )
);

CREATE TABLE "InstructorCredentialEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "detail" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InstructorCredentialEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "InstructorCredential_status_updatedAt_idx" ON "InstructorCredential"("status", "updatedAt");
CREATE INDEX "InstructorCredentialEvent_userId_createdAt_idx" ON "InstructorCredentialEvent"("userId", "createdAt");

ALTER TABLE "InstructorCredential" ADD CONSTRAINT "InstructorCredential_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InstructorCredential" ADD CONSTRAINT "InstructorCredential_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InstructorCredentialEvent" ADD CONSTRAINT "InstructorCredentialEvent_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "InstructorCredential"("userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InstructorCredentialEvent" ADD CONSTRAINT "InstructorCredentialEvent_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
