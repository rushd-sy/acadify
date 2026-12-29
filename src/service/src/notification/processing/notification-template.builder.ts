import { Injectable } from '@nestjs/common';
import { NotificationType } from 'dtos';
import { PrismaService } from '../../prisma/prisma.service';
import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import type { NotificationDomainEvent } from '../events/notification-event.types';
import type { NotificationTemplate } from './notification-processing.types';

const EXAM_FIELD_LABELS: Record<string, string> = {
  title: 'title',
  date: 'date',
  curriculumId: 'curriculum',
  documentUrl: 'document',
  minScore: 'minimum score',
  maxScore: 'maximum score',
  examTemplateId: 'template',
};

@Injectable()
export class NotificationTemplateBuilder {
  constructor(private readonly prisma: PrismaService) {}

  async build(event: NotificationDomainEvent): Promise<NotificationTemplate> {
    switch (event.eventType) {
      case NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED: {
        const { examId, examTitle, examDate, curriculumId, sections } =
          event.payload;
        const formattedDate = this.formatDate(examDate);
        const sectionNames = sections
          .map((section) => section.sectionName?.trim())
          .filter((name): name is string => Boolean(name));
        const sectionsSuffix =
          sectionNames.length > 0 ? ` for ${sectionNames.join(', ')}` : '';

        return {
          type: NotificationType.EXAM_SCHEDULED,
          title: 'New exam scheduled',
          message: `Exam "${examTitle}" has been scheduled on ${formattedDate}${sectionsSuffix}.`,
          metadata: {
            examId,
            examTitle,
            examDate,
            curriculumId,
            sectionIds: sections.map((section) => section.sectionId),
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.EXAM_UPDATED: {
        const {
          examId,
          examTitle,
          examDate,
          curriculumId,
          minScore,
          maxScore,
          changedFields,
        } = event.payload;
        const labels = changedFields.map(
          (field) => EXAM_FIELD_LABELS[field] ?? field,
        );
        const detailsSuffix =
          labels.length > 0 ? ` (${labels.join(', ')})` : '';

        return {
          type: NotificationType.EXAM_UPDATED,
          title: 'Exam updated',
          message: `Exam "${examTitle}" has been updated${detailsSuffix}.`,
          metadata: {
            examId,
            examTitle,
            examDate,
            curriculumId,
            minScore,
            maxScore,
            changedFields,
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.EXAM_DELETED: {
        const { examId, examTitle, examDate, curriculumId, sectionIds } =
          event.payload;
        const formattedDate = this.formatDate(examDate);

        return {
          type: NotificationType.EXAM_CANCELLED,
          title: 'Exam cancelled',
          message: `Exam "${examTitle}" scheduled for ${formattedDate} has been cancelled.`,
          metadata: {
            examId,
            examTitle,
            examDate,
            curriculumId,
            sectionIds,
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED: {
        const { examId, examTitle, examDate, curriculumId, sectionId } =
          event.payload;
        const sectionName = await this.findSectionName(sectionId);
        const sectionLabel = sectionName
          ? `Section "${sectionName}"`
          : `Section #${sectionId}`;

        return {
          type: NotificationType.EXAM_SECTION_REMOVED,
          title: 'Removed from exam',
          message: `${sectionLabel} has been removed from exam "${examTitle}".`,
          metadata: {
            examId,
            examTitle,
            examDate,
            curriculumId,
            sectionId,
            sectionName,
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED: {
        const {
          sectionId,
          sectionName,
          academicYear,
          teacherId,
          curriculumId,
        } = event.payload;
        const curriculumName = await this.findCurriculumName(curriculumId);
        const curriculumLabel = curriculumName
          ? `"${curriculumName}"`
          : `curriculum #${curriculumId}`;

        return {
          type: NotificationType.TEACHER_CURRICULUM_ASSIGNED,
          title: 'New teaching assignment',
          message: `You have been assigned to teach ${curriculumLabel} for section "${sectionName}" (${academicYear}).`,
          metadata: {
            sectionId,
            sectionName,
            academicYear,
            teacherId,
            curriculumId,
            curriculumName,
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED: {
        const {
          sectionId,
          sectionName,
          academicYear,
          teacherId,
          curriculumId,
        } = event.payload;
        const curriculumName = await this.findCurriculumName(curriculumId);
        const curriculumLabel = curriculumName
          ? `"${curriculumName}"`
          : `curriculum #${curriculumId}`;

        return {
          type: NotificationType.TEACHER_CURRICULUM_REMOVED,
          title: 'Teaching assignment removed',
          message: `You have been removed from teaching ${curriculumLabel} for section "${sectionName}" (${academicYear}).`,
          metadata: {
            sectionId,
            sectionName,
            academicYear,
            teacherId,
            curriculumId,
            curriculumName,
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.STUDENT_CREATED: {
        const { studentId } = event.payload;
        const fullName = await this.findActiveUserFullName(studentId);
        const greeting = fullName
          ? `Welcome, ${fullName}!`
          : 'Welcome to Acadify!';

        return {
          type: NotificationType.STUDENT_CREATED,
          title: 'Welcome to Acadify',
          message: `${greeting} Your student account has been created.`,
          metadata: {
            studentId,
            actorUserId: event.payload.actorUserId,
          },
        };
      }

      case NOTIFICATION_EVENT_TYPES.TEACHER_CREATED: {
        const { teacherId } = event.payload;
        const fullName = await this.findActiveUserFullName(teacherId);
        const greeting = fullName
          ? `Welcome, ${fullName}!`
          : 'Welcome to Acadify!';

        return {
          type: NotificationType.TEACHER_CREATED,
          title: 'Welcome to Acadify',
          message: `${greeting} Your teacher account has been created.`,
          metadata: {
            teacherId,
            actorUserId: event.payload.actorUserId,
          },
        };
      }
    }
  }

  private async findSectionName(sectionId: number): Promise<string | null> {
    const section = await this.prisma.section.findUnique({
      where: { id: sectionId },
      select: { name: true },
    });
    return section?.name ?? null;
  }

  private async findCurriculumName(
    curriculumId: number,
  ): Promise<string | null> {
    const curriculum = await this.prisma.curriculum.findUnique({
      where: { id: curriculumId },
      select: { name: true },
    });
    return curriculum?.name ?? null;
  }

  private async findActiveUserFullName(userId: number): Promise<string | null> {
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        archivedAt: null,
      },
      select: {
        firstName: true,
        lastName: true,
      },
    });
    if (!user) {
      return null;
    }

    const fullName = `${user.firstName} ${user.lastName}`.trim();
    return fullName || null;
  }

  private formatDate(isoDate: string): string {
    const parsed = new Date(isoDate);
    if (Number.isNaN(parsed.getTime())) {
      return isoDate;
    }
    return parsed.toISOString().slice(0, 10);
  }
}
