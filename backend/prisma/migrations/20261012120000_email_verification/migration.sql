-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3);

-- Existing accounts were created by an administrator or accepted an emailed invitation.
UPDATE "User" SET "emailVerifiedAt" = NOW();
