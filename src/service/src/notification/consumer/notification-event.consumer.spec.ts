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
    );

    return {
      consumer,
      isConfigured,
      consume,
      cancel,
      process,
      ensureTopology,
      publishJobs,
    };
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('skips consumer registration when RABBITMQ_URL is not configured', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const { consumer, isConfigured, ensureTopology, consume } = createHarness();
    isConfigured.mockReturnValue(false);

    await consumer.onModuleInit();

    expect(ensureTopology).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('RABBITMQ_URL is not configured'),
    );
  });

  it('ensures telegram topology, registers notifications.events consumer with all 8 routing keys, and cancels on destroy', async () => {
    const { consumer, ensureTopology, consume, cancel } = createHarness();

    await consumer.onModuleInit();

    expect(ensureTopology).toHaveBeenCalledTimes(1);
    expect(consume).toHaveBeenCalledWith(
      {
        queue: NOTIFICATION_QUEUES.EVENTS,
        routingKeys: [...ALL_NOTIFICATION_EVENT_TYPES],
        registrationMode: 'background',
      },
      expect.any(Function),
    );

    await consumer.onModuleDestroy();
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('processes valid events and publishes outstanding Telegram jobs before returning for ACK', async () => {
    const callOrder: string[] = [];
    const { consumer, process, publishJobs } = createHarness();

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
  });

  it('throws InvalidNotificationEventError for malformed events without processing or publishing', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { consumer, process, publishJobs } = createHarness();

    await expect(
      consumer.handleEvent(
        {
          eventId: 'evt-bad',
          eventType: 'unknown.event',
          occurredAt: '2026-12-30T00:00:00.000Z',
          payload: { actorUserId: 1 },
        },
        baseContext,
      ),
    ).rejects.toThrow(InvalidNotificationEventError);

    expect(process).not.toHaveBeenCalled();
    expect(publishJobs).not.toHaveBeenCalled();
  });

  it('rejects when Telegram job publishing fails so the original event is not acknowledged', async () => {
    const { consumer, process, publishJobs } = createHarness();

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
    publishJobs.mockRejectedValueOnce(new Error('Publish confirm failed'));

    await expect(
      consumer.handleEvent(
        {
          eventId: 'evt-1',
          eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
          occurredAt: '2026-12-30T00:00:00.000Z',
          payload: { studentId: 10, actorUserId: 1 },
        },
        { ...baseContext, redelivered: true },
      ),
    ).rejects.toThrow('Publish confirm failed');
  });
});
