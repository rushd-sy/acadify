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
  isTeacher: boolean;
}

type TeacherFeedbackProps = {
  id: number;
  studentId: number;
  generatedBy: number;
  summary: string;
  student: TeacherFeedbackStudentInfo;
  generatedByUser: TeacherFeedbackUserInfo;
  createdBy: number;
  createdAt: Date;
  updatedBy?: number;
  updatedAt?: Date;
  archivedAt?: Date;
} & (
  | { curriculumId: number; curriculumName: string }
  | { curriculumId?: never; curriculumName?: never }
);

export class TeacherFeedbackDomain extends TraceableDomain {
  id!: number;
  studentId!: number;
  generatedBy!: number;
  curriculumId?: number;
  curriculumName?: string;
  summary!: string;
  student!: TeacherFeedbackStudentInfo;
  generatedByUser!: TeacherFeedbackUserInfo;

  private constructor(input: TeacherFeedbackProps) {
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

  static fromPersistence(input: TeacherFeedbackProps): TeacherFeedbackDomain {
    return new TeacherFeedbackDomain(input);
  }
}
