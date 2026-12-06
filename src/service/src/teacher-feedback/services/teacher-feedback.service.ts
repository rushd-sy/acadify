import { Injectable } from '@nestjs/common';
import { TeacherFeedbackRepository } from '../data/teacher-feedback.repository';
import { TeacherFeedbackMapper } from '../mappers/teacher-feedback.mapper';

@Injectable()
export class TeacherFeedbackService {
  constructor(
    private readonly repository: TeacherFeedbackRepository,
    private readonly mapper: TeacherFeedbackMapper,
  ) {}
}
