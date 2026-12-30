import { Injectable, Logger } from '@nestjs/common';
import type {
  MessageContext,
  MessagingEvent,
} from '../../messaging/interfaces/messaging.interfaces';
import { MessagingService } from '../../messaging/messaging.service';
import { InvalidNotificationDataError } from '../domain/notification.errors';
import {
  NOTIFICATION_QUEUES,
  NOTIFICATION_RETRY_DEFAULTS,
  NOTIFICATION_RETRY_HEADERS,
} from '../events/notification-event.constants';

const MAX_HEADER_ERROR_BYTES = 200;

export class InvalidNotificationEventError extends Error {
  constructor(eventType: string, eventId: string) {
    super(
      `Invalid or unsupported notification event "${eventType}" (eventId=${eventId}).`,
    );
    this.name = 'InvalidNotificationEventError';
  }
}

export type FailureHandlingOutcome = 'retry' | 'dlq';

@Injectable()
export class NotificationEventFailureHandler {
  private readonly logger = new Logger(NotificationEventFailureHandler.name);
  private readonly maxRetries = NOTIFICATION_RETRY_DEFAULTS.MAX_RETRIES;
  private readonly initialDelayMs =
    NOTIFICATION_RETRY_DEFAULTS.INITIAL_DELAY_MS;
  private readonly backoffMultiplier =
    NOTIFICATION_RETRY_DEFAULTS.BACKOFF_MULTIPLIER;
  private readonly maxDelayMs = NOTIFICATION_RETRY_DEFAULTS.MAX_DELAY_MS;

  constructor(private readonly messagingService: MessagingService) {}

  async ensureRetryTopology(): Promise<void> {
    await this.messagingService.ensureQueueBinding({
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
  }

  getRetryCount(context: MessageContext): number {
    const raw = context.headers?.[NOTIFICATION_RETRY_HEADERS.RETRY_COUNT];
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) {
      return raw;
    }
    if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
      const parsed = Number(raw.trim());
      if (Number.isSafeInteger(parsed) && parsed >= 0) {
        return parsed;
      }
    }
    return 0;
  }

  calculateBackoffDelayMs(nextRetryCount: number): number {
    const exponent = Math.max(0, nextRetryCount - 1);
    const delay =
      this.initialDelayMs * Math.pow(this.backoffMultiplier, exponent);
    return Math.min(delay, this.maxDelayMs);
  }

  isNonRetryableError(error: unknown): boolean {
    return (
      error instanceof InvalidNotificationEventError ||
      error instanceof InvalidNotificationDataError
    );
  }

  async handleFailure(
    event: MessagingEvent<unknown>,
    context: MessageContext,
    error: unknown,
  ): Promise<FailureHandlingOutcome> {
    const currentRetryCount = this.getRetryCount(context);
    const errorSummary = this.formatErrorSummary(error);
    const originalRoutingKey = this.resolveOriginalRoutingKey(context);
    const failedAt = new Date().toISOString();
    const correlationId = context.correlationId ?? event.eventId;

    const nonRetryable = this.isNonRetryableError(error);
    const retriesExhausted = currentRetryCount >= this.maxRetries;

    if (!nonRetryable && !retriesExhausted) {
      const nextRetryCount = currentRetryCount + 1;
      const delayMs = this.calculateBackoffDelayMs(nextRetryCount);

      this.logger.warn(
        `Notification event processing failed; scheduling retry (eventType=${event.eventType}, eventId=${event.eventId}, routingKey=${originalRoutingKey}, retryCount=${nextRetryCount}/${this.maxRetries}, delayMs=${delayMs}, error=${errorSummary})`,
      );

      await this.messagingService.publish(
        NOTIFICATION_QUEUES.EVENTS_RETRY,
        event,
        {
          mandatory: true,
          expirationMs: delayMs,
          correlationId,
          headers: {
            [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]: nextRetryCount,
            [NOTIFICATION_RETRY_HEADERS.LAST_ERROR]: errorSummary,
            [NOTIFICATION_RETRY_HEADERS.FAILED_AT]: failedAt,
            [NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY]:
              originalRoutingKey,
          },
        },
      );

      return 'retry';
    }

    const reason = nonRetryable ? 'non_retryable' : 'retries_exhausted';
    this.logger.error(
      `Notification event processing failed; routing to DLQ "${NOTIFICATION_QUEUES.EVENTS_DLQ}" (eventType=${event.eventType}, eventId=${event.eventId}, routingKey=${originalRoutingKey}, retryCount=${currentRetryCount}/${this.maxRetries}, reason=${reason}, error=${errorSummary})`,
    );

    await this.messagingService.publishToDeadLetterQueue(
      NOTIFICATION_QUEUES.EVENTS,
      event,
      {
        correlationId,
        headers: {
          [NOTIFICATION_RETRY_HEADERS.RETRY_COUNT]: currentRetryCount,
          [NOTIFICATION_RETRY_HEADERS.LAST_ERROR]: errorSummary,
          [NOTIFICATION_RETRY_HEADERS.FAILED_AT]: failedAt,
          [NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY]: originalRoutingKey,
        },
      },
    );

    return 'dlq';
  }

  private resolveOriginalRoutingKey(context: MessageContext): string {
    const fromHeader =
      context.headers?.[NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY];
    if (typeof fromHeader === 'string' && fromHeader.trim().length > 0) {
      return fromHeader.trim();
    }
    return context.routingKey;
  }

  private formatErrorSummary(error: unknown): string {
    const raw =
      error instanceof Error
        ? `${error.name}: ${error.message}`
        : String(error);
    const normalized = raw.replace(/\s+/g, ' ').trim() || 'Unknown error';
    if (Buffer.byteLength(normalized, 'utf8') <= MAX_HEADER_ERROR_BYTES) {
      return normalized;
    }

    let truncated = normalized;
    while (
      Buffer.byteLength(`${truncated}...`, 'utf8') > MAX_HEADER_ERROR_BYTES &&
      truncated.length > 0
    ) {
      truncated = truncated.slice(0, -1);
    }
    return `${truncated}...`;
  }
}
