import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class SectionRecipientQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async findActiveRecipientUserIdsBySectionIds(
    sectionIds: number[],
    curriculumId?: number | null,
  ): Promise<number[]> {
    const uniqueSectionIds = Array.from(new Set(sectionIds));
    if (uniqueSectionIds.length === 0) {
      return [];
    }

    const [studentRecords, teacherRecords] = await Promise.all([
      this.prisma.studentSection.findMany({
        where: {
          sectionId: { in: uniqueSectionIds },
          archivedAt: null,
          section: { archivedAt: null },
          student: {
            archivedAt: null,
            user: { archivedAt: null },
          },
        },
        select: { studentId: true },
      }),
      this.prisma.sectionCurriculumTeacher.findMany({
        where: {
          sectionId: { in: uniqueSectionIds },
          ...(curriculumId != null ? { curriculumId } : {}),
          archivedAt: null,
          section: { archivedAt: null },
          teacher: {
            archivedAt: null,
            user: { archivedAt: null },
          },
          curriculum: { archivedAt: null },
        },
        select: { userId: true },
      }),
    ]);

    const recipientIds = new Set<number>();
    for (const record of studentRecords) {
      recipientIds.add(record.studentId);
    }
    for (const record of teacherRecords) {
      recipientIds.add(record.userId);
    }

    return Array.from(recipientIds).sort((a, b) => a - b);
  }
}
