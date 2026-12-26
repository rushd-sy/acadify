import { Injectable, Logger } from '@nestjs/common';
import { MessagingService } from '../../messaging/messaging.service';
import type { NotificationEventType } from './notification-event.constants';
import {
  createNotificationEvent,
  type NotificationEventPayloadMap,
} from './notification-event.types';

const NOTIFICATION_PUBLISH_OPTIONS = {
  mandatory: false,
  maxAttempts: 1,
  timeoutMs: 1000,
} as const;

@Injectable()
export class NotificationEventPublisher {
  private readonly logger = new Logger(NotificationEventPublisher.name);

  constructor(private readonly messagingService: MessagingService) {}

  async publish<TEventType extends NotificationEventType>(
    eventType: TEventType,
    payload: NotificationEventPayloadMap[TEventType],
  ): Promise<void> {
    const event = createNotificationEvent(eventType, payload);

    try {
      await this.messagingService.publish(
        eventType,
        event,
        NOTIFICATION_PUBLISH_OPTIONS,
      );
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to publish notification event "${eventType}" (eventId=${event.eventId}): ${errorMessage}`,
      );
    }
  }
}
