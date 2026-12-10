import { TeacherFeedbackStudentDto } from './teacher-feedback-student.dto';
import { TeacherFeedbackUserDto } from './teacher-feedback-user.dto';

export class TeacherFeedbackDto {
  id!: number;
  studentId!: number;
  generatedBy!: number;
  curriculumId?: number;
  curriculumName?: string;
  summary!: string;
  createdAt!: Date;
  student!: TeacherFeedbackStudentDto;
  generatedByUser!: TeacherFeedbackUserDto;
}
