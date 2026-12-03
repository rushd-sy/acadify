import { IsInt, IsNotEmpty, IsNumber, Min } from 'class-validator';
export class SubmitStudentExamMarkDto {
  @IsNotEmpty()
  @IsInt()
  examSectionId!: number;

  @IsNotEmpty()
  @IsInt()
  studentId!: number;

  @IsNotEmpty()
  @IsNumber()
  @Min(0)
  mark!: number;
}
