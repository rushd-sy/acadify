ALTER TABLE "Feedback" ADD COLUMN "curriculumId" INTEGER;

CREATE INDEX "Feedback_curriculumId_idx" ON "Feedback"("curriculumId");

ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_curriculumId_fkey"
FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
