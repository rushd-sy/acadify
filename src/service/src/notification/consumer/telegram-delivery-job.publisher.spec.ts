import 'reflect-metadata';
jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { NotificationType } from 'dtos';
import type { MessagingService } from '../../messaging/messaging.service';
import {
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_QUEUES,
} from '../events/notification-event.constants';
import type { OutstandingTelegramDeliveryJob } from '../processing/notification-processing.types';
import { TelegramDeliveryJobPublisher } from './telegram-delivery-job.publisher';

describe('TelegramDeliveryJobPublisher', () => {
  let ensureQueueBinding: jest.Mock;
  let publish: jest.Mock;
  let publisher: TelegramDeliveryJobPublisher;

  beforeEach(() => {
    ensureQueueBinding = jest.fn().mockResolvedValue(undefined);
    publish = jest.fn().mockResolvedValue(undefined);

    publisher = new TelegramDeliveryJobPublisher({
      ensureQueueBinding,
      publish,
    } as unknown as MessagingService);
  });

  it('ensures the notifications.telegram queue binding on the broker', async () => {
    await publisher.ensureTopology();

    expect(ensureQueueBinding).toHaveBeenCalledWith({
      queue: NOTIFICATION_QUEUES.TELEGRAM,
      routingKeys: [NOTIFICATION_QUEUES.TELEGRAM],
    });
  });

  it('publishes each outstanding Telegram job with default confirmed mandatory publishing', async () => {
    const jobs: OutstandingTelegramDeliveryJob[] = [
      {
        notificationId: 100,
        userId: 10,
        telegramChatId: 'chat-10',
        type: NotificationType.EXAM_UPDATED,
        title: 'Exam updated',
        message: 'Exam "Midterm" has been updated (date).',
        eventId: 'evt-1',
        eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
        eventKey: 'exam.updated:evt-1',
      },
      {
        notificationId: 101,
        userId: 20,
        telegramChatId: 'chat-20',
        type: NotificationType.EXAM_UPDATED,
        title: 'Exam updated',
        message: 'Exam "Midterm" has been updated (date).',
        eventId: 'evt-1',
        eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
        eventKey: 'exam.updated:evt-1',
      },
    ];

    await publisher.publishJobs(jobs);

    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish).toHaveBeenNthCalledWith(
      1,
      NOTIFICATION_QUEUES.TELEGRAM,
      expect.objectContaining({
        eventId: 'telegram:100:evt-1',
        eventType: NOTIFICATION_QUEUES.TELEGRAM,
        payload: jobs[0],
      }),
      { correlationId: 'evt-1' },
    );
    expect(publish).toHaveBeenNthCalledWith(
      2,
      NOTIFICATION_QUEUES.TELEGRAM,
      expect.objectContaining({
        eventId: 'telegram:101:evt-1',
        eventType: NOTIFICATION_QUEUES.TELEGRAM,
        payload: jobs[1],
      }),
      { correlationId: 'evt-1' },
    );
  });

  it('propagates publish failures so the consumer does not acknowledge the original event', async () => {
    publish.mockRejectedValueOnce(new Error('Broker confirm timed out'));

    await expect(
      publisher.publishJobs([
        {
          notificationId: 100,
          userId: 10,
          telegramChatId: 'chat-10',
          type: NotificationType.STUDENT_CREATED,
          title: 'Welcome to Acadify',
          message: 'Welcome!',
          eventId: 'evt-2',
          eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
          eventKey: 'student.created:evt-2',
        },
      ]),
    ).rejects.toThrow('Broker confirm timed out');
  });
});
