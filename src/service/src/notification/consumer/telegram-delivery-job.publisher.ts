import { Injectable } from '@nestjs/common';
import type { MessagingEvent } from '../../messaging/interfaces/messaging.interfaces';
import { MessagingService } from '../../messaging/messaging.service';
import { NOTIFICATION_QUEUES } from '../events/notification-event.constants';
import type { OutstandingTelegramDeliveryJob } from '../processing/notification-processing.types';

export type TelegramDeliveryJobPayload = OutstandingTelegramDeliveryJob;

@Injectable()
export class TelegramDeliveryJobPublisher {
  constructor(private readonly messagingService: MessagingService) {}

  async ensureTopology(): Promise<void> {
    await this.messagingService.ensureQueueBinding({
      queue: NOTIFICATION_QUEUES.TELEGRAM,
      routingKeys: [NOTIFICATION_QUEUES.TELEGRAM],
    });
  }

  /**
   * Publishes outstanding Telegram jobs with at-least-once delivery semantics.
   * Each job uses a deterministic `eventId` (`telegram:<notificationId>:<eventId>`)
   * so the downstream Telegram delivery worker can skip duplicates (via
   * `Notification.telegramStatus` and/or `eventId`) if a partial publish failure
   * causes the source event to be retried.
   */
  async publishJobs(jobs: OutstandingTelegramDeliveryJob[]): Promise<void> {
    for (const job of jobs) {
      const event: MessagingEvent<TelegramDeliveryJobPayload> = {
        eventId: `telegram:${job.notificationId}:${job.eventId}`,
        eventType: NOTIFICATION_QUEUES.TELEGRAM,
        occurredAt: new Date().toISOString(),
        payload: job,
      };

      await this.messagingService.publish(NOTIFICATION_QUEUES.TELEGRAM, event, {
        correlationId: job.eventId,
      });
    }
  }
}
