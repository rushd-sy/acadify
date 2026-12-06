import { IsInt, IsNotEmpty } from 'class-validator';

export class AddStudentToSectionDto {
  @IsInt()
  @IsNotEmpty()
  studentId!: number;
}
