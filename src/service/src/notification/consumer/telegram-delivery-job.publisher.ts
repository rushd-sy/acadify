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
