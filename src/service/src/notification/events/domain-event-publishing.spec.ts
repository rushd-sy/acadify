jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { NotFoundException } from '@nestjs/common';
import { ExamService } from '../../exam/services/exam.service';
import type { ExamRepository } from '../../exam/data/exam.repository';
import type { ExamMapper } from '../../exam/mappers/exam.mapper';
import type { ExamSectionMapper } from '../../exam/mappers/exam-section.mapper';
import { ExamDomain } from '../../exam/domain/exam.domain';
import { ExamSection } from '../../exam/domain/exam-section.entity';
import { ExamSectionNotFoundError } from '../../exam/domain/exam.errors';
import { SectionService } from '../../section/services/section.service';
import type { SectionRepository } from '../../section/data/section.repository';
import type { SectionDtoMapper } from '../../section/mappers/section.dto.mapper';
import type { SectionDomainMapper } from '../../section/mappers/section.domain.mapper';
import { SectionDomain } from '../../section/domain/section.domain';
import { SectionCurriculumTeacher } from '../../section/domain/section-teaching-assignment.entity';
import { StudentService } from '../../student/services/student.service';
import type { StudentRepository } from '../../student/data/student.repository';
import type { StudentMapper } from '../../student/mappers/student.mapper';
import { StudentDomain } from '../../student/domain/student.domain';
import { TeacherService } from '../../teacher/services/teacher.service';
import type { TeacherRepository } from '../../teacher/data/teacher.repository';
import type { TeacherMapper } from '../../teacher/mappers/teacher.mapper';
import { TeacherDomain } from '../../teacher/domain/teacher.domain';
import { UserDomain } from '../../auth/domain/user.domain';
import type { NotificationEventPublisher } from './notification-event.publisher';

interface MockPublisher {
  publishExamSectionAssigned: jest.Mock<Promise<void>, [unknown]>;
  publishExamUpdated: jest.Mock<Promise<void>, [unknown]>;
  publishExamDeleted: jest.Mock<Promise<void>, [unknown]>;
  publishExamSectionRemoved: jest.Mock<Promise<void>, [unknown]>;
  publishTeacherCurriculumAssigned: jest.Mock<Promise<void>, [unknown]>;
  publishTeacherCurriculumRemoved: jest.Mock<Promise<void>, [unknown]>;
  publishStudentCreated: jest.Mock<Promise<void>, [unknown]>;
  publishTeacherCreated: jest.Mock<Promise<void>, [unknown]>;
}

function createMockPublisher(): MockPublisher {
  return {
    publishExamSectionAssigned: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishExamUpdated: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishExamDeleted: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishExamSectionRemoved: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishTeacherCurriculumAssigned: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishTeacherCurriculumRemoved: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishStudentCreated: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
    publishTeacherCreated: jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined),
  };
}

