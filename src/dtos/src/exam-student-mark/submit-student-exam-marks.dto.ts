import { IsArray, ArrayNotEmpty, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { SubmitStudentExamMarkDto } from './submit-student-exam-mark.dto';

export class SubmitStudentExamMarksDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => SubmitStudentExamMarkDto)
  marks!: SubmitStudentExamMarkDto[];
}
