import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ExamRepository } from '../data/exam.repository';
import { ExamMapper } from '../mappers/exam.mapper';
import {
  CreateExamDto,
  ExamDto,
  UpdateExamDto,
  AssignSectionsDto,
  ExamSectionDto,
} from 'dtos';
import { ExamSectionMapper } from '../mappers/exam-section.mapper';
import { SectionRepository } from '../../section/data/section.repository';
import { ExamSectionNotFoundError } from '../domain/exam.errors';
import type { ExamDomain } from '../domain/exam.domain';
import { SectionRecipientQueryService } from '../../notification/data/section-recipient-query.service';
import {
  NOTIFICATION_EVENT_TYPES,
  NotificationEventPublisher,
} from '../../notification/events';

@Injectable()
export class ExamService {
  constructor(
    private readonly repository: ExamRepository,
    private readonly mapper: ExamMapper,
    private readonly examSectionMapper: ExamSectionMapper,
    private readonly sectionRepository: SectionRepository,
    private readonly sectionRecipientQuery: SectionRecipientQueryService,
    private readonly notificationEventPublisher: NotificationEventPublisher,
  ) {}

  async findAll(): Promise<ExamDto[]> {
    const examsDomain = await this.repository.findAll();
    return this.mapper.toDtoList(examsDomain);
  }

  async getById(id: number): Promise<ExamDto> {
    const examDomain = await this.repository.findById(id);
    if (!examDomain) {
      throw new NotFoundException(`Exam with ID: ${id} not found`);
    }
    return this.mapper.toDto(examDomain);
  }

  async deleteExam(id: number, actionById: number): Promise<void> {
    const exam = await this.repository.findByIdWithSections(id);
    if (!exam) {
      throw new NotFoundException(`Exam with ID: ${id} not found`);
    }

    const sectionIds = exam.examSections.map((section) => section.sectionId);
    const recipientUserIds =
      await this.sectionRecipientQuery.findActiveRecipientUserIdsBySectionIds(
        sectionIds,
        exam.curriculumId,
      );

    const isDeleted = await this.repository.deleteById(id, actionById);
    if (!isDeleted) {
      throw new NotFoundException(`Exam with ID: ${id} not found`);
    }

    await this.notificationEventPublisher.publish(
      NOTIFICATION_EVENT_TYPES.EXAM_DELETED,
      {
        examId: exam.id,
        examTitle: exam.title,
        examDate: exam.date.toISOString(),
        curriculumId: exam.curriculumId ?? null,
        sectionIds,
        recipientUserIds,
        actorUserId: actionById,
      },
    );
  }

  async createExam(
    createExamDto: CreateExamDto,
    actionById: number,
  ): Promise<ExamDto> {
    if (createExamDto.curriculumId != null) {
      const isCurriculumActive = await this.repository.isCurriculumActive(
        createExamDto.curriculumId,
      );

      if (!isCurriculumActive) {
        throw new NotFoundException(
          `Curriculum with ID: ${createExamDto.curriculumId} not found`,
        );
      }
    }

    const existingExam = await this.repository.findByTitleCurriculumAndTemplate(
      createExamDto.title,
      createExamDto.curriculumId,
      createExamDto.examTemplateId,
    );

    if (existingExam) {
      throw new ConflictException(
        'An exam with the same title, curriculum, and template already exists',
      );
    }

    const examDomain = this.mapper.toDomainFromCreateDto(
      createExamDto,
      actionById,
    );
    const createdExam = await this.repository.create(examDomain, actionById);

    return this.mapper.toDto(createdExam);
  }

  async update(
    id: number,
    updateExamDto: UpdateExamDto,
    actionById: number,
  ): Promise<ExamDto> {
    const existingExam = await this.repository.findById(id);
    if (!existingExam) {
      throw new NotFoundException(`Exam with ID: ${id} not found`);
    }

    if (
      updateExamDto.curriculumId !== undefined &&
      updateExamDto.curriculumId !== null &&
      updateExamDto.curriculumId !== existingExam.curriculumId
    ) {
      const isCurriculumActive = await this.repository.isCurriculumActive(
        updateExamDto.curriculumId,
      );

      if (!isCurriculumActive) {
        throw new NotFoundException(
          `Curriculum with ID: ${updateExamDto.curriculumId} not found`,
        );
      }
    }

    const effectiveTitle = updateExamDto.title ?? existingExam.title;
    const effectiveCurriculumId =
      updateExamDto.curriculumId !== undefined
        ? updateExamDto.curriculumId
        : existingExam.curriculumId;
    const effectiveExamTemplateId =
      updateExamDto.examTemplateId !== undefined
        ? updateExamDto.examTemplateId
        : existingExam.examTemplateId;

    const conflictingExam =
      await this.repository.findByTitleCurriculumAndTemplate(
        effectiveTitle,
        effectiveCurriculumId,
        effectiveExamTemplateId,
      );

    if (conflictingExam && conflictingExam.id !== id) {
      throw new ConflictException(
        'An exam with the same title, curriculum, and template already exists',
      );
    }

    const minScore = updateExamDto.minScore ?? existingExam.minScore;
    const maxScore = updateExamDto.maxScore ?? existingExam.maxScore;
    if (minScore < 0 || maxScore <= 0 || maxScore <= minScore) {
      throw new BadRequestException(
        `Invalid exam score range: minimum score (${minScore}) must be equal to or greater than 0, maximum score (${maxScore}) must be greater than 0, and minimum score must be less than maximum score.`,
      );
    }

    const updatedExam = await this.repository.update(
      id,
      updateExamDto,
      actionById,
    );

    const changedFields = this.getChangedExamFields(
      existingExam,
      updateExamDto,
    );

    if (changedFields.length > 0) {
      await this.notificationEventPublisher.publish(
        NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
        {
          examId: updatedExam.id,
          examTitle: updatedExam.title,
          examDate: updatedExam.date.toISOString(),
          curriculumId: updatedExam.curriculumId ?? null,
          minScore: updatedExam.minScore,
          maxScore: updatedExam.maxScore,
          changedFields,
          actorUserId: actionById,
        },
      );
    }

    return this.mapper.toDto(updatedExam);
  }

