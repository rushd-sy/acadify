-- AlterTable
ALTER TABLE "Feedback" ADD COLUMN     "sectionCurriculumTeacherId" INTEGER;

-- CreateIndex
CREATE INDEX "Feedback_sectionCurriculumTeacherId_idx" ON "Feedback"("sectionCurriculumTeacherId");

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_sectionCurriculumTeacherId_fkey" FOREIGN KEY ("sectionCurriculumTeacherId") REFERENCES "SectionCurriculumTeacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;
