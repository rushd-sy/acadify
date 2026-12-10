import { Injectable } from '@nestjs/common';
import { TeacherFeedbackDto } from 'dtos';
import { TeacherFeedbackRepository } from '../data/teacher-feedback.repository';
import { TeacherFeedbackMapper } from '../mappers/teacher-feedback.mapper';

@Injectable()
export class TeacherFeedbackService {
  constructor(
    private readonly repository: TeacherFeedbackRepository,
    private readonly mapper: TeacherFeedbackMapper,
  ) {}

  async findAll(): Promise<TeacherFeedbackDto[]> {
    const feedbackEntries = await this.repository.findAll();

    return this.mapper.toDtoList(feedbackEntries);
  }
}
