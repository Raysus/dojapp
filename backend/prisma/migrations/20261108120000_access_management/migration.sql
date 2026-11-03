ALTER TABLE "ScopedAccessGrant" ADD COLUMN "examCallId" TEXT,
 ADD COLUMN "approvalStatus" TEXT NOT NULL DEFAULT 'APPROVED', ADD COLUMN "approvedById" TEXT,
 ADD COLUMN "approvedAt" TIMESTAMP(3), ADD COLUMN "decisionReason" TEXT;
ALTER TABLE "ScopedAccessGrant" ADD CONSTRAINT "ScopedAccessGrant_approval" CHECK ("approvalStatus" IN ('PENDING','APPROVED','REJECTED'));
ALTER TABLE "ScopedAccessGrant" ADD CONSTRAINT "ScopedAccessGrant_exam_scope" CHECK ("examCallId" IS NULL OR ("dojoId" IS NOT NULL AND "expiresAt" IS NOT NULL AND "permissions" <@ ARRAY['dojo.directory.read','exam.board.read','exam.result.write']::text[]));
CREATE TABLE "RequestAudit" ("id" TEXT PRIMARY KEY,"actorId" TEXT NOT NULL,"method" TEXT NOT NULL,"route" TEXT NOT NULL,"dojoId" TEXT,"status" INTEGER,"outcome" TEXT NOT NULL DEFAULT 'PENDING',"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"completedAt" TIMESTAMP(3));
CREATE INDEX "RequestAudit_createdAt_id_idx" ON "RequestAudit"("createdAt","id");
CREATE INDEX "RequestAudit_actorId_createdAt_idx" ON "RequestAudit"("actorId","createdAt");
CREATE TABLE "AccessDenialBucket" ("key" TEXT PRIMARY KEY,"actorId" TEXT NOT NULL,"route" TEXT NOT NULL,"dojoId" TEXT,"windowStart" TIMESTAMP(3) NOT NULL,"count" INTEGER NOT NULL DEFAULT 1);
CREATE INDEX "AccessDenialBucket_windowStart_idx" ON "AccessDenialBucket"("windowStart");
CREATE TABLE "AccessSecurityAlert" ("id" TEXT PRIMARY KEY,"bucketKey" TEXT NOT NULL UNIQUE,"actorId" TEXT NOT NULL,"route" TEXT NOT NULL,"dojoId" TEXT,"count" INTEGER NOT NULL,"state" TEXT NOT NULL DEFAULT 'OPEN',"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"acknowledgedAt" TIMESTAMP(3),"acknowledgedById" TEXT);
CREATE INDEX "AccessSecurityAlert_state_createdAt_idx" ON "AccessSecurityAlert"("state","createdAt");
