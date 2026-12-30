import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import type {
  ConsumerHandle,
  MessageContext,
  MessagingEvent,
} from '../../messaging/interfaces/messaging.interfaces';
import { MessagingService } from '../../messaging/messaging.service';
import {
  ALL_NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_QUEUES,
} from '../events/notification-event.constants';
import { NotificationEventProcessor } from '../processing/notification-event.processor';
import {
  InvalidNotificationEventError,
  NotificationEventFailureHandler,
} from './notification-event-failure.handler';
import { isValidNotificationDomainEvent } from './notification-event.validator';
import { TelegramDeliveryJobPublisher } from './telegram-delivery-job.publisher';

export { InvalidNotificationEventError };

@Injectable()
export class NotificationEventConsumer
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(NotificationEventConsumer.name);
  private consumerHandle: ConsumerHandle | null = null;

  constructor(
    private readonly messagingService: MessagingService,
    private readonly notificationEventProcessor: NotificationEventProcessor,
    private readonly telegramDeliveryJobPublisher: TelegramDeliveryJobPublisher,
    private readonly failureHandler: NotificationEventFailureHandler,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.messagingService.isConfigured()) {
      this.logger.warn(
        'RABBITMQ_URL is not configured; skipping NotificationEventConsumer registration.',
      );
      return;
    }

    await Promise.all([
      this.telegramDeliveryJobPublisher.ensureTopology(),
      this.failureHandler.ensureRetryTopology(),
    ]);

    this.consumerHandle = await this.messagingService.consume(
      {
        queue: NOTIFICATION_QUEUES.EVENTS,
        routingKeys: [...ALL_NOTIFICATION_EVENT_TYPES],
        deadLetter: true,
        requeueOnError: true,
        registrationMode: 'background',
      },
      async (event, context) => {
        await this.handleEvent(event, context);
      },
    );

    this.logger.log(
      `Registered notification consumer on queue "${NOTIFICATION_QUEUES.EVENTS}" with ${ALL_NOTIFICATION_EVENT_TYPES.length} routing key binding(s).`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.consumerHandle) {
      return;
    }

    const handle = this.consumerHandle;
    this.consumerHandle = null;
    await handle.cancel();
  }

  async handleEvent(
    event: MessagingEvent<unknown>,
    context: MessageContext,
  ): Promise<void> {
    try {
      if (!isValidNotificationDomainEvent(event)) {
        throw new InvalidNotificationEventError(event.eventType, event.eventId);
      }

      const result = await this.notificationEventProcessor.process(event);
      await this.telegramDeliveryJobPublisher.publishJobs(
        result.outstandingTelegramJobs,
      );

      this.logger.debug(
        `Processed notification event "${event.eventType}" (eventId=${event.eventId}, recipients=${result.recipientCount}, created=${result.createdCount}, duplicates=${result.duplicateCount}, telegramJobs=${result.outstandingTelegramJobs.length})`,
      );
    } catch (processingError: unknown) {
      try {
        await this.failureHandler.handleFailure(
          event,
          context,
          processingError,
        );
      } catch (routingError: unknown) {
        const routingMessage =
          routingError instanceof Error
            ? routingError.message
            : String(routingError);
        this.logger.error(
          `Failed to confirm retry/DLQ publication for notification event "${event.eventType}" (eventId=${event.eventId}); leaving original message unacknowledged: ${routingMessage}`,
        );
        throw routingError;
      }
    }
  }
}
