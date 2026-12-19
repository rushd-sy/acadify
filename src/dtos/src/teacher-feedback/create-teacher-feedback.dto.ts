import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CreateTeacherFeedbackDto {
  @IsInt()
  @Min(1)
  @IsNotEmpty()
  studentId!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  curriculumId?: number;

  @IsString()
  @IsNotEmpty()
  summary!: string;
}