  async assignSections(
    examId: number,
    assignSectionsDto: AssignSectionsDto,
    actionById: number,
  ): Promise<ExamSectionDto[]> {
    const exam = await this.repository.findByIdWithSections(examId);

    if (!exam) {
      throw new NotFoundException(`Exam with ID: ${examId} not found`);
    }

    const sectionIds = assignSectionsDto.sections.map(
      (section) => section.sectionId,
    );

    const existingSections = await this.sectionRepository.findByIds(sectionIds);

    if (existingSections.length !== sectionIds.length) {
      throw new NotFoundException('One or more sections were not found');
    }

    const examSections = this.mapper.toExamSectionsFromAssignDto(
      examId,
      assignSectionsDto,
      actionById,
    );

    exam.assignSections(examSections);

    const createdExamSections =
      await this.repository.addSectionsToExam(examSections);

    await this.notificationEventPublisher.publish(
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
      {
        examId: exam.id,
        examTitle: exam.title,
        examDate: exam.date.toISOString(),
        curriculumId: exam.curriculumId ?? null,
        sections: createdExamSections.map((examSection) => ({
          sectionId: examSection.sectionId,
          sectionName: examSection.sectionName ?? null,
          startAt: examSection.startAt.toISOString(),
          duration: examSection.duration,
        })),
        actorUserId: actionById,
      },
    );

    return createdExamSections.map((examSection) =>
      this.examSectionMapper.toDto(examSection),
    );
  }

  async getAssignedSections(examId: number): Promise<ExamSectionDto[]> {
    const examDomain = await this.repository.findById(examId);

    if (!examDomain) {
      throw new NotFoundException(`Exam with ID: ${examId} not found`);
    }

    const assignedSections =
      await this.repository.findAssignedSectionsByExamId(examId);

    return this.examSectionMapper.toDtoList(assignedSections);
  }

  async removeSectionFromExam(
    examId: number,
    sectionId: number,
    actionById: number,
  ): Promise<void> {
    const exam = await this.repository.findById(examId);

    if (!exam) {
      throw new NotFoundException(`Exam with ID: ${examId} not found`);
    }

    const recipientUserIds =
      await this.sectionRecipientQuery.findActiveRecipientUserIdsBySectionIds(
        [sectionId],
        exam.curriculumId,
      );

    const isRemoved = await this.repository.removeSectionFromExam(
      examId,
      sectionId,
      actionById,
    );

    if (!isRemoved) {
      throw new ExamSectionNotFoundError(examId, sectionId);
    }

    await this.notificationEventPublisher.publish(
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED,
      {
        examId: exam.id,
        examTitle: exam.title,
        examDate: exam.date.toISOString(),
        curriculumId: exam.curriculumId ?? null,
        sectionId,
        recipientUserIds,
        actorUserId: actionById,
      },
    );
  }

  private getChangedExamFields(
    existingExam: ExamDomain,
    updateExamDto: UpdateExamDto,
  ): string[] {
    const changedFields: string[] = [];

    if (
      updateExamDto.examTemplateId !== undefined &&
      (updateExamDto.examTemplateId ?? null) !==
        (existingExam.examTemplateId ?? null)
    ) {
      changedFields.push('examTemplateId');
    }

    if (
      updateExamDto.title !== undefined &&
      updateExamDto.title !== existingExam.title
    ) {
      changedFields.push('title');
    }

    if (
      updateExamDto.date !== undefined &&
      new Date(updateExamDto.date).getTime() !== existingExam.date.getTime()
    ) {
      changedFields.push('date');
    }

    if (
      updateExamDto.curriculumId !== undefined &&
      (updateExamDto.curriculumId ?? null) !==
        (existingExam.curriculumId ?? null)
    ) {
      changedFields.push('curriculumId');
    }

    if (
      updateExamDto.documentUrl !== undefined &&
      (updateExamDto.documentUrl ?? null) !== (existingExam.documentUrl ?? null)
    ) {
      changedFields.push('documentUrl');
    }

    if (
      updateExamDto.minScore !== undefined &&
      updateExamDto.minScore !== existingExam.minScore
    ) {
      changedFields.push('minScore');
    }

    if (
      updateExamDto.maxScore !== undefined &&
      updateExamDto.maxScore !== existingExam.maxScore
    ) {
      changedFields.push('maxScore');
    }

    return changedFields;
  }
}
