import { Injectable } from '@nestjs/common';
import {
  Prisma,
  ExamStudentMark as PrismaExamStudentMark,
} from '@prisma/client';
import { ExamStudentMark } from '../domain/exam-student-mark.domain';
import type { ExamSectionWithStudents } from '../data/exam-student-mark.repository';
import { ExamStudentMarkDto } from 'dtos';

type StudentSectionWithStudent =
  ExamSectionWithStudents['section']['studentSections'][number];

@Injectable()
export class ExamStudentMarkMapper {
  toDomain(examStudentMark: PrismaExamStudentMark): ExamStudentMark {
    return ExamStudentMark.fromPersistence({
      id: examStudentMark.id,
      examSectionId: examStudentMark.examSectionId,
      studentId: examStudentMark.studentId,
      mark: examStudentMark.mark.toNumber(),
      createdBy: examStudentMark.createdBy,
      createdAt: examStudentMark.createdAt,
      updatedBy: examStudentMark.updatedBy ?? undefined,
      updatedAt: examStudentMark.updatedAt ?? undefined,
      archivedAt: examStudentMark.archivedAt ?? undefined,
    });
  }

  toDto(
    studentSection: StudentSectionWithStudent,
    examSectionId: number,
  ): ExamStudentMarkDto {
    const student = studentSection.student;
    const existingMark = student.examStudentMarks[0];

    return {
      id: existingMark?.id ?? null,
      studentId: studentSection.studentId,
      studentName: `${student.user.firstName} ${student.user.lastName}`,
      examSectionId,
      mark: existingMark?.mark.toNumber() ?? null,
    };
  }

  toDtoWithStudent(
    examStudentMark: ExamStudentMark,
    studentSection: StudentSectionWithStudent,
  ): ExamStudentMarkDto {
    const student = studentSection.student;

    return {
      id: examStudentMark.id,
      studentId: examStudentMark.studentId,
      studentName: `${student.user.firstName} ${student.user.lastName}`,
      examSectionId: examStudentMark.examSectionId,
      mark: examStudentMark.mark,
    };
  }

  toCreateData(
    examStudentMark: ExamStudentMark,
  ): Prisma.ExamStudentMarkUncheckedCreateInput {
    return {
      examSectionId: examStudentMark.examSectionId,
      studentId: examStudentMark.studentId,
      mark: examStudentMark.mark,
      createdBy: examStudentMark.createdBy,
    };
  }

  toUpdateData(
    examStudentMark: ExamStudentMark,
    updatedBy: number,
  ): Prisma.ExamStudentMarkUpdateInput {
    return {
      mark: examStudentMark.mark,
      updatedBy,
    };
  }
}
