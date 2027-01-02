import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TeacherFeedbackDto } from 'dtos';
import { TeacherFeedbackDomain } from '../domain/teacher-feedback.domain';

export const teacherFeedbackInclude = {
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
      teacher: {
        select: {
          userId: true,
          archivedAt: true,
        },
      },
    },
  },
  curriculum: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.FeedbackInclude;

export type TeacherFeedbackWithRelations = Prisma.FeedbackGetPayload<{
  include: typeof teacherFeedbackInclude;
}>;

@Injectable()
export class TeacherFeedbackMapper {
  toDomain(feedback: TeacherFeedbackWithRelations): TeacherFeedbackDomain {
    const props = {
      id: feedback.id,
      studentId: feedback.studentId,
      generatedBy: feedback.generatedBy,
      summary: feedback.summary,
      student: {
        userId: feedback.student.user.id,
        firstName: feedback.student.user.firstName,
        lastName: feedback.student.user.lastName,
        email: feedback.student.user.email,
      },
      generatedByUser: {
        id: feedback.generatedByUser.id,
        firstName: feedback.generatedByUser.firstName,
        lastName: feedback.generatedByUser.lastName,
        email: feedback.generatedByUser.email,
        isTeacher:
          feedback.generatedByUser.teacher !== null &&
          feedback.generatedByUser.teacher.archivedAt === null,
      },
      createdBy: feedback.createdBy,
      createdAt: feedback.createdAt,
      updatedBy: feedback.updatedBy ?? undefined,
      updatedAt: feedback.updatedAt ?? undefined,
      archivedAt: feedback.archivedAt ?? undefined,
    };

    return TeacherFeedbackDomain.fromPersistence(
      feedback.curriculum
        ? {
            ...props,
            curriculumId: feedback.curriculum.id,
            curriculumName: feedback.curriculum.name,
          }
        : props,
    );
  }

  toDto(feedbackDomain: TeacherFeedbackDomain): TeacherFeedbackDto {
    return {
      id: feedbackDomain.id,
      studentId: feedbackDomain.studentId,
      generatedBy: feedbackDomain.generatedBy,
      ...(feedbackDomain.curriculumId !== undefined
        ? {
            curriculumId: feedbackDomain.curriculumId,
            curriculumName: feedbackDomain.curriculumName!,
          }
        : {}),
      summary: feedbackDomain.summary,
      createdAt: feedbackDomain.createdAt,
      student: {
        userId: feedbackDomain.student.userId,
        firstName: feedbackDomain.student.firstName,
        lastName: feedbackDomain.student.lastName,
        email: feedbackDomain.student.email,
      },
      generatedByUser: {
        id: feedbackDomain.generatedByUser.id,
        firstName: feedbackDomain.generatedByUser.firstName,
        lastName: feedbackDomain.generatedByUser.lastName,
        email: feedbackDomain.generatedByUser.email,
        isTeacher: feedbackDomain.generatedByUser.isTeacher,
      },
    };
  }

  toDtoList(feedbackDomains: TeacherFeedbackDomain[]): TeacherFeedbackDto[] {
    return feedbackDomains.map((feedback) => this.toDto(feedback));
  }
}
