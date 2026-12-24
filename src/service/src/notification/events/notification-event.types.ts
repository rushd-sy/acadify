import { randomUUID } from 'crypto';
import type { MessagingEvent } from '../../messaging';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventType,
} from './notification-event.constants';

export interface AssignedExamSectionItem {
  sectionId: number;
  sectionName: string | null;
  startAt: string;
  duration: number;
}

export interface ExamSectionAssignedEventPayload {
  examId: number;
  examTitle: string;
  examDate: string;
  curriculumId: number | null;
  sections: AssignedExamSectionItem[];
  actorUserId: number;
}

export interface ExamUpdatedEventPayload {
  examId: number;
  examTitle: string;
  examDate: string;
  curriculumId: number | null;
  minScore: number;
  maxScore: number;
  changedFields: string[];
  actorUserId: number;
}

export interface ExamDeletedEventPayload {
  examId: number;
  examTitle: string;
  examDate: string;
  curriculumId: number | null;
  sectionIds: number[];
  recipientUserIds: number[];
  actorUserId: number;
}

export interface ExamSectionRemovedEventPayload {
  examId: number;
  examTitle: string;
  examDate: string;
  curriculumId: number | null;
  sectionId: number;
  recipientUserIds: number[];
  actorUserId: number;
}

export interface TeacherCurriculumAssignedEventPayload {
  sectionId: number;
  sectionName: string;
  academicYear: string;
  teacherId: number;
  curriculumId: number;
  actorUserId: number;
}

export interface TeacherCurriculumRemovedEventPayload {
  sectionId: number;
  sectionName: string;
  academicYear: string;
  teacherId: number;
  curriculumId: number;
  recipientUserIds: number[];
  actorUserId: number;
}

export interface StudentCreatedEventPayload {
  studentId: number;
  firstName: string;
  lastName: string;
  email: string;
  actorUserId: number;
}

export interface TeacherCreatedEventPayload {
  teacherId: number;
  firstName: string;
  lastName: string;
  email: string;
  degree: string;
  actorUserId: number;
}

export interface NotificationEventPayloadMap {
  [NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED]: ExamSectionAssignedEventPayload;
  [NOTIFICATION_EVENT_TYPES.EXAM_UPDATED]: ExamUpdatedEventPayload;
  [NOTIFICATION_EVENT_TYPES.EXAM_DELETED]: ExamDeletedEventPayload;
  [NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED]: ExamSectionRemovedEventPayload;
  [NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED]: TeacherCurriculumAssignedEventPayload;
  [NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED]: TeacherCurriculumRemovedEventPayload;
  [NOTIFICATION_EVENT_TYPES.STUDENT_CREATED]: StudentCreatedEventPayload;
  [NOTIFICATION_EVENT_TYPES.TEACHER_CREATED]: TeacherCreatedEventPayload;
}

export type NotificationDomainEvent<
  TEventType extends NotificationEventType = NotificationEventType,
> = MessagingEvent<NotificationEventPayloadMap[TEventType]> & {
  eventType: TEventType;
};

export function createNotificationEvent<
  TEventType extends NotificationEventType,
>(
  eventType: TEventType,
  payload: NotificationEventPayloadMap[TEventType],
): NotificationDomainEvent<TEventType> {
  return {
    eventId: randomUUID(),
    eventType,
    occurredAt: new Date().toISOString(),
    payload,
  };
}
