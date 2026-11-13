CREATE TYPE "EnrollmentRenewalDecision" AS ENUM ('CONTINUE', 'DECLINE');

CREATE TABLE "EnrollmentRenewalSeason" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "closedAt" TIMESTAMP(3),
    CONSTRAINT "EnrollmentRenewalSeason_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "EnrollmentRenewalSeason_dates_check" CHECK ("endsOn" >= "startsOn"),
    CONSTRAINT "EnrollmentRenewalSeason_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "EnrollmentRenewal" (
    "seasonId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "decision" "EnrollmentRenewalDecision",
    "respondedAt" TIMESTAMP(3),
    CONSTRAINT "EnrollmentRenewal_pkey" PRIMARY KEY ("seasonId", "studentId"),
    CONSTRAINT "EnrollmentRenewal_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "EnrollmentRenewalSeason"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EnrollmentRenewal_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "EnrollmentRenewalSeason_dojoId_startsOn_idx" ON "EnrollmentRenewalSeason"("dojoId", "startsOn");
CREATE INDEX "EnrollmentRenewal_studentId_idx" ON "EnrollmentRenewal"("studentId");
