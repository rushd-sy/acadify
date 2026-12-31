import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  Injectable,
} from '@nestjs/common';
import {
  CreateTeacherFeedbackDto,
  TeacherFeedbackDto,
  UpdateFeedbackDto,
} from 'dtos';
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

  async findOne(id: number): Promise<TeacherFeedbackDto> {
    const feedback = await this.repository.findById(id);

    if (!feedback) {
      throw new NotFoundException('Teacher feedback not found.');
    }

    return this.mapper.toDto(feedback);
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

  async update(
    id: number,
    dto: UpdateFeedbackDto,
    currentUserId: number,
  ): Promise<TeacherFeedbackDto> {
    if (
      dto.summary === undefined &&
      dto.studentId === undefined &&
      dto.curriculumId === undefined
    ) {
      throw new BadRequestException(
        'At least one field must be provided for update.',
      );
    }
    const feedback = await this.repository.findActiveById(id);

    if (!feedback) {
      throw new NotFoundException('Teacher feedback not found.');
    }

    if (feedback.generatedBy !== currentUserId) {
      throw new ForbiddenException(
        'You are not allowed to update this feedback.',
      );
    }

    if (dto.studentId !== undefined) {
      const isStudentActive = await this.repository.isStudentActive(
        dto.studentId,
      );

      if (!isStudentActive) {
        throw new NotFoundException('Student not found.');
      }
    }

    if (dto.curriculumId !== undefined && dto.curriculumId !== null) {
      const isCurriculumActive = await this.repository.isCurriculumActive(
        dto.curriculumId,
      );

      if (!isCurriculumActive) {
        throw new NotFoundException('Curriculum not found.');
      }
    }

    const updatedFeedback = await this.repository.update(id, {
      summary: dto.summary,
      studentId: dto.studentId,
      curriculumId: dto.curriculumId,
      updatedBy: currentUserId,
    });

    return this.mapper.toDto(updatedFeedback);
  }

  async delete(id: number, currentUserId: number): Promise<void> {
    const isTeacherActive =
      await this.repository.isTeacherActive(currentUserId);

    if (!isTeacherActive) {
      throw new ForbiddenException('Only active teachers can delete feedback.');
    }

    const feedback = await this.repository.findActiveById(id);

    if (!feedback) {
      throw new NotFoundException('Teacher feedback not found.');
    }

    if (feedback.generatedBy !== currentUserId) {
      throw new ForbiddenException(
        'You are not allowed to delete this feedback.',
      );
    }

    const isDeleted = await this.repository.deleteById(id, currentUserId);

    if (!isDeleted) {
      throw new NotFoundException('Teacher feedback not found.');
    }
  }
}
