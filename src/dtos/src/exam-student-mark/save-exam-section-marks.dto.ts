import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class StudentExamMarkItemDto {
  @IsNotEmpty()
  @IsInt()
  @Min(1)
  studentId!: number;

  @IsNotEmpty()
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(999.99)
  mark!: number;
}

export class SaveExamSectionMarksDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique((item: StudentExamMarkItemDto) => item.studentId)
  @ValidateNested({ each: true })
  @Type(() => StudentExamMarkItemDto)
  marks!: StudentExamMarkItemDto[];
}
