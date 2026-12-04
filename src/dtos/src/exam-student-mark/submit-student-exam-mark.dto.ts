import { IsInt, IsNotEmpty, IsNumber, Max, Min } from 'class-validator';
export class SubmitStudentExamMarkDto {
  @IsNotEmpty()
  @IsInt()
  examSectionId!: number;

  @IsNotEmpty()
  @IsInt()
  studentId!: number;

  @IsNotEmpty()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(999.99)
  mark!: number;
}
