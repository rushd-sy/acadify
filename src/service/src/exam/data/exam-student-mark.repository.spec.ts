import { ExamStudentMarkRepository } from './exam-student-mark.repository';
import { ExamStudentMarkMapper } from '../mappers/exam-student-mark.mapper';
import { ExamStudentMark } from '../domain/exam-student-mark.domain';
import { ExamStudentMarksSaveConflictError } from '../domain/exam.errors';
import { PrismaService } from '../../prisma/prisma.service';

describe('ExamStudentMarkRepository', () => {
  const mapper = new ExamStudentMarkMapper();

  it('excludes archived exam, section, and student assignments', async () => {
    const examSection = {
      id: 7,
      sectionId: 3,
      exam: { date: new Date('2026-01-01') },
      section: {},
    };
    const prisma = {
      examSection: { findFirst: jest.fn().mockResolvedValue(examSection) },
      studentSection: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const repository = new ExamStudentMarkRepository(
      prisma as unknown as PrismaService,
      mapper,
    );

    await repository.findStudentsByExamSectionId(7);

    const examCalls = prisma.examSection.findFirst.mock
      .calls as unknown as Array<
      [{ where: { exam: { archivedAt: null }; section: { archivedAt: null } } }]
    >;
    const studentCalls = prisma.studentSection.findMany.mock
      .calls as unknown as Array<
      [{ where: { archivedAt: null; sectionId: number } }]
    >;
    expect(examCalls[0][0].where.exam.archivedAt).toBeNull();
    expect(examCalls[0][0].where.section.archivedAt).toBeNull();
    expect(studentCalls[0][0].where.archivedAt).toBeNull();
    expect(studentCalls[0][0].where.sectionId).toBe(3);
  });

  it('returns a controlled conflict if the save returns no row', async () => {
    const tx = { $queryRaw: jest.fn().mockResolvedValue([]) };
    const prisma = {
      $transaction: jest
        .fn()
        .mockImplementation(
          (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
        ),
    };
    const repository = new ExamStudentMarkRepository(
      prisma as unknown as PrismaService,
      mapper,
    );
    const mark = ExamStudentMark.create({
      examSectionId: 7,
      studentId: 12,
      mark: 0.29,
      createdBy: 1,
    });

    await expect(repository.saveMany([mark], 1)).rejects.toBeInstanceOf(
      ExamStudentMarksSaveConflictError,
    );
  });
});
