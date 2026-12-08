import { ExamStudentMarkDto } from './exam-student-mark.dto';

export class ExamStudentMarksResponseDto {
  examSectionId!: number;
  maxScore!: number;
  totalCount!: number;
  marks!: ExamStudentMarkDto[];
}
