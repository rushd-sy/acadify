import { Injectable } from '@nestjs/common';
import {
  ExamStudentMarkDto,
  ExamStudentMarksResponseDto,
  SaveExamSectionMarksDto,
} from 'dtos';
import { ExamStudentMark as ExamStudentMarkDomain } from '../domain/exam-student-mark.domain';
import {
  DuplicateExamStudentMarkError,
  ExamSectionNotFoundByIdError,
  ExamStudentMarkExceedsMaxScoreError,
  InvalidExamStudentMarksRequestError,
  StudentNotAssignedToExamSectionError,
} from '../domain/exam.errors';
import { ExamStudentMarkRepository } from '../data/exam-student-mark.repository';
import { ExamStudentMarkMapper } from '../mappers/exam-student-mark.mapper';

@Injectable()
export class ExamStudentMarkService {
  constructor(
    private readonly repository: ExamStudentMarkRepository,
    private readonly mapper: ExamStudentMarkMapper,
  ) {}

  async submitMany(
    examSectionId: number,
    dto: SaveExamSectionMarksDto,
    userId: number,
  ): Promise<ExamStudentMarkDto[]> {
    if (dto.marks.length === 0) {
      throw new InvalidExamStudentMarksRequestError();
    }

    const examSection =
      await this.repository.findStudentsByExamSectionId(examSectionId);

    if (!examSection) {
      throw new ExamSectionNotFoundByIdError(examSectionId);
    }

    const allowedStudentIds = new Set(
      examSection.section.studentSections.map(
        (studentSection) => studentSection.studentId,
      ),
    );

    const hasInvalidStudent = dto.marks.some(
      (mark) => !allowedStudentIds.has(mark.studentId),
    );

    if (hasInvalidStudent) {
      throw new StudentNotAssignedToExamSectionError();
    }

    const studentIds = dto.marks.map((mark) => mark.studentId);

    const hasDuplicateStudentIds =
      new Set(studentIds).size !== studentIds.length;

    if (hasDuplicateStudentIds) {
      throw new DuplicateExamStudentMarkError();
    }

    const maxScore = examSection.exam.maxScore;

    const invalidMark = dto.marks.find((mark) => mark.mark > maxScore);

    if (invalidMark) {
      throw new ExamStudentMarkExceedsMaxScoreError(invalidMark.mark, maxScore);
    }

    const existingMarks = new Map(
      examSection.section.studentSections.flatMap((studentSection) =>
        studentSection.student.examStudentMarks.map((mark) => [
          mark.studentId,
          mark,
        ]),
      ),
    );

    const domainMarks = dto.marks.map((mark) => {
      const existingMark = existingMarks.get(mark.studentId);

      if (existingMark) {
        const domainMark = this.mapper.toDomain(existingMark);
        domainMark.updateMark(mark.mark, userId);

        return domainMark;
      }

      return ExamStudentMarkDomain.create({
        examSectionId,
        studentId: mark.studentId,
        mark: mark.mark,
        createdBy: userId,
      });
    });

    const savedMarks = await this.repository.saveMany(domainMarks, userId);

    return savedMarks.map((mark) => {
      const studentSection = examSection.section.studentSections.find(
        (studentSection) => studentSection.studentId === mark.studentId,
      );

      if (!studentSection) {
        throw new StudentNotAssignedToExamSectionError();
      }

      return this.mapper.toDtoWithStudent(mark, studentSection);
    });
  }

  async findByExamSectionId(
    examSectionId: number,
  ): Promise<ExamStudentMarksResponseDto> {
    const examSection =
      await this.repository.findStudentsByExamSectionId(examSectionId);

    if (!examSection) {
      throw new ExamSectionNotFoundByIdError(examSectionId);
    }

    const marks = examSection.section.studentSections.map((studentSection) =>
      this.mapper.toDto(studentSection, examSection.id),
    );

    return {
      examSectionId: examSection.id,
      maxScore: examSection.exam.maxScore,
      marks,
    };
  }
}
