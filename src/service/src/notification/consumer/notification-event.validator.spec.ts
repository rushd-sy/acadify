import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import { isValidNotificationDomainEvent } from './notification-event.validator';

describe('isValidNotificationDomainEvent', () => {
  const occurredAt = '2026-12-30T00:00:00.000Z';

  it('accepts valid payloads for supported notification events', () => {
    expect(
      isValidNotificationDomainEvent({
        eventId: 'evt-1',
        eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        occurredAt,
        payload: { studentId: 10, actorUserId: 1 },
      }),
    ).toBe(true);

    expect(
      isValidNotificationDomainEvent({
        eventId: 'evt-2',
        eventType: NOTIFICATION_EVENT_TYPES.EXAM_DELETED,
        occurredAt,
        payload: {
          examId: 5,
          examTitle: 'Midterm',
          examDate: occurredAt,
          curriculumId: null,
          sectionIds: [1, 2],
          recipientUserIds: [10, 20],
          actorUserId: 1,
        },
      }),
    ).toBe(true);

    expect(
      isValidNotificationDomainEvent({
        eventId: 'evt-3',
        eventType: NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
        occurredAt,
        payload: {
          examId: 5,
          examTitle: 'Midterm',
          examDate: occurredAt,
          curriculumId: 3,
          sections: [
            {
              sectionId: 2,
              sectionName: 'Section A',
              startAt: occurredAt,
              duration: 60,
            },
          ],
          actorUserId: 1,
        },
      }),
    ).toBe(true);
  });

  it('rejects unknown event types or malformed payloads', () => {
    expect(
      isValidNotificationDomainEvent({
        eventId: 'evt-x',
        eventType: 'unknown.event',
        occurredAt,
        payload: { actorUserId: 1 },
      }),
    ).toBe(false);

    expect(
      isValidNotificationDomainEvent({
        eventId: 'evt-bad',
        eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        occurredAt,
        payload: { studentId: -1, actorUserId: 1 },
      }),
    ).toBe(false);

    expect(
      isValidNotificationDomainEvent({
        eventId: 'evt-null',
        eventType: NOTIFICATION_EVENT_TYPES.TEACHER_CREATED,
        occurredAt,
        payload: null,
      }),
    ).toBe(false);
  });
});
