import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TeacherFeedbackDto } from 'dtos';
import { TeacherFeedbackDomain } from '../domain/teacher-feedback.domain';

export type TeacherFeedbackWithRelations = Prisma.FeedbackGetPayload<{
  include: {
    student: {
      include: {
        user: true;
      };
    };
    generatedByUser: true;
    curriculum: true;
  };
}>;

@Injectable()
export class TeacherFeedbackMapper {
  toDomain(feedback: TeacherFeedbackWithRelations): TeacherFeedbackDomain {
    return TeacherFeedbackDomain.fromPersistence({
      id: feedback.id,
      studentId: feedback.studentId,
      generatedBy: feedback.generatedBy,
      ...(feedback.curriculum
        ? {
            curriculumId: feedback.curriculum.id,
            curriculumName: feedback.curriculum.name,
          }
        : {}),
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
      },
      createdBy: feedback.createdBy,
      createdAt: feedback.createdAt,
      updatedBy: feedback.updatedBy ?? undefined,
      updatedAt: feedback.updatedAt ?? undefined,
      archivedAt: feedback.archivedAt ?? undefined,
    });
  }

  toDto(feedbackDomain: TeacherFeedbackDomain): TeacherFeedbackDto {
    return {
      id: feedbackDomain.id,
      studentId: feedbackDomain.studentId,
      generatedBy: feedbackDomain.generatedBy,
      ...(feedbackDomain.curriculumId !== undefined &&
      feedbackDomain.curriculumName !== undefined
        ? {
            curriculumId: feedbackDomain.curriculumId,
            curriculumName: feedbackDomain.curriculumName,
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
      },
    };
  }

  toDtoList(feedbackDomains: TeacherFeedbackDomain[]): TeacherFeedbackDto[] {
    return feedbackDomains.map((feedback) => this.toDto(feedback));
  }
}
