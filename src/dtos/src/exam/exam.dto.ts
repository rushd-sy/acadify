export class ExamCurriculumDto {
  id!: number;
  name!: string;
}

export class ExamDto {
  id!: number;
  examTemplateId?: number;
  title!: string;
  date!: Date;
  curriculumId?: number;
  curriculum?: ExamCurriculumDto;
  documentUrl?: string;
  minScore!: number;
  maxScore!: number;
}
