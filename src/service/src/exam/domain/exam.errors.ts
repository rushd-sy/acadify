export abstract class ExamDomainError extends Error {}

export class InvalidExamScoreRangeError extends ExamDomainError {
  constructor(minScore: number, maxScore: number) {
    super(
      `Invalid exam score range: minimum score (${minScore}) must be equal to or greater than 0, maximum score (${maxScore}) must be greater than 0, and minimum score must be less than maximum score.`,
    );
  }
}

export class InvalidExamSectionDurationError extends ExamDomainError {
  constructor(duration: number) {
    super(
      `Invalid exam section duration: duration (${duration}) must be a positive number.`,
    );
  }
}

export class DuplicateExamSectionError extends ExamDomainError {
  constructor(sectionId?: number) {
    super(
      sectionId !== undefined
        ? `Section with ID ${sectionId} is already assigned to this exam.`
        : 'One or more sections are already assigned to this exam.',
    );
  }
}

export class ExamSectionNotFoundError extends ExamDomainError {
  constructor(examId: number, sectionId: number) {
    super(
      `Section with ID ${sectionId} is not assigned to exam with ID ${examId}.`,
    );
  }
}

export class InvalidExamStudentMarkError extends ExamDomainError {
  constructor(mark: number) {
    super(
      `Invalid exam student mark: (${mark}) must be a non-negative number with at most 2 decimal places.`,
    );
  }
}

export class ExamSectionNotFoundByIdError extends ExamDomainError {
  constructor(examSectionId: number) {
    super(`Exam section with ID ${examSectionId} was not found.`);
  }
}

export class DuplicateExamStudentMarkError extends ExamDomainError {
  constructor() {
    super('Duplicate student IDs are not allowed in the request.');
  }
}

export class StudentNotAssignedToExamSectionError extends ExamDomainError {
  constructor() {
    super('One or more students are not assigned to this exam section.');
  }
}

export class ExamStudentMarkExceedsMaxScoreError extends ExamDomainError {
  constructor(mark: number, maxScore: number) {
    super(`Mark (${mark}) cannot exceed the maximum score (${maxScore}).`);
  }
}

export class InvalidExamStudentMarksRequestError extends ExamDomainError {
  constructor() {
    super('All marks must belong to the same exam section.');
  }
}

export class ExamStudentMarksSaveConflictError extends ExamDomainError {
  constructor() {
    super('Marks could not be saved. Please retry.');
  }
}
