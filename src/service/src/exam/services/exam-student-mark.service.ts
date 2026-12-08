import { Injectable } from '@nestjs/common';
import {
  ExamStudentMarkDto,
  ExamStudentMarksResponseDto,
  SubmitStudentExamMarksDto,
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
    dto: SubmitStudentExamMarksDto,
    userId: number,
  ): Promise<ExamStudentMarkDto[]> {
    if (dto.marks.length === 0) {
      throw new InvalidExamStudentMarksRequestError();
    }

    const examSectionId = dto.marks[0].examSectionId;

    const hasDifferentExamSection = dto.marks.some(
      (mark) => mark.examSectionId !== examSectionId,
    );

    if (hasDifferentExamSection) {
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

    const domainMarks = dto.marks.map((mark) =>
      ExamStudentMarkDomain.create({
        examSectionId: mark.examSectionId,
        studentId: mark.studentId,
        mark: mark.mark,
        createdBy: userId,
      }),
    );

    const savedMarks = await this.repository.saveMany(domainMarks, userId);

    return savedMarks.map((mark) => {
      const studentSection = examSection.section.studentSections.find(
        (studentSection) => studentSection.studentId === mark.studentId,
      );

      if (!studentSection) {
        throw new Error(`Student ${mark.studentId} not found in exam section`);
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
      totalCount: examSection.section.studentSections.length,
      marks,
    };
  }
}
