-- A separate period never overwrites one-day manual calendar exceptions.
CREATE TABLE "ClassVacation" (
    "id" TEXT NOT NULL,
    "dojoId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "note" TEXT NOT NULL,
    "version" UUID NOT NULL,
    "cancelledFrom" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ClassVacation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ClassVacation_date_range_check" CHECK ("endDate" >= "startDate"),
    CONSTRAINT "ClassVacation_note_check" CHECK (char_length(btrim("note")) BETWEEN 3 AND 280)
);
CREATE INDEX "ClassVacation_dojoId_startDate_endDate_idx" ON "ClassVacation"("dojoId", "startDate", "endDate");
ALTER TABLE "ClassVacation" ADD CONSTRAINT "ClassVacation_dojoId_fkey"
  FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
