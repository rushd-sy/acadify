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

  async findById(id: number): Promise<TeacherFeedbackDomain | null> {
    const feedback = await this.prisma.feedback.findFirst({
      where: {
        id,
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
    });

    return feedback ? this.mapper.toDomain(feedback) : null;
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

  async findActiveById(id: number): Promise<TeacherFeedbackDomain | null> {
    const feedback = await this.prisma.feedback.findFirst({
      where: {
        id,
        archivedAt: null,
      },
      include: teacherFeedbackInclude,
    });

    return feedback ? this.mapper.toDomain(feedback) : null;
  }

  async isCurriculumActive(curriculumId: number): Promise<boolean> {
    const curriculum = await this.prisma.curriculum.findFirst({
      where: {
        id: curriculumId,
        archivedAt: null,
      },
      select: {
        id: true,
      },
    });

    return curriculum !== null;
  }

  async isTeacherActive(userId: number): Promise<boolean> {
    const teacher = await this.prisma.teacher.findFirst({
      where: {
        userId,
        archivedAt: null,
        user: {
          archivedAt: null,
        },
      },
      select: {
        userId: true,
      },
    });

    return teacher !== null;
  }

  async deleteById(id: number, ownerUserId: number): Promise<boolean> {
    const result = await this.prisma.feedback.updateMany({
      where: {
        id,
        generatedBy: ownerUserId,
        archivedAt: null,
      },
      data: {
        archivedAt: new Date(),
        updatedBy: ownerUserId,
      },
    });

    return result.count > 0;
  }

  async update(
    id: number,
    input: {
      summary?: string;
      studentId?: number;
      curriculumId?: number | null;
      updatedBy: number;
    },
  ): Promise<TeacherFeedbackDomain> {
    const feedback = await this.prisma.feedback.update({
      where: {
        id,
      },
      data: {
        ...(input.summary !== undefined ? { summary: input.summary } : {}),
        ...(input.studentId !== undefined
          ? { studentId: input.studentId }
          : {}),
        ...(input.curriculumId !== undefined
          ? { curriculumId: input.curriculumId }
          : {}),
        updatedBy: input.updatedBy,
      },
      include: teacherFeedbackInclude,
    });
    return this.mapper.toDomain(feedback);
  }
}
