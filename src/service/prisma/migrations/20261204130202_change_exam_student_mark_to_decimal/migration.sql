/*
  Warnings:

  - You are about to alter the column `mark` on the `ExamStudentMark` table. The data in that column could be lost. The data in that column will be cast from `DoublePrecision` to `Decimal(5,2)`.

*/
-- AlterTable
ALTER TABLE "ExamStudentMark" ALTER COLUMN "mark" SET DATA TYPE DECIMAL(5,2);
