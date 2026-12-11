import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateIf,
} from 'class-validator';

export class UpdateFeedbackDto {
  @ValidateIf((object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  summary?: string;

  @ValidateIf((object, value) => value !== undefined)
  @IsInt()
  @IsNotEmpty()
  studentId?: number;

  @IsInt()
  @IsOptional()
  curriculumId?: number;

  @IsInt()
  @IsOptional()
  sectionCurriculumTeacherId?: number;
}
