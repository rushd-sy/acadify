jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { NotFoundException } from '@nestjs/common';
import type { SectionRepository } from '../../section/data/section.repository';
import type { SectionRecipientQueryService } from '../../notification/data/section-recipient-query.service';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventPublisher,
} from '../../notification/events';
import type { ExamRepository } from '../data/exam.repository';
import { ExamSection } from '../domain/exam-section.entity';
import { ExamDomain } from '../domain/exam.domain';
import { ExamSectionNotFoundError } from '../domain/exam.errors';
import type { ExamSectionMapper } from '../mappers/exam-section.mapper';
import type { ExamMapper } from '../mappers/exam.mapper';
import { ExamService } from './exam.service';

describe('ExamService (event publishing)', () => {
  let examRepository: jest.Mocked<ExamRepository>;
  let examMapper: jest.Mocked<ExamMapper>;
  let examSectionMapper: jest.Mocked<ExamSectionMapper>;
  let sectionRepository: {
    findByIds: jest.Mock;
  };
  let sectionRecipientQuery: {
    findActiveRecipientUserIdsBySectionIds: jest.Mock;
  };
  let publishMock: jest.Mock<Promise<void>, [string, unknown]>;
  let service: ExamService;

  const baseDate = new Date('2026-06-01T10:00:00.000Z');

  beforeEach(() => {
    examRepository = {
      findById: jest.fn(),
      findByIdWithSections: jest.fn(),
      findByTitleCurriculumAndTemplate: jest.fn(),
      deleteById: jest.fn(),
      update: jest.fn(),
      addSectionsToExam: jest.fn(),
      removeSectionFromExam: jest.fn(),
    } as unknown as jest.Mocked<ExamRepository>;

    examMapper = {
      toDto: jest.fn((exam: ExamDomain) => ({
        id: exam.id,
        title: exam.title,
        date: exam.date,
        curriculumId: exam.curriculumId,
        minScore: exam.minScore,
        maxScore: exam.maxScore,
      })),
      toExamSectionsFromAssignDto: jest.fn(),
    } as unknown as jest.Mocked<ExamMapper>;

    examSectionMapper = {
      toDto: jest.fn((section: ExamSection) => ({
        id: section.id,
        examId: section.examId,
        sectionId: section.sectionId,
        startAt: section.startAt,
        duration: section.duration,
      })),
    } as unknown as jest.Mocked<ExamSectionMapper>;

    sectionRepository = {
      findByIds: jest.fn(),
    };

    sectionRecipientQuery = {
      findActiveRecipientUserIdsBySectionIds: jest.fn(),
    };

    publishMock = jest
      .fn<Promise<void>, [string, unknown]>()
      .mockResolvedValue(undefined);
    const publisher = {
      publish: publishMock,
    } as unknown as NotificationEventPublisher;

    service = new ExamService(
      examRepository,
      examMapper,
      examSectionMapper,
      sectionRepository as unknown as SectionRepository,
      sectionRecipientQuery as unknown as SectionRecipientQueryService,
      publisher,
    );
  });

  it('captures recipients before deleting exam and publishes exam.deleted after DB success', async () => {
    const callOrder: string[] = [];
    const exam = ExamDomain.fromPersistence({
      id: 5,
      title: 'Final Physics',
      date: baseDate,
      curriculumId: 7,
      minScore: 0,
      maxScore: 100,
      examSections: [
        ExamSection.fromPersistence({
          id: 1,
          examId: 5,
          sectionId: 10,
          startAt: baseDate,
          duration: 60,
          createdBy: 1,
          createdAt: baseDate,
        }),
      ],
      createdBy: 1,
      createdAt: baseDate,
    });

    examRepository.findByIdWithSections.mockResolvedValue(exam);
    sectionRecipientQuery.findActiveRecipientUserIdsBySectionIds.mockImplementation(
      () => {
        callOrder.push('snapshotRecipients');
        return Promise.resolve([101, 102, 201]);
      },
    );
    examRepository.deleteById.mockImplementation(() => {
      callOrder.push('deleteById');
      return Promise.resolve(true);
    });
    publishMock.mockImplementation(() => {
      callOrder.push('publishExamDeleted');
      return Promise.resolve();
    });

    await service.deleteExam(5, 99);

    expect(callOrder).toEqual([
      'snapshotRecipients',
      'deleteById',
      'publishExamDeleted',
    ]);
    expect(
      sectionRecipientQuery.findActiveRecipientUserIdsBySectionIds,
    ).toHaveBeenCalledWith([10], 7);
    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.EXAM_DELETED,
      {
        examId: 5,
        examTitle: 'Final Physics',
        examDate: baseDate.toISOString(),
        curriculumId: 7,
        sectionIds: [10],
        recipientUserIds: [101, 102, 201],
        actorUserId: 99,
      },
    );
  });

  it('does not publish exam.deleted when exam is not found', async () => {
    examRepository.findByIdWithSections.mockResolvedValue(null);

    await expect(service.deleteExam(999, 1)).rejects.toThrow(NotFoundException);
    expect(publishMock).not.toHaveBeenCalled();
  });

  it('publishes exam.updated with only fields that actually changed', async () => {
    const existing = ExamDomain.fromPersistence({
      id: 5,
      title: 'Old Title',
      date: baseDate,
      curriculumId: 7,
      documentUrl: 'https://example.com/exam.pdf',
      minScore: 0,
      maxScore: 100,
      examSections: [],
      createdBy: 1,
      createdAt: baseDate,
    });
    const newDate = new Date('2026-06-05T10:00:00.000Z');
    const updated = ExamDomain.fromPersistence({
      id: 5,
      title: 'Old Title',
      date: newDate,
      curriculumId: 7,
      documentUrl: 'https://example.com/exam.pdf',
      minScore: 0,
      maxScore: 100,
      examSections: [],
      createdBy: 1,
      createdAt: baseDate,
    });

    examRepository.findById.mockResolvedValue(existing);
    examRepository.findByTitleCurriculumAndTemplate.mockResolvedValue(null);
    examRepository.update.mockResolvedValue(updated);

    // Simulates full-form submission where only date actually changed
    await service.update(
      5,
      {
        title: 'Old Title',
        date: newDate.toISOString(),
        curriculumId: 7,
        documentUrl: 'https://example.com/exam.pdf',
        minScore: 0,
        maxScore: 100,
      },
      99,
    );

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
      {
        examId: 5,
        examTitle: 'Old Title',
        examDate: newDate.toISOString(),
        curriculumId: 7,
        minScore: 0,
        maxScore: 100,
        changedFields: ['date'],
        actorUserId: 99,
      },
    );
  });

  it('skips publishing exam.updated when no fields actually changed', async () => {
    const existing = ExamDomain.fromPersistence({
      id: 5,
      title: 'Same Title',
      date: baseDate,
      curriculumId: 7,
      documentUrl: 'https://example.com/exam.pdf',
      minScore: 0,
      maxScore: 100,
      examSections: [],
      createdBy: 1,
      createdAt: baseDate,
    });

    examRepository.findById.mockResolvedValue(existing);
    examRepository.findByTitleCurriculumAndTemplate.mockResolvedValue(null);
    examRepository.update.mockResolvedValue(existing);

    await service.update(
      5,
      {
        title: 'Same Title',
        date: baseDate.toISOString(),
        curriculumId: 7,
        documentUrl: 'https://example.com/exam.pdf',
        minScore: 0,
        maxScore: 100,
      },
      99,
    );

    expect(publishMock).not.toHaveBeenCalled();
  });

  it('publishes exam.section.assigned after sections are persisted', async () => {
    const exam = ExamDomain.fromPersistence({
      id: 5,
      title: 'Final Physics',
      date: baseDate,
      curriculumId: 7,
      minScore: 0,
      maxScore: 100,
      examSections: [],
      createdBy: 1,
      createdAt: baseDate,
    });
    const createdSection = ExamSection.fromPersistence({
      id: 1,
      examId: 5,
      sectionId: 10,
      sectionName: 'Section A',
      startAt: baseDate,
      duration: 60,
      createdBy: 99,
      createdAt: baseDate,
    });

    examRepository.findByIdWithSections.mockResolvedValue(exam);
    sectionRepository.findByIds.mockResolvedValue([{}]);
    examMapper.toExamSectionsFromAssignDto.mockReturnValue([createdSection]);
    examRepository.addSectionsToExam.mockResolvedValue([createdSection]);

    await service.assignSections(
      5,
      {
        sections: [
          {
            sectionId: 10,
            startAt: baseDate.toISOString(),
            duration: 60,
          },
        ],
      },
      99,
    );

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
      {
        examId: 5,
        examTitle: 'Final Physics',
        examDate: baseDate.toISOString(),
        curriculumId: 7,
        sections: [
          {
            sectionId: 10,
            sectionName: 'Section A',
            startAt: baseDate.toISOString(),
            duration: 60,
          },
        ],
        actorUserId: 99,
      },
    );
  });

  it('snapshots recipients before removing exam section and publishes exam.section.removed', async () => {
    const exam = ExamDomain.fromPersistence({
      id: 5,
      title: 'Final Physics',
      date: baseDate,
      curriculumId: 7,
      minScore: 0,
      maxScore: 100,
      examSections: [],
      createdBy: 1,
      createdAt: baseDate,
    });

    examRepository.findById.mockResolvedValue(exam);
    sectionRecipientQuery.findActiveRecipientUserIdsBySectionIds.mockResolvedValue(
      [101, 201],
    );
    examRepository.removeSectionFromExam.mockResolvedValue(true);

    await service.removeSectionFromExam(5, 10, 99);

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED,
      {
        examId: 5,
        examTitle: 'Final Physics',
        examDate: baseDate.toISOString(),
        curriculumId: 7,
        sectionId: 10,
        recipientUserIds: [101, 201],
        actorUserId: 99,
      },
    );
  });

  it('does not publish exam.section.removed when assignment does not exist', async () => {
    const exam = ExamDomain.fromPersistence({
      id: 5,
      title: 'Final Physics',
      date: baseDate,
      curriculumId: 7,
      minScore: 0,
      maxScore: 100,
      examSections: [],
      createdBy: 1,
      createdAt: baseDate,
    });

    examRepository.findById.mockResolvedValue(exam);
    sectionRecipientQuery.findActiveRecipientUserIdsBySectionIds.mockResolvedValue(
      [101],
    );
    examRepository.removeSectionFromExam.mockResolvedValue(false);

    await expect(service.removeSectionFromExam(5, 10, 99)).rejects.toThrow(
      ExamSectionNotFoundError,
    );
    expect(publishMock).not.toHaveBeenCalled();
  });
});
