import { Injectable } from '@nestjs/common';
import { CreateTeacherFeedbackDto, TeacherFeedbackDto } from 'dtos';
import {
  TeacherFeedbackAssignmentNotFoundError,
  TeacherFeedbackStudentNotAssignedError,
} from '../domain/teacher-feedback.errors';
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
    const assignment = await this.repository.findActiveAssignment(
      dto.sectionCurriculumTeacherId,
      generatedBy,
    );

    if (!assignment) {
      throw new TeacherFeedbackAssignmentNotFoundError();
    }

    const isStudentAssigned = await this.repository.isStudentAssigned(
      dto.studentId,
      assignment.sectionId,
    );

    if (!isStudentAssigned) {
      throw new TeacherFeedbackStudentNotAssignedError();
    }

    const feedback = await this.repository.create({
      studentId: dto.studentId,
      generatedBy,
      curriculumId: assignment.curriculumId,
      sectionCurriculumTeacherId: assignment.id,
      summary: dto.summary,
      createdBy: generatedBy,
    });

    return this.mapper.toDto(feedback);
  }
}
