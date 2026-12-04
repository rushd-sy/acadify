-- CreateTable
CREATE TABLE "ExamStudentMark" (
    "id" SERIAL NOT NULL,
    "examSectionId" INTEGER NOT NULL,
    "studentId" INTEGER NOT NULL,
    "mark" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3),
    "updatedBy" INTEGER,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "ExamStudentMark_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExamStudentMark_examSectionId_studentId_key" ON "ExamStudentMark"("examSectionId", "studentId");

-- AddForeignKey
ALTER TABLE "ExamStudentMark" ADD CONSTRAINT "ExamStudentMark_examSectionId_fkey" FOREIGN KEY ("examSectionId") REFERENCES "ExamSection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExamStudentMark" ADD CONSTRAINT "ExamStudentMark_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;
