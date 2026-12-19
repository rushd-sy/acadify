import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TeacherFeedbackDomain } from '../domain/teacher-feedback.domain';
import {
  TeacherFeedbackMapper,
  teacherFeedbackInclude,
} from '../mappers/teacher-feedback.mapper';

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
      include: teacherFeedbackInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return feedbackEntries.map((entry) => this.mapper.toDomain(entry));
  }

  async isStudentActive(studentId: number): Promise<boolean> {
    const student = await this.prisma.student.findFirst({
      where: {
        userId: studentId,
        archivedAt: null,
        user: {
          archivedAt: null,
        },
      },
      select: {
        userId: true,
      },
    });

    return student !== null;
  }

  async create(input: {
    studentId: number;
    generatedBy: number;
    curriculumId?: number;
    summary: string;
    createdBy: number;
  }): Promise<TeacherFeedbackDomain> {
    const feedback = await this.prisma.feedback.create({
      data: {
        studentId: input.studentId,
        generatedBy: input.generatedBy,
        ...(input.curriculumId !== undefined
          ? { curriculumId: input.curriculumId }
          : {}),
        summary: input.summary,
        createdBy: input.createdBy,
      },
      include: teacherFeedbackInclude,
    });

    return this.mapper.toDomain(feedback);
  }
}
