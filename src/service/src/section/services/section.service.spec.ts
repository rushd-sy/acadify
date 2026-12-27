jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventPublisher,
} from '../../notification/events';
import type { SectionRepository } from '../data/section.repository';
import { SectionCurriculumTeacher } from '../domain/section-teaching-assignment.entity';
import { SectionDomain } from '../domain/section.domain';
import type { SectionDomainMapper } from '../mappers/section.domain.mapper';
import type { SectionDtoMapper } from '../mappers/section.dto.mapper';
import { SectionService } from './section.service';

describe('SectionService (event publishing)', () => {
  let sectionRepository: jest.Mocked<SectionRepository>;
  let publishMock: jest.Mock<Promise<void>, [string, unknown]>;
  let service: SectionService;

  beforeEach(() => {
    sectionRepository = {
      findById: jest.fn(),
      teacherExists: jest.fn(),
      curriculumExists: jest.fn(),
      addTeacherAssignment: jest.fn(),
      removeTeacherAssignment: jest.fn(),
    } as unknown as jest.Mocked<SectionRepository>;

    publishMock = jest
      .fn<Promise<void>, [string, unknown]>()
      .mockResolvedValue(undefined);
    const publisher = {
      publish: publishMock,
    } as unknown as NotificationEventPublisher;

    service = new SectionService(
      sectionRepository,
      {} as SectionDtoMapper,
      {} as SectionDomainMapper,
      publisher,
    );
  });

  it('publishes teacher.curriculum.assigned after DB assignment succeeds', async () => {
    const section = SectionDomain.fromPersistence({
      id: 10,
      name: 'Section A',
      academicYear: '2026/2027',
      gradeId: 1,
      assignments: [],
      createdBy: 1,
      createdAt: new Date(),
    });

    sectionRepository.findById.mockResolvedValue(section);
    sectionRepository.teacherExists.mockResolvedValue(true);
    sectionRepository.curriculumExists.mockResolvedValue(true);
    sectionRepository.addTeacherAssignment.mockResolvedValue(undefined);

    await service.addTeacherToSection(
      10,
      { teacherId: 20, curriculumId: 3 },
      99,
    );

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED,
      {
        sectionId: 10,
        sectionName: 'Section A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        actorUserId: 99,
      },
    );
  });

  it('publishes teacher.curriculum.removed after removal succeeds', async () => {
    const section = SectionDomain.fromPersistence({
      id: 10,
      name: 'Section A',
      academicYear: '2026/2027',
      gradeId: 1,
      assignments: [SectionCurriculumTeacher.create(20, 3)],
      createdBy: 1,
      createdAt: new Date(),
    });

    sectionRepository.findById.mockResolvedValue(section);
    sectionRepository.removeTeacherAssignment.mockResolvedValue(true);

    await service.removeTeacherFromSection(10, 20, 3, 99);

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
      {
        sectionId: 10,
        sectionName: 'Section A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        actorUserId: 99,
      },
    );
  });
});
