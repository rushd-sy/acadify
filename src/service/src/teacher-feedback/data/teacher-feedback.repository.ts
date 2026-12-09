import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TeacherFeedbackDomain } from '../domain/teacher-feedback.domain';
import { TeacherFeedbackMapper } from '../mappers/teacher-feedback.mapper';

@Injectable()
export class TeacherFeedbackRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: TeacherFeedbackMapper,
  ) {}

  async findAll(): Promise<TeacherFeedbackDomain[]> {
    const feedbackEntries = await this.prisma.feedback.findMany({
      where: {
        archivedAt: null,
        student: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        generatedByUser: {
          archivedAt: null,
        },
      },
      include: {
        student: {
          include: {
            user: true,
          },
        },
        generatedByUser: true,
        curriculum: true,
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return feedbackEntries.map((entry) => this.mapper.toDomain(entry));
  }
}
