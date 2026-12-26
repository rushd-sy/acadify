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

  it('publishes an event with a valid envelope and tight publish options', async () => {
    const payload = {
      studentId: 15,
      actorUserId: 1,
    };

    await publisher.publish(NOTIFICATION_EVENT_TYPES.STUDENT_CREATED, payload);

    expect(messagingService.publish).toHaveBeenCalledTimes(1);
    const [routingKey, event, options] = messagingService.publish.mock.calls[0];
    expect(routingKey).toBe(NOTIFICATION_EVENT_TYPES.STUDENT_CREATED);
    expect(options).toEqual({
      mandatory: false,
      maxAttempts: 1,
      timeoutMs: 1000,
    });
    expectEnvelope(event, NOTIFICATION_EVENT_TYPES.STUDENT_CREATED, payload);
  });

  it('logs and swallows broker errors so committed DB operations are not broken', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    messagingService.publish.mockRejectedValueOnce(
      new Error('RabbitMQ connection unavailable'),
    );

    await expect(
      publisher.publish(NOTIFICATION_EVENT_TYPES.STUDENT_CREATED, {
        studentId: 15,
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
