import type { MessagingEvent } from '../../messaging/interfaces/messaging.interfaces';
import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import type { NotificationDomainEvent } from '../events/notification-event.types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullablePositiveInteger(value: unknown): value is number | null {
  return value === null || isPositiveInteger(value);
}

function isPositiveIntegerArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(isPositiveInteger);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isNonEmptyString);
}

function isAssignedExamSectionItem(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isPositiveInteger(value.sectionId) &&
    (value.sectionName === null || typeof value.sectionName === 'string') &&
    isNonEmptyString(value.startAt) &&
    isPositiveInteger(value.duration)
  );
}

export function isValidNotificationDomainEvent(
  event: MessagingEvent<unknown>,
): event is NotificationDomainEvent {
  if (!isRecord(event.payload)) {
    return false;
  }

  const payload = event.payload;
  if (!isPositiveInteger(payload.actorUserId)) {
    return false;
  }

  switch (event.eventType) {
    case NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED:
      return (
        isPositiveInteger(payload.examId) &&
        isNonEmptyString(payload.examTitle) &&
        isNonEmptyString(payload.examDate) &&
        isNullablePositiveInteger(payload.curriculumId) &&
        Array.isArray(payload.sections) &&
        payload.sections.every(isAssignedExamSectionItem)
      );

    case NOTIFICATION_EVENT_TYPES.EXAM_UPDATED:
      return (
        isPositiveInteger(payload.examId) &&
        isNonEmptyString(payload.examTitle) &&
        isNonEmptyString(payload.examDate) &&
        isNullablePositiveInteger(payload.curriculumId) &&
        typeof payload.minScore === 'number' &&
        Number.isFinite(payload.minScore) &&
        typeof payload.maxScore === 'number' &&
        Number.isFinite(payload.maxScore) &&
        isStringArray(payload.changedFields)
      );

    case NOTIFICATION_EVENT_TYPES.EXAM_DELETED:
      return (
        isPositiveInteger(payload.examId) &&
        isNonEmptyString(payload.examTitle) &&
        isNonEmptyString(payload.examDate) &&
        isNullablePositiveInteger(payload.curriculumId) &&
        isPositiveIntegerArray(payload.sectionIds) &&
        isPositiveIntegerArray(payload.recipientUserIds)
      );

    case NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED:
      return (
        isPositiveInteger(payload.examId) &&
        isNonEmptyString(payload.examTitle) &&
        isNonEmptyString(payload.examDate) &&
        isNullablePositiveInteger(payload.curriculumId) &&
        isPositiveInteger(payload.sectionId) &&
        isPositiveIntegerArray(payload.recipientUserIds)
      );

    case NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED:
    case NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED:
      return (
        isPositiveInteger(payload.sectionId) &&
        isNonEmptyString(payload.sectionName) &&
        isNonEmptyString(payload.academicYear) &&
        isPositiveInteger(payload.teacherId) &&
        isPositiveInteger(payload.curriculumId)
      );

    case NOTIFICATION_EVENT_TYPES.STUDENT_CREATED:
      return isPositiveInteger(payload.studentId);

    case NOTIFICATION_EVENT_TYPES.TEACHER_CREATED:
      return isPositiveInteger(payload.teacherId);

    default:
      return false;
  }
}
