import 'reflect-metadata';
jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { Logger } from '@nestjs/common';
import { NotificationType } from 'dtos';
import type {
  ConsumerHandle,
  MessageContext,
  MessageHandler,
} from '../../messaging/interfaces/messaging.interfaces';
import type { MessagingService } from '../../messaging/messaging.service';
import {
  ALL_NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_QUEUES,
} from '../events/notification-event.constants';
import type { NotificationEventProcessor } from '../processing/notification-event.processor';
import type { NotificationEventProcessingResult } from '../processing/notification-processing.types';
import {
  InvalidNotificationEventError,
  NotificationEventConsumer,
} from './notification-event.consumer';
import type {
  FailureHandlingOutcome,
  NotificationEventFailureHandler,
} from './notification-event-failure.handler';
import type { TelegramDeliveryJobPublisher } from './telegram-delivery-job.publisher';

describe('NotificationEventConsumer', () => {
  const baseContext: MessageContext = {
    routingKey: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
    exchange: 'acadify.events',
    queue: NOTIFICATION_QUEUES.EVENTS,
    redelivered: false,
    consumerTag: 'ctag-1',
  };

  function createHarness() {
    const cancel = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
    const consumerHandle: ConsumerHandle = {
      queue: NOTIFICATION_QUEUES.EVENTS,
      cancel,
      whenReady: jest.fn().mockResolvedValue(undefined),
      getState: jest.fn().mockReturnValue('active'),
    };

    const isConfigured = jest.fn<boolean, []>().mockReturnValue(true);
    const consume = jest
      .fn<Promise<ConsumerHandle>, [unknown, MessageHandler<unknown>]>()
      .mockResolvedValue(consumerHandle);
    const process = jest.fn<
      Promise<NotificationEventProcessingResult>,
      [unknown]
    >();
    const ensureTopology = jest
      .fn<Promise<void>, []>()
      .mockResolvedValue(undefined);
    const publishJobs = jest
      .fn<Promise<void>, [unknown]>()
      .mockResolvedValue(undefined);
    const ensureRetryTopology = jest
      .fn<Promise<void>, []>()
      .mockResolvedValue(undefined);
    const handleFailure = jest
      .fn<Promise<FailureHandlingOutcome>, [unknown, MessageContext, unknown]>()
      .mockResolvedValue('retry');

    const consumer = new NotificationEventConsumer(
      {
        isConfigured,
        consume,
      } as unknown as MessagingService,
      {
        process,
      } as unknown as NotificationEventProcessor,
      {
        ensureTopology,
        publishJobs,
      } as unknown as TelegramDeliveryJobPublisher,
      {
        ensureRetryTopology,
        handleFailure,
      } as unknown as NotificationEventFailureHandler,
    );

    return {
      consumer,
      isConfigured,
      consume,
      cancel,
      process,
      ensureTopology,
      publishJobs,
      ensureRetryTopology,
      handleFailure,
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('skips consumer registration when RABBITMQ_URL is not configured', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const {
      consumer,
      isConfigured,
      ensureTopology,
      ensureRetryTopology,
      consume,
    } = createHarness();
    isConfigured.mockReturnValue(false);

    await consumer.onModuleInit();

    expect(ensureTopology).not.toHaveBeenCalled();
    expect(ensureRetryTopology).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('RABBITMQ_URL is not configured'),
    );
  });

  it('ensures telegram and retry topology, registers notifications.events consumer with DLQ enabled, and cancels on destroy', async () => {
    const { consumer, ensureTopology, ensureRetryTopology, consume, cancel } =
      createHarness();

    await consumer.onModuleInit();

    expect(ensureTopology).toHaveBeenCalledTimes(1);
    expect(ensureRetryTopology).toHaveBeenCalledTimes(1);
    expect(consume).toHaveBeenCalledWith(
      {
        queue: NOTIFICATION_QUEUES.EVENTS,
        routingKeys: [...ALL_NOTIFICATION_EVENT_TYPES],
        deadLetter: true,
        requeueOnError: true,
        registrationMode: 'background',
      },
      expect.any(Function),
    );

    await consumer.onModuleDestroy();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('processes valid events and publishes outstanding Telegram jobs before returning for ACK', async () => {
    const callOrder: string[] = [];
    const { consumer, process, publishJobs, handleFailure } = createHarness();

    const outstandingJobs = [
      {
        notificationId: 42,
        userId: 10,
        telegramChatId: 'chat-10',
        type: NotificationType.STUDENT_CREATED,
        title: 'Welcome to Acadify',
        message: 'Welcome!',
        eventId: 'evt-1',
        eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        eventKey: 'student.created:evt-1',
      },
    ];

    process.mockImplementation(() => {
      callOrder.push('process');
      return Promise.resolve({
        eventId: 'evt-1',
        eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        eventKey: 'student.created:evt-1',
        recipientCount: 1,
        createdCount: 1,
        duplicateCount: 0,
        outstandingTelegramJobs: outstandingJobs,
      });
    });

    publishJobs.mockImplementation(() => {
      callOrder.push('publishJobs');
      return Promise.resolve();
    });

    await consumer.handleEvent(
      {
        eventId: 'evt-1',
        eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
        occurredAt: '2026-12-30T00:00:00.000Z',
        payload: { studentId: 10, actorUserId: 1 },
      },
      baseContext,
    );

    expect(callOrder).toEqual(['process', 'publishJobs']);
    expect(publishJobs).toHaveBeenCalledWith(outstandingJobs);
    expect(handleFailure).not.toHaveBeenCalled();
  });

  it('routes malformed events through failureHandler and resolves for ACK only after DLQ publish succeeds', async () => {
    const { consumer, process, publishJobs, handleFailure } = createHarness();
    handleFailure.mockResolvedValueOnce('dlq');

    const invalidEvent = {
      eventId: 'evt-bad',
      eventType: 'unknown.event',
      occurredAt: '2026-12-30T00:00:00.000Z',
      payload: { actorUserId: 1 },
    };

    await expect(
      consumer.handleEvent(invalidEvent, baseContext),
    ).resolves.toBeUndefined();

    expect(process).not.toHaveBeenCalled();
    expect(publishJobs).not.toHaveBeenCalled();
    expect(handleFailure).toHaveBeenCalledWith(
      invalidEvent,
      baseContext,
      expect.any(InvalidNotificationEventError),
    );
  });

  it('routes temporary processing or Telegram publish failures through failureHandler before resolving for ACK', async () => {
    const { consumer, process, publishJobs, handleFailure } = createHarness();
    const publishError = new Error('Publish confirm failed');

    process.mockResolvedValue({
      eventId: 'evt-1',
      eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      eventKey: 'student.created:evt-1',
      recipientCount: 1,
      createdCount: 0,
      duplicateCount: 1,
      outstandingTelegramJobs: [
        {
          notificationId: 42,
          userId: 10,
          telegramChatId: 'chat-10',
          type: NotificationType.STUDENT_CREATED,
          title: 'Welcome to Acadify',
          message: 'Welcome!',
          eventId: 'evt-1',
          eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
          eventKey: 'student.created:evt-1',
        },
      ],
    });
    publishJobs.mockRejectedValueOnce(publishError);

    const event = {
      eventId: 'evt-1',
      eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      occurredAt: '2026-12-30T00:00:00.000Z',
      payload: { studentId: 10, actorUserId: 1 },
    };

    await expect(
      consumer.handleEvent(event, { ...baseContext, redelivered: true }),
    ).resolves.toBeUndefined();

    expect(handleFailure).toHaveBeenCalledWith(
      event,
      { ...baseContext, redelivered: true },
      publishError,
    );
  });

  it('rethrows when retry/DLQ publication fails so the original message is NOT acknowledged', async () => {
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { consumer, process, handleFailure } = createHarness();

    process.mockRejectedValueOnce(new Error('DB temporarily unavailable'));
    handleFailure.mockRejectedValueOnce(
      new Error('Failed to confirm retry publish'),
    );

    await expect(
      consumer.handleEvent(
        {
          eventId: 'evt-1',
          eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
          occurredAt: '2026-12-30T00:00:00.000Z',
          payload: { studentId: 10, actorUserId: 1 },
        },
        baseContext,
      ),
    ).rejects.toThrow('Failed to confirm retry publish');

    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('leaving original message unacknowledged'),
    );
  });
});
