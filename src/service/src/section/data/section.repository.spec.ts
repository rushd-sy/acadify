import type { PrismaService } from '../../prisma/prisma.service';
import type { SectionPersistenceMapper } from '../mappers/section.persistence.mapper';
import { SectionRepository } from './section.repository';

describe('SectionRepository.findActiveRecipientUserIdsBySectionIds', () => {
  let studentSectionFindMany: jest.Mock;
  let sectionCurriculumTeacherFindMany: jest.Mock;
  let repository: SectionRepository;

  beforeEach(() => {
    studentSectionFindMany = jest.fn();
    sectionCurriculumTeacherFindMany = jest.fn();

    const prisma = {
      studentSection: {
        findMany: studentSectionFindMany,
      },
      sectionCurriculumTeacher: {
        findMany: sectionCurriculumTeacherFindMany,
      },
    } as unknown as PrismaService;

    repository = new SectionRepository(prisma, {} as SectionPersistenceMapper);
  });

  it('returns an empty array without querying Prisma when sectionIds is empty', async () => {
    const result = await repository.findActiveRecipientUserIdsBySectionIds([]);

    expect(result).toEqual([]);
    expect(studentSectionFindMany).not.toHaveBeenCalled();
    expect(sectionCurriculumTeacherFindMany).not.toHaveBeenCalled();
  });

  it('returns deduplicated, sorted active student and teacher user IDs without curriculum filter when curriculumId is null', async () => {
    studentSectionFindMany.mockResolvedValue([
      { studentId: 30 },
      { studentId: 10 },
      { studentId: 30 },
    ]);
    sectionCurriculumTeacherFindMany.mockResolvedValue([
      { userId: 20 },
      { userId: 10 },
    ]);

    const result = await repository.findActiveRecipientUserIdsBySectionIds(
      [5, 2, 5],
      null,
    );

    expect(result).toEqual([10, 20, 30]);
    expect(studentSectionFindMany).toHaveBeenCalledWith({
      where: {
        sectionId: { in: [5, 2] },
        archivedAt: null,
        section: { archivedAt: null },
        student: {
          archivedAt: null,
          user: { archivedAt: null },
        },
      },
      select: { studentId: true },
    });
    expect(sectionCurriculumTeacherFindMany).toHaveBeenCalledWith({
      where: {
        sectionId: { in: [5, 2] },
        archivedAt: null,
        section: { archivedAt: null },
        teacher: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        curriculum: { archivedAt: null },
      },
      select: { userId: true },
    });
  });

  it('filters teacher assignments by curriculumId when provided', async () => {
    studentSectionFindMany.mockResolvedValue([{ studentId: 15 }]);
    sectionCurriculumTeacherFindMany.mockResolvedValue([{ userId: 42 }]);

    const result = await repository.findActiveRecipientUserIdsBySectionIds(
      [8],
      7,
    );

    expect(result).toEqual([15, 42]);
    expect(sectionCurriculumTeacherFindMany).toHaveBeenCalledWith({
      where: {
        sectionId: { in: [8] },
        curriculumId: 7,
        archivedAt: null,
        section: { archivedAt: null },
        teacher: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        curriculum: { archivedAt: null },
      },
      select: { userId: true },
    });
  });
});
