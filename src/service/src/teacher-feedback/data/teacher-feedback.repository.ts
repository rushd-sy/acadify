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
          select: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
        generatedByUser: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        curriculum: {
          select: { id: true, name: true },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return feedbackEntries.map((entry) => this.mapper.toDomain(entry));
  }
}
