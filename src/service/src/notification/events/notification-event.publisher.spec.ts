jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { Logger } from '@nestjs/common';
import type { MessagingEvent, MessagingService } from '../../messaging';
import { NOTIFICATION_EVENT_TYPES } from './notification-event.constants';
import { NotificationEventPublisher } from './notification-event.publisher';

describe('NotificationEventPublisher', () => {
  let messagingService: jest.Mocked<Pick<MessagingService, 'publish'>>;
  let publisher: NotificationEventPublisher;

  beforeEach(() => {
    messagingService = {
      publish: jest.fn().mockResolvedValue(undefined),
    };
    publisher = new NotificationEventPublisher(
      messagingService as unknown as MessagingService,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('publishes exam.section.assigned with a valid event envelope and mandatory=false', async () => {
    const payload = {
      examId: 10,
      examTitle: 'Midterm Math',
      examDate: '2026-05-01T09:00:00.000Z',
      curriculumId: 3,
      sections: [
        {
          sectionId: 2,
          sectionName: 'Grade 10 - A',
          startAt: '2026-05-01T09:00:00.000Z',
          duration: 90,
        },
      ],
      actorUserId: 1,
    };

    await publisher.publishExamSectionAssigned(payload);

    expect(messagingService.publish).toHaveBeenCalledTimes(1);
    const [routingKey, event, options] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED);
    expect(options).toEqual({ mandatory: false });
    expectEnvelope(
      event,
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
      payload,
    );
  });

  it('publishes exam.updated', async () => {
    const payload = {
      examId: 10,
      examTitle: 'Updated Midterm Math',
      examDate: '2026-05-02T09:00:00.000Z',
      curriculumId: 3,
      minScore: 0,
      maxScore: 100,
      changedFields: ['title', 'date'],
      actorUserId: 1,
    };

    await publisher.publishExamUpdated(payload);

    const [routingKey, event, options] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.EXAM_UPDATED);
    expect(options).toEqual({ mandatory: false });
    expectEnvelope(event, NOTIFICATION_EVENT_TYPES.EXAM_UPDATED, payload);
  });

  it('publishes exam.deleted with preserved recipients', async () => {
    const payload = {
      examId: 10,
      examTitle: 'Midterm Math',
      examDate: '2026-05-01T09:00:00.000Z',
      curriculumId: 3,
      sectionIds: [2, 4],
      recipientUserIds: [11, 12, 20],
      actorUserId: 1,
    };

    await publisher.publishExamDeleted(payload);

    const [routingKey, event] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.EXAM_DELETED);
    expectEnvelope(event, NOTIFICATION_EVENT_TYPES.EXAM_DELETED, payload);
  });

  it('publishes exam.section.removed with preserved recipients', async () => {
    const payload = {
      examId: 10,
      examTitle: 'Midterm Math',
      examDate: '2026-05-01T09:00:00.000Z',
      curriculumId: 3,
      sectionId: 2,
      recipientUserIds: [11, 20],
      actorUserId: 1,
    };

    await publisher.publishExamSectionRemoved(payload);

    const [routingKey, event] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED);
    expectEnvelope(
      event,
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED,
      payload,
    );
  });

  it('publishes teacher.curriculum.assigned', async () => {
    const payload = {
      sectionId: 2,
      sectionName: 'Grade 10 - A',
      academicYear: '2026/2027',
      teacherId: 20,
      curriculumId: 3,
      actorUserId: 1,
    };

    await publisher.publishTeacherCurriculumAssigned(payload);

    const [routingKey, event] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED,
    );
    expectEnvelope(
      event,
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED,
      payload,
    );
  });

  it('publishes teacher.curriculum.removed with preserved recipientUserIds', async () => {
    const payload = {
      sectionId: 2,
      sectionName: 'Grade 10 - A',
      academicYear: '2026/2027',
      teacherId: 20,
      curriculumId: 3,
      recipientUserIds: [20],
      actorUserId: 1,
    };

    await publisher.publishTeacherCurriculumRemoved(payload);

    const [routingKey, event] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
    );
    expectEnvelope(
      event,
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
      payload,
    );
  });

  it('publishes student.created', async () => {
    const payload = {
      studentId: 15,
      firstName: 'Sara',
      lastName: 'Ahmad',
      email: 'sara@example.com',
      actorUserId: 1,
    };

    await publisher.publishStudentCreated(payload);

    const [routingKey, event] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.STUDENT_CREATED);
    expectEnvelope(event, NOTIFICATION_EVENT_TYPES.STUDENT_CREATED, payload);
  });

  it('publishes teacher.created', async () => {
    const payload = {
      teacherId: 22,
      firstName: 'Omar',
      lastName: 'Hassan',
      email: 'omar@example.com',
      degree: 'MSc Mathematics',
      actorUserId: 1,
    };

    await publisher.publishTeacherCreated(payload);

    const [routingKey, event] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.TEACHER_CREATED);
    expectEnvelope(event, NOTIFICATION_EVENT_TYPES.TEACHER_CREATED, payload);
  });

  it('logs and swallows broker errors so committed DB operations are not broken', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    messagingService.publish.mockRejectedValueOnce(
      new Error('RabbitMQ connection unavailable'),
    );

    await expect(
      publisher.publishStudentCreated({
        studentId: 15,
        firstName: 'Sara',
        lastName: 'Ahmad',
        email: 'sara@example.com',
        actorUserId: 1,
      }),
    ).resolves.toBeUndefined();

    expect(loggerSpy).toHaveBeenCalledWith(
      expect.stringContaining('Failed to publish notification event'),
    );
  });
});

function expectEnvelope(
  event: MessagingEvent,
  expectedType: string,
  expectedPayload: unknown,
): void {
  expect(typeof event.eventId).toBe('string');
  expect(event.eventId.length).toBeGreaterThan(0);
  expect(event.eventType).toBe(expectedType);
  expect(Number.isNaN(Date.parse(event.occurredAt))).toBe(false);
  expect(event.payload).toEqual(expectedPayload);
}