describe('Domain service event publishing', () => {
  describe('ExamService', () => {
    let examRepository: jest.Mocked<ExamRepository>;
    let examMapper: jest.Mocked<ExamMapper>;
    let examSectionMapper: jest.Mocked<ExamSectionMapper>;
    let sectionRepository: {
      findByIds: jest.Mock;
      findActiveRecipientUserIdsBySectionIds: jest.Mock;
    };
    let publisher: MockPublisher;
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
        findActiveRecipientUserIdsBySectionIds: jest.fn(),
      };

      publisher = createMockPublisher();

      service = new ExamService(
        examRepository,
        examMapper,
        examSectionMapper,
        sectionRepository as unknown as SectionRepository,
        publisher as unknown as NotificationEventPublisher,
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
      sectionRepository.findActiveRecipientUserIdsBySectionIds.mockImplementation(
        () => {
          callOrder.push('snapshotRecipients');
          return Promise.resolve([101, 102, 201]);
        },
      );
      examRepository.deleteById.mockImplementation(() => {
        callOrder.push('deleteById');
        return Promise.resolve(true);
      });
      publisher.publishExamDeleted.mockImplementation(() => {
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
        sectionRepository.findActiveRecipientUserIdsBySectionIds,
      ).toHaveBeenCalledWith([10], 7);
      expect(publisher.publishExamDeleted).toHaveBeenCalledWith({
        examId: 5,
        examTitle: 'Final Physics',
        examDate: baseDate.toISOString(),
        curriculumId: 7,
        sectionIds: [10],
        recipientUserIds: [101, 102, 201],
        actorUserId: 99,
      });
    });

    it('does not publish exam.deleted when exam is not found', async () => {
      examRepository.findByIdWithSections.mockResolvedValue(null);

      await expect(service.deleteExam(999, 1)).rejects.toThrow(
        NotFoundException,
      );
      expect(publisher.publishExamDeleted).not.toHaveBeenCalled();
    });

    it('publishes exam.updated after repository update succeeds', async () => {
      const existing = ExamDomain.fromPersistence({
        id: 5,
        title: 'Old Title',
        date: baseDate,
        curriculumId: 7,
        minScore: 0,
        maxScore: 100,
        examSections: [],
        createdBy: 1,
        createdAt: baseDate,
      });
      const updated = ExamDomain.fromPersistence({
        id: 5,
        title: 'New Title',
        date: baseDate,
        curriculumId: 7,
        minScore: 0,
        maxScore: 100,
        examSections: [],
        createdBy: 1,
        createdAt: baseDate,
      });

      examRepository.findById.mockResolvedValue(existing);
      examRepository.findByTitleCurriculumAndTemplate.mockResolvedValue(null);
      examRepository.update.mockResolvedValue(updated);

      await service.update(5, { title: 'New Title' }, 99);

      expect(publisher.publishExamUpdated).toHaveBeenCalledWith({
        examId: 5,
        examTitle: 'New Title',
        examDate: baseDate.toISOString(),
        curriculumId: 7,
        minScore: 0,
        maxScore: 100,
        changedFields: ['title'],
        actorUserId: 99,
      });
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

      expect(publisher.publishExamSectionAssigned).toHaveBeenCalledWith({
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
      });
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
      sectionRepository.findActiveRecipientUserIdsBySectionIds.mockResolvedValue(
        [101, 201],
      );
      examRepository.removeSectionFromExam.mockResolvedValue(true);

      await service.removeSectionFromExam(5, 10, 99);

      expect(publisher.publishExamSectionRemoved).toHaveBeenCalledWith({
        examId: 5,
        examTitle: 'Final Physics',
        examDate: baseDate.toISOString(),
        curriculumId: 7,
        sectionId: 10,
        recipientUserIds: [101, 201],
        actorUserId: 99,
      });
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
      sectionRepository.findActiveRecipientUserIdsBySectionIds.mockResolvedValue(
        [101],
      );
      examRepository.removeSectionFromExam.mockResolvedValue(false);

      await expect(service.removeSectionFromExam(5, 10, 99)).rejects.toThrow(
        ExamSectionNotFoundError,
      );
      expect(publisher.publishExamSectionRemoved).not.toHaveBeenCalled();
    });
  });

  describe('SectionService', () => {
    let sectionRepository: jest.Mocked<SectionRepository>;
    let publisher: MockPublisher;
    let service: SectionService;

    beforeEach(() => {
      sectionRepository = {
        findById: jest.fn(),
        teacherExists: jest.fn(),
        curriculumExists: jest.fn(),
        addTeacherAssignment: jest.fn(),
        removeTeacherAssignment: jest.fn(),
      } as unknown as jest.Mocked<SectionRepository>;

      publisher = createMockPublisher();
      service = new SectionService(
        sectionRepository,
        {} as SectionDtoMapper,
        {} as SectionDomainMapper,
        publisher as unknown as NotificationEventPublisher,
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

      expect(publisher.publishTeacherCurriculumAssigned).toHaveBeenCalledWith({
        sectionId: 10,
        sectionName: 'Section A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        actorUserId: 99,
      });
    });

    it('publishes teacher.curriculum.removed with preserved recipient after removal succeeds', async () => {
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

      expect(publisher.publishTeacherCurriculumRemoved).toHaveBeenCalledWith({
        sectionId: 10,
        sectionName: 'Section A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        recipientUserIds: [20],
        actorUserId: 99,
      });
    });
  });

  describe('StudentService', () => {
    it('publishes student.created after DB creation succeeds', async () => {
      const user = UserDomain.fromPersistence({
        id: 50,
        firstName: 'Lina',
        lastName: 'Khoury',
        email: 'lina@example.com',
        phoneNumber: '+963900000000',
        hashedPassword: 'hashed-password',
        createdBy: 1,
        createdAt: new Date(),
      });
      const student = StudentDomain.fromPersistence({
        userId: 50,
        user,
        createdBy: 1,
        createdAt: new Date(),
      });

      const repository = {
        createStudentWithUser: jest.fn().mockResolvedValue(student),
      } as unknown as StudentRepository;
      const mapper = {
        toDomainFromCreateDto: jest.fn().mockReturnValue(student),
        toStudentDto: jest.fn().mockReturnValue({ id: 50 }),
      } as unknown as StudentMapper;
      const publisher = createMockPublisher();

      const service = new StudentService(
        repository,
        mapper,
        publisher as unknown as NotificationEventPublisher,
      );

      await service.createStudent(
        {
          firstName: 'Lina',
          lastName: 'Khoury',
          email: 'lina@example.com',
          phoneNumber: '+963900000000',
          hashedPassword: 'hashed-password',
        },
        1,
      );

      expect(publisher.publishStudentCreated).toHaveBeenCalledWith({
        studentId: 50,
        firstName: 'Lina',
        lastName: 'Khoury',
        email: 'lina@example.com',
        actorUserId: 1,
      });
    });
  });

  describe('TeacherService', () => {
    it('publishes teacher.created after DB creation succeeds', async () => {
      const user = UserDomain.fromPersistence({
        id: 60,
        firstName: 'Tariq',
        lastName: 'Mansour',
        email: 'tariq@example.com',
        phoneNumber: '+963911111111',
        hashedPassword: 'hashed-password',
        createdBy: 1,
        createdAt: new Date(),
      });
      const teacher = TeacherDomain.fromPersistence({
        user,
        degree: 'PhD Physics',
        createdBy: 1,
        createdAt: new Date(),
      });

      const repository = {
        createTeacherWithUser: jest.fn().mockResolvedValue(teacher),
      } as unknown as TeacherRepository;
      const mapper = {
        toDomainFromCreateDto: jest.fn().mockReturnValue(teacher),
        toTeacherDto: jest.fn().mockReturnValue({ id: 60 }),
      } as unknown as TeacherMapper;
      const publisher = createMockPublisher();

      const service = new TeacherService(
        repository,
        mapper,
        publisher as unknown as NotificationEventPublisher,
      );

      await service.createTeacher(
        {
          firstName: 'Tariq',
          lastName: 'Mansour',
          email: 'tariq@example.com',
          phoneNumber: '+963911111111',
          hashedPassword: 'hashed-password',
          degree: 'PhD Physics',
        },
        1,
      );

      expect(publisher.publishTeacherCreated).toHaveBeenCalledWith({
        teacherId: 60,
        firstName: 'Tariq',
        lastName: 'Mansour',
        email: 'tariq@example.com',
        degree: 'PhD Physics',
        actorUserId: 1,
      });
    });
  });
});
