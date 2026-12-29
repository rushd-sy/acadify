import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import type { NotificationDomainEvent } from '../events/notification-event.types';

@Injectable()
export class NotificationRecipientResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolveRecipientUserIds(
    event: NotificationDomainEvent,
  ): Promise<number[]> {
    switch (event.eventType) {
      case NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED: {
        const sectionIds = event.payload.sections.map(
          (section) => section.sectionId,
        );
        return this.findActiveSectionRecipientUserIds(
          sectionIds,
          event.payload.curriculumId,
        );
      }

      case NOTIFICATION_EVENT_TYPES.EXAM_UPDATED: {
        const examSections = await this.prisma.examSection.findMany({
          where: {
            examId: event.payload.examId,
            archivedAt: null,
            exam: { archivedAt: null },
            section: { archivedAt: null },
          },
          select: { sectionId: true },
        });
        const sectionIds = examSections.map((section) => section.sectionId);
        return this.findActiveSectionRecipientUserIds(
          sectionIds,
          event.payload.curriculumId,
        );
      }

      case NOTIFICATION_EVENT_TYPES.EXAM_DELETED:
      case NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED:
        return this.findActiveUserIds(event.payload.recipientUserIds);

      case NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED:
      case NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED:
      case NOTIFICATION_EVENT_TYPES.TEACHER_CREATED:
        return this.findActiveTeacherUserIds([event.payload.teacherId]);

      case NOTIFICATION_EVENT_TYPES.STUDENT_CREATED:
        return this.findActiveStudentUserIds([event.payload.studentId]);
    }
  }

  private async findActiveSectionRecipientUserIds(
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

    return this.sortUnique([
      ...studentRecords.map((record) => record.studentId),
      ...teacherRecords.map((record) => record.userId),
    ]);
  }

  private async findActiveUserIds(userIds: number[]): Promise<number[]> {
    const uniqueUserIds = Array.from(new Set(userIds));
    if (uniqueUserIds.length === 0) {
      return [];
    }

    const users = await this.prisma.user.findMany({
      where: {
        id: { in: uniqueUserIds },
        archivedAt: null,
      },
      select: { id: true },
    });

    return this.sortUnique(users.map((user) => user.id));
  }

  private async findActiveTeacherUserIds(
    teacherIds: number[],
  ): Promise<number[]> {
    const uniqueTeacherIds = Array.from(new Set(teacherIds));
    if (uniqueTeacherIds.length === 0) {
      return [];
    }

    const teachers = await this.prisma.teacher.findMany({
      where: {
        userId: { in: uniqueTeacherIds },
        archivedAt: null,
        user: { archivedAt: null },
      },
      select: { userId: true },
    });

    return this.sortUnique(teachers.map((teacher) => teacher.userId));
  }

  private async findActiveStudentUserIds(
    studentIds: number[],
  ): Promise<number[]> {
    const uniqueStudentIds = Array.from(new Set(studentIds));
    if (uniqueStudentIds.length === 0) {
      return [];
    }

    const students = await this.prisma.student.findMany({
      where: {
        userId: { in: uniqueStudentIds },
        archivedAt: null,
        user: { archivedAt: null },
      },
      select: { userId: true },
    });

    return this.sortUnique(students.map((student) => student.userId));
  }

  private sortUnique(ids: number[]): number[] {
    return Array.from(new Set(ids)).sort((a, b) => a - b);
  }
}
