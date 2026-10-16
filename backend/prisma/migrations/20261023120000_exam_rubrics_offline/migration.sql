ALTER TABLE "Dojo" ADD COLUMN "examRubrics" JSONB;
ALTER TABLE "ExamCall" ADD COLUMN "rubricSnapshot" JSONB, ADD COLUMN "resolutionKey" TEXT;
CREATE UNIQUE INDEX "ExamCall_resolutionKey_key" ON "ExamCall"("resolutionKey");
