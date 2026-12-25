-- Nullify any orphaned curriculumId references before adding the foreign key
UPDATE "Exam"
SET "curriculumId" = NULL
WHERE "curriculumId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "Curriculum" WHERE "Curriculum"."id" = "Exam"."curriculumId"
  );

-- CreateIndex
CREATE INDEX "Exam_curriculumId_idx" ON "Exam"("curriculumId");

-- AddForeignKey
ALTER TABLE "Exam" ADD CONSTRAINT "Exam_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE SET NULL ON UPDATE CASCADE;
