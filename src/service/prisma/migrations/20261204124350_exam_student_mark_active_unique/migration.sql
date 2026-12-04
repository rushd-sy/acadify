-- DropIndex
DROP INDEX "ExamStudentMark_examSectionId_studentId_key";

-- CreateIndex
CREATE INDEX "ExamStudentMark_examSectionId_idx" ON "ExamStudentMark"("examSectionId");

-- CreateIndex
CREATE INDEX "ExamStudentMark_studentId_idx" ON "ExamStudentMark"("studentId");

-- Create active-only unique index
CREATE UNIQUE INDEX "ExamStudentMark_active_unique"
ON "ExamStudentMark" ("examSectionId", "studentId")
WHERE "archivedAt" IS NULL;