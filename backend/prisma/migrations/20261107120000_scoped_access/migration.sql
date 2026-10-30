CREATE TABLE "ScopedAccessGrant" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL, "profile" TEXT NOT NULL,
 "permissions" TEXT[] NOT NULL, "organizationId" TEXT, "dojoId" TEXT,
 "expiresAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "createdById" TEXT NOT NULL, "revokedById" TEXT, "reason" TEXT NOT NULL,
 CONSTRAINT "ScopedAccessGrant_scope_xor" CHECK (("organizationId" IS NOT NULL)::int + ("dojoId" IS NOT NULL)::int = 1),
 CONSTRAINT "ScopedAccessGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ScopedAccessGrant_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "ScopedAccessGrant_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ScopedAccessGrant_userId_revokedAt_idx" ON "ScopedAccessGrant"("userId","revokedAt");
CREATE TABLE "AccessPolicyEvent" (
 "id" TEXT NOT NULL PRIMARY KEY, "actorId" TEXT NOT NULL, "subjectId" TEXT NOT NULL, "action" TEXT NOT NULL,
 "grantId" TEXT, "scope" TEXT NOT NULL, "permissions" TEXT[] NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AccessPolicyEvent_createdAt_id_idx" ON "AccessPolicyEvent"("createdAt","id");
CREATE INDEX "AccessPolicyEvent_subjectId_createdAt_idx" ON "AccessPolicyEvent"("subjectId","createdAt");
