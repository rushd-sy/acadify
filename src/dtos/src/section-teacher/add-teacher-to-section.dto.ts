import { IsInt, IsNotEmpty } from 'class-validator';

export class AddTeacherToSectionDto {
  @IsInt()
  @IsNotEmpty()
  teacherId!: number;

  @IsInt()
  @IsNotEmpty()
  curriculumId!: number;
}
