export abstract class TeacherFeedbackDomainError extends Error {}

export class TeacherFeedbackAssignmentNotFoundError extends TeacherFeedbackDomainError {
  constructor() {
    super('Teacher is not assigned to this section curriculum.');
  }
}

export class TeacherFeedbackStudentNotAssignedError extends TeacherFeedbackDomainError {
  constructor() {
    super('Student is not assigned to this section.');
  }
}
