import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateTeacherFeedbackDto, TeacherFeedbackDto } from 'dtos';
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

  async create(
    dto: CreateTeacherFeedbackDto,
    generatedBy: number,
  ): Promise<TeacherFeedbackDto> {
    const isStudentActive = await this.repository.isStudentActive(
      dto.studentId,
    );

    if (!isStudentActive) {
      throw new NotFoundException('Student not found.');
    }

    const feedback = await this.repository.create({
      studentId: dto.studentId,
      generatedBy,
      curriculumId: dto.curriculumId,
      summary: dto.summary,
      createdBy: generatedBy,
    });

    return this.mapper.toDto(feedback);
  }
}
