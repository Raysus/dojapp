CREATE TABLE "DojoEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "date" DATE NOT NULL,
    "time" TEXT,
    "place" TEXT,
    "dojoId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DojoEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "DojoEvent_dojoId_date_idx" ON "DojoEvent"("dojoId", "date");

ALTER TABLE "DojoEvent" ADD CONSTRAINT "DojoEvent_dojoId_fkey" FOREIGN KEY ("dojoId") REFERENCES "Dojo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "DojoEvent" ADD CONSTRAINT "DojoEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
