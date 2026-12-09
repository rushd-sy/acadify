import { TraceableDomain } from '../../utils/traceable.domain';

export interface TeacherFeedbackStudentInfo {
  userId: number;
  firstName: string;
  lastName: string;
  email: string;
}

export interface TeacherFeedbackUserInfo {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

export class TeacherFeedbackDomain extends TraceableDomain {
  id!: number;
  studentId!: number;
  generatedBy!: number;
  curriculumId?: number;
  curriculumName?: string;
  summary!: string;
  student!: TeacherFeedbackStudentInfo;
  generatedByUser!: TeacherFeedbackUserInfo;

  private constructor(input: {
    id: number;
    studentId: number;
    generatedBy: number;
    curriculumId?: number;
    curriculumName?: string;
    summary: string;
    student: TeacherFeedbackStudentInfo;
    generatedByUser: TeacherFeedbackUserInfo;
    createdBy: number;
    createdAt: Date;
    updatedBy?: number;
    updatedAt?: Date;
    archivedAt?: Date;
  }) {
    super(input);
    this.id = input.id;
    this.studentId = input.studentId;
    this.generatedBy = input.generatedBy;
    this.curriculumId = input.curriculumId;
    this.curriculumName = input.curriculumName;
    this.summary = input.summary;
    this.student = input.student;
    this.generatedByUser = input.generatedByUser;
  }

  static fromPersistence(input: {
    id: number;
    studentId: number;
    generatedBy: number;
    curriculumId?: number;
    curriculumName?: string;
    summary: string;
    student: TeacherFeedbackStudentInfo;
    generatedByUser: TeacherFeedbackUserInfo;
    createdBy: number;
    createdAt: Date;
    updatedBy?: number;
    updatedAt?: Date;
    archivedAt?: Date;
  }): TeacherFeedbackDomain {
    return new TeacherFeedbackDomain(input);
  }
}
