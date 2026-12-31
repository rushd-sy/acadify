import 'reflect-metadata';
jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { Logger } from '@nestjs/common';
import type {
  MessageContext,
  MessagingEvent,
} from '../../messaging/interfaces/messaging.interfaces';
import type { MessagingService } from '../../messaging/messaging.service';
import { InvalidNotificationDataError } from '../domain/notification.errors';
import {
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_QUEUES,
  NOTIFICATION_RETRY_DEFAULTS,
  NOTIFICATION_RETRY_HEADERS,
} from '../events/notification-event.constants';
import {
  InvalidNotificationEventError,
  NotificationEventFailureHandler,
} from './notification-event-failure.handler';

describe('NotificationEventFailureHandler', () => {
  const sampleEvent: MessagingEvent<unknown> = {
    eventId: 'evt-100',
    eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
    occurredAt: '2026-12-30T00:00:00.000Z',
    payload: { studentId: 10, actorUserId: 1 },
  };

  const baseContext: MessageContext = {
    routingKey: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
    exchange: 'acadify.events',
    queue: NOTIFICATION_QUEUES.EVENTS,
    redelivered: false,
    consumerTag: 'ctag-1',
  };

  function createHarness() {
    const ensureQueueBinding = jest.fn().mockResolvedValue(undefined);
    const publish = jest.fn().mockResolvedValue(undefined);
    const publishToDeadLetterQueue = jest.fn().mockResolvedValue(undefined);

    const handler = new NotificationEventFailureHandler({
      ensureQueueBinding,
      publish,
      publishToDeadLetterQueue,
    } as unknown as MessagingService);

    return { handler, ensureQueueBinding, publish, publishToDeadLetterQueue };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('configures notifications.events.retry dead-lettering back to notifications.events', async () => {
    const { handler, ensureQueueBinding } = createHarness();

    await handler.ensureRetryTopology();

    expect(ensureQueueBinding).toHaveBeenCalledWith({
      queue: NOTIFICATION_QUEUES.EVENTS_RETRY,
      routingKeys: [NOTIFICATION_QUEUES.EVENTS_RETRY],
      durable: true,
      queueType: 'quorum',
      deadLetter: false,
      arguments: {
        'x-dead-letter-exchange': '',
        'x-dead-letter-routing-key': NOTIFICATION_QUEUES.EVENTS,
        'x-dead-letter-strategy': 'at-least-once',
        'x-overflow': 'reject-publish',
      },
    });
  });

  it('computes exponential backoff delays across 7 retries reaching the 5-minute cap', () => {
    const { handler } = createHarness();

    expect(NOTIFICATION_RETRY_DEFAULTS.MAX_RETRIES).toBe(7);
    expect(handler.calculateBackoffDelayMs(1)).toBe(5_000);
    expect(handler.calculateBackoffDelayMs(2)).toBe(10_000);
    expect(handler.calculateBackoffDelayMs(3)).toBe(20_000);
    expect(handler.calculateBackoffDelayMs(4)).toBe(40_000);
    expect(handler.calculateBackoffDelayMs(5)).toBe(80_000);
    expect(handler.calculateBackoffDelayMs(6)).toBe(160_000);
    expect(handler.calculateBackoffDelayMs(7)).toBe(
      NOTIFICATION_RETRY_DEFAULTS.MAX_DELAY_MS,
    );
  });

  it('publishes temporary failures to notifications.events.retry with sanitized error summary (no raw host/PII)', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { handler, publish, publishToDeadLetterQueue } = createHarness();

    const sensitiveDbError = Object.assign(
      new Error(
        'Can not reach database server at db.internal.local:5432 while saving Lina Khoury',
      ),
      { code: 'ETIMEDOUT' },
    );

    const outcome = await handler.handleFailure(
      sampleEvent,
      baseContext,
      sensitiveDbError,
    );

    expect(outcome).toBe('retry');
    expect(publishToDeadLetterQueue).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledWith(
      NOTIFICATION_QUEUES.EVENTS_RETRY,
      sampleEvent,
      {
        mandatory: true,
        expirationMs: 5_000,
        correlationId: 'evt-100',
        headers: {
          [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]: 1,
          [NOTIFICATION_RETRY_HEADERS.LAST_ERROR]:
            'category=timeout, code=ETIMEDOUT',
          [NOTIFICATION_RETRY_HEADERS.FAILED_AT]: expect.any(String) as string,
          [NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY]:
            NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        },
      },
    );

    const loggedLine = warnSpy.mock.calls[0]?.[0] as string;
    expect(loggedLine).toContain('scheduling retry');
    expect(loggedLine).toContain('category=timeout, code=ETIMEDOUT');
    expect(loggedLine).not.toContain('db.internal.local');
    expect(loggedLine).not.toContain('Lina Khoury');
  });

  it('increments exponential backoff on subsequent retries and preserves original routing key', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { handler, publish } = createHarness();

    const retryContext: MessageContext = {
      ...baseContext,
      routingKey: NOTIFICATION_QUEUES.EVENTS,
      headers: {
        [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]: 2,
        [NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY]:
          NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
      },
    };

    const outcome = await handler.handleFailure(
      sampleEvent,
      retryContext,
      new Error('Broker confirm failed'),
    );

    expect(outcome).toBe('retry');
    expect(publish).toHaveBeenCalledWith(
      NOTIFICATION_QUEUES.EVENTS_RETRY,
      sampleEvent,
      expect.objectContaining({
        expirationMs: 20_000,
        headers: expect.objectContaining({
          [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]: 3,
          [NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY]:
            NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
        }) as Record<string, unknown>,
      }),
    );
  });

  it('routes to notifications.events.dlq once retries are exhausted', async () => {
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { handler, publish, publishToDeadLetterQueue } = createHarness();

    const exhaustedContext: MessageContext = {
      ...baseContext,
      headers: {
        [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]:
          NOTIFICATION_RETRY_DEFAULTS.MAX_RETRIES,
      },
    };

    const outcome = await handler.handleFailure(
      sampleEvent,
      exhaustedContext,
      new Error('Still failing after max retries'),
    );

    expect(outcome).toBe('dlq');
    expect(publish).not.toHaveBeenCalled();
    expect(publishToDeadLetterQueue).toHaveBeenCalledWith(
      NOTIFICATION_QUEUES.EVENTS,
      sampleEvent,
      {
        correlationId: 'evt-100',
        headers: {
          [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]: 7,
          [NOTIFICATION_RETRY_HEADERS.LAST_ERROR]: 'category=unexpected_error',
          [NOTIFICATION_RETRY_HEADERS.FAILED_AT]: expect.any(String) as string,
          [NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY]:
            NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        },
      },
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('reason=retries_exhausted'),
    );
  });

  it('routes non-retryable validation errors directly to DLQ without retrying', async () => {
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { handler, publish, publishToDeadLetterQueue } = createHarness();

    const outcome1 = await handler.handleFailure(
      sampleEvent,
      baseContext,
      new InvalidNotificationEventError('unknown.event', 'evt-100'),
    );
    const outcome2 = await handler.handleFailure(
      sampleEvent,
      baseContext,
      new InvalidNotificationDataError('Invalid notification payload'),
    );

    expect(outcome1).toBe('dlq');
    expect(outcome2).toBe('dlq');
    expect(publish).not.toHaveBeenCalled();
    expect(publishToDeadLetterQueue).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('reason=non_retryable'),
    );
  });

  it('propagates errors when retry or DLQ publishing cannot be confirmed', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { handler, publish } = createHarness();
    publish.mockRejectedValueOnce(new Error('Broker down'));

    await expect(
      handler.handleFailure(
        sampleEvent,
        baseContext,
        new Error('Temporary failure'),
      ),
    ).rejects.toThrow('Broker down');
  });
});
