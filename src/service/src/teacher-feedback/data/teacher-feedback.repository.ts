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

  async findActiveAssignment(
    assignmentId: number,
    teacherId: number,
  ): Promise<{
    id: number;
    sectionId: number;
    curriculumId: number;
  } | null> {
    return this.prisma.sectionCurriculumTeacher.findFirst({
      where: {
        id: assignmentId,
        userId: teacherId,
        archivedAt: null,
        teacher: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        section: { archivedAt: null },
        curriculum: { archivedAt: null },
      },
      select: {
        id: true,
        sectionId: true,
        curriculumId: true,
      },
    });
  }

  async isStudentAssigned(
    studentId: number,
    sectionId: number,
  ): Promise<boolean> {
    const studentSection = await this.prisma.studentSection.findFirst({
      where: {
        studentId,
        sectionId,
        archivedAt: null,
        section: { archivedAt: null },
        student: {
          archivedAt: null,
          user: { archivedAt: null },
        },
      },
      select: { id: true },
    });

    return studentSection !== null;
  }

  async create(input: {
    studentId: number;
    generatedBy: number;
    curriculumId: number;
    sectionCurriculumTeacherId: number;
    summary: string;
    createdBy: number;
  }): Promise<TeacherFeedbackDomain> {
    const feedback = await this.prisma.feedback.create({
      data: {
        studentId: input.studentId,
        generatedBy: input.generatedBy,
        curriculumId: input.curriculumId,
        sectionCurriculumTeacherId: input.sectionCurriculumTeacherId,
        summary: input.summary,
        createdBy: input.createdBy,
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
    });

    return this.mapper.toDomain(feedback);
  }
}
