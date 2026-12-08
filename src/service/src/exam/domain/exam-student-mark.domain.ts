import { TraceableDomain } from 'src/utils/traceable.domain';
import { InvalidExamStudentMarkError } from './exam.errors';

export class ExamStudentMark extends TraceableDomain {
  id: number;
  examSectionId!: number;
  studentId!: number;
  mark!: number;

  private constructor(input: {
    id: number;
    examSectionId: number;
    studentId: number;
    mark: number;
    createdBy: number;
    createdAt: Date;
    updatedBy?: number;
    updatedAt?: Date;
    archivedAt?: Date;
  }) {
    super(input);
    this.id = input.id;
    this.examSectionId = input.examSectionId;
    this.studentId = input.studentId;
    this.mark = input.mark;
  }

  static create(input: {
    examSectionId: number;
    studentId: number;
    mark: number;
    createdBy: number;
  }): ExamStudentMark {
    ExamStudentMark.assertValidMark(input.mark);
    const now = new Date();
    return new ExamStudentMark({
      ...input,
      id: -1,
      createdAt: now,
    });
  }

  private static assertValidMark(mark: number): void {
    if (
      !Number.isFinite(mark) ||
      mark < 0 ||
      Math.round(mark * 100) !== mark * 100
    ) {
      throw new InvalidExamStudentMarkError(mark);
    }
  }

  static fromPersistence(input: {
    id: number;
    examSectionId: number;
    studentId: number;
    mark: number;
    createdBy: number;
    createdAt: Date;
    updatedBy?: number;
    updatedAt?: Date;
    archivedAt?: Date;
  }): ExamStudentMark {
    return new ExamStudentMark(input);
  }

  updateMark(mark: number, updatedBy: number): void {
    ExamStudentMark.assertValidMark(mark);

    this.mark = mark;
    this.updatedBy = updatedBy;
    this.updatedAt = new Date();
  }
}
