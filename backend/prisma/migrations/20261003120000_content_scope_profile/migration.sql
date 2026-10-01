-- AlterTable
ALTER TABLE "Content" ADD COLUMN     "dojoId" TEXT,
ADD COLUMN     "organizationId" TEXT,
ADD COLUMN     "staffOnly" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "commune" TEXT,
ADD COLUMN     "emergencyName" TEXT,
ADD COLUMN     "emergencyPhone" TEXT;

-- CreateTable
CREATE TABLE "OrganizationRepresentative" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrganizationRepresentative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserAvatar" (
    "userId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserAvatar_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "OrganizationRepresentative_userId_idx" ON "OrganizationRepresentative"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "OrganizationRepresentative_organizationId_userId_key" ON "OrganizationRepresentative"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "Content_dojoId_idx" ON "Content"("dojoId");

-- CreateIndex
CREATE INDEX "Content_organizationId_idx" ON "Content"("organizationId");

-- AddForeignKey
ALTER TABLE "OrganizationRepresentative" ADD CONSTRAINT "OrganizationRepresentative_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrganizationRepresentative" ADD CONSTRAINT "OrganizationRepresentative_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAvatar" ADD CONSTRAINT "UserAvatar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Content" ADD CONSTRAINT "Content_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Content" ADD CONSTRAINT "Content_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Material a professor saved used to reach every school of the style. Keep it in the
-- professor's own school of that style; only admin material stays style-wide.
UPDATE "Content" c
SET "dojoId" = (
    SELECT m."dojoId"
    FROM "DojoMembership" m
    JOIN "Dojo" d ON d."id" = m."dojoId"
    WHERE m."userId" = c."createdById"
      AND m."role" IN ('PROFESSOR', 'INSTRUCTOR')
      AND d."styleId" = c."styleId"
    ORDER BY m."createdAt" ASC
    LIMIT 1
)
FROM "User" u
WHERE u."id" = c."createdById"
  AND u."role" <> 'ADMIN';
