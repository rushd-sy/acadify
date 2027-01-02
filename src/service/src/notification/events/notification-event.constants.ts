export const NOTIFICATION_EVENT_TYPES = {
  EXAM_SECTION_ASSIGNED: 'exam.section.assigned',
  EXAM_UPDATED: 'exam.updated',
  EXAM_DELETED: 'exam.deleted',
  EXAM_SECTION_REMOVED: 'exam.section.removed',
  TEACHER_CURRICULUM_ASSIGNED: 'teacher.curriculum.assigned',
  TEACHER_CURRICULUM_REMOVED: 'teacher.curriculum.removed',
  STUDENT_CREATED: 'student.created',
  TEACHER_CREATED: 'teacher.created',
} as const;

export type NotificationEventType =
  (typeof NOTIFICATION_EVENT_TYPES)[keyof typeof NOTIFICATION_EVENT_TYPES];

export const ALL_NOTIFICATION_EVENT_TYPES: readonly NotificationEventType[] =
  Object.values(NOTIFICATION_EVENT_TYPES);

export const NOTIFICATION_QUEUES = {
  EVENTS: 'notifications.events',
  EVENTS_RETRY: 'notifications.events.retry',
  EVENTS_DLQ: 'notifications.events.dlq',
  TELEGRAM: 'notifications.telegram',
} as const;

export const NOTIFICATION_RETRY_HEADERS = {
  RETRY_COUNT: 'x-retry-count',
  LAST_ERROR: 'x-last-error',
  FAILED_AT: 'x-failed-at',
  ORIGINAL_ROUTING_KEY: 'x-original-routing-key',
} as const;

export const NOTIFICATION_RETRY_DEFAULTS = {
  MAX_RETRIES: 7,
  INITIAL_DELAY_MS: 5_000,
  BACKOFF_MULTIPLIER: 2,
  MAX_DELAY_MS: 300_000,
} as const;
