import { Inject, Injectable, Logger } from '@nestjs/common';
import type * as amqplib from 'amqplib';
import {
  MessagingConfigurationError,
  MessagingConnectionError,
  MessagingPublishError,
  MessagingSerializationError,
  MessagingUnroutableError,
  MessagingValidationError,
} from './errors/messaging.errors';
import type {
  ConsumeOptions,
  ConsumerHandle,
  MessageContext,
  MessageHandler,
  MessagingConfig,
  MessagingEvent,
  PublishOptions,
} from './interfaces/messaging.interfaces';
import {
  assertAmqpShortString,
  assertIntegerRange,
  sanitizeErrorMessage,
} from './messaging.config';
import {
  MESSAGING_CONFIG_TOKEN,
  MESSAGING_DEFAULTS,
  MESSAGING_LIMITS,
} from './messaging.constants';
import { RabbitMqConnectionManager } from './rabbitmq-connection.manager';

@Injectable()
export class MessagingService {
  private readonly logger = new Logger(MessagingService.name);

  constructor(
    @Inject(MESSAGING_CONFIG_TOKEN)
    private readonly config: MessagingConfig,
    private readonly connectionManager: RabbitMqConnectionManager,
  ) {}

  isConnected(): boolean {
    return this.connectionManager.isConnected();
  }

  async publish<TPayload = unknown>(
    routingKey: string,
    event: MessagingEvent<TPayload>,
    options: PublishOptions = {},
  ): Promise<void> {
    if (!this.isRecord(options)) {
      throw new MessagingValidationError('Publish options must be an object');
    }

    const normalizedRoutingKey = this.validateRoutingKey(routingKey);

    const maxAttempts = assertIntegerRange(
      options.maxAttempts ?? this.config.publishAttempts,
      'maxAttempts',
      MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MIN,
      MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MAX,
      MessagingValidationError,
    );
    const timeoutMs = assertIntegerRange(
      options.timeoutMs ?? this.config.publishTimeoutMs,
      'timeoutMs',
      MESSAGING_LIMITS.PUBLISH_TIMEOUT_MIN_MS,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
      MessagingValidationError,
    );
    const retryDelayMs = assertIntegerRange(
      options.retryDelayMs ?? this.config.publishRetryDelayMs,
      'retryDelayMs',
      MESSAGING_LIMITS.PUBLISH_RETRY_DELAY_MIN_MS,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
      MessagingValidationError,
    );
    const mandatory = this.validateBooleanOption(
      options.mandatory,
      MESSAGING_DEFAULTS.MANDATORY_PUBLISHING,
      'mandatory',
    );
    const persistent = this.validateBooleanOption(
      options.persistent,
      MESSAGING_DEFAULTS.PERSISTENT_MESSAGES,
      'persistent',
    );
    const correlationId =
      options.correlationId === undefined
        ? undefined
        : assertAmqpShortString(
            options.correlationId,
            'correlationId',
            MessagingValidationError,
          );
    const headers = this.validateHeaders(options.headers);

    const { buffer: payloadBuffer, envelope } =
      this.serializeAndValidateEvent(event);

    if (this.connectionManager.isShutdownInProgress()) {
      throw new MessagingConnectionError(
        'Cannot publish event: RabbitMQ messaging is shutting down',
      );
    }

    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (this.connectionManager.isShutdownInProgress()) {
        throw new MessagingConnectionError(
          'Cannot publish event: RabbitMQ messaging is shutting down',
        );
      }

      try {
        await this.connectionManager.publishOnce({
          routingKey: normalizedRoutingKey,
          content: payloadBuffer,
          eventId: envelope.eventId,
          mandatory,
          persistent,
          timeoutMs,
          correlationId,
          headers,
        });

        this.logger.debug(
          `Published event (eventId="${envelope.eventId}", eventType="${envelope.eventType}", routingKey="${normalizedRoutingKey}", attempt=${attempt})`,
        );
        return;
      } catch (err: unknown) {
        lastError = err;

        // Unroutable, configuration, validation, and serialization errors are non-transient.
        if (err instanceof MessagingUnroutableError) {
          this.logger.error(
            `Unroutable event (eventId="${envelope.eventId}", eventType="${envelope.eventType}", routingKey="${normalizedRoutingKey}", replyCode=${err.replyCode})`,
          );
          throw err;
        }

        if (
          err instanceof MessagingConfigurationError ||
          err instanceof MessagingValidationError ||
          err instanceof MessagingSerializationError
        ) {
          throw err;
        }

        if (this.connectionManager.isShutdownInProgress()) {
          const reason =
            err instanceof Error
              ? sanitizeErrorMessage(err.message)
              : sanitizeErrorMessage(String(err));
          this.logger.warn(
            `Aborting publish retries for event "${envelope.eventId}" during shutdown: ${reason}`,
          );
          throw err instanceof Error
            ? err
            : new MessagingConnectionError(
                'Cannot publish event: RabbitMQ messaging is shutting down',
              );
        }

        const reason =
          err instanceof Error
            ? sanitizeErrorMessage(err.message)
            : sanitizeErrorMessage(String(err));

        if (attempt < maxAttempts) {
          this.logger.warn(
            `Publish attempt ${attempt}/${maxAttempts} failed for event "${envelope.eventId}" (routingKey="${normalizedRoutingKey}"): ${reason}. Retrying in ${retryDelayMs}ms...`,
          );
          if (retryDelayMs > 0) {
            await this.connectionManager.waitForRetryDelay(retryDelayMs);
          }
        } else {
          this.logger.error(
            `Failed to publish event "${envelope.eventId}" (eventType="${envelope.eventType}", routingKey="${normalizedRoutingKey}") after ${maxAttempts} attempt(s): ${reason}`,
          );
        }
      }
    }

    const lastMessage =
      lastError instanceof Error
        ? sanitizeErrorMessage(lastError.message)
        : sanitizeErrorMessage(String(lastError));

    throw new MessagingPublishError(
      `Failed to publish event "${envelope.eventId}" to routing key "${normalizedRoutingKey}" after ${maxAttempts} attempt(s): ${lastMessage}`,
      maxAttempts,
      lastError,
    );
  }

  async consume<TPayload = unknown>(
    options: ConsumeOptions,
    handler: MessageHandler<TPayload>,
  ): Promise<ConsumerHandle> {
    if (!this.isRecord(options)) {
      throw new MessagingValidationError('Consume options must be an object');
    }

    const queue = assertAmqpShortString(
      options.queue,
      'queue',
      MessagingValidationError,
    );
    const routingKeys = this.validateRoutingKeys(options.routingKeys);
    const prefetch = assertIntegerRange(
      options.prefetch ?? this.config.defaultPrefetch,
      'prefetch',
      MESSAGING_LIMITS.PREFETCH_MIN,
      MESSAGING_LIMITS.PREFETCH_MAX,
      MessagingValidationError,
    );
    const registrationTimeoutMs = assertIntegerRange(
      options.registrationTimeoutMs ?? this.config.publishTimeoutMs,
      'registrationTimeoutMs',
      MESSAGING_LIMITS.REGISTRATION_TIMEOUT_MIN_MS,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
      MessagingValidationError,
    );
    const durable = this.validateBooleanOption(
      options.durable,
      MESSAGING_DEFAULTS.DURABLE_QUEUE,
      'durable',
    );
    const requeueOnError = this.validateBooleanOption(
      options.requeueOnError,
      false,
      'requeueOnError',
    );

    if (
      options.validatePayload !== undefined &&
      typeof options.validatePayload !== 'function'
    ) {
      throw new MessagingValidationError(
        'validatePayload must be a function when provided',
      );
    }

    if (typeof handler !== 'function') {
      throw new MessagingValidationError('Consumer handler must be a function');
    }

    return this.connectionManager.registerConsumer({
      queue,
      routingKeys,
      prefetch,
      durable,
      registrationTimeoutMs,
      onMessage: async (channel, message) => {
        await this.processMessage(
          channel,
          message,
          queue,
          requeueOnError,
          options.validatePayload,
          handler,
        );
      },
    });
  }

  private async processMessage<TPayload>(
    channel: amqplib.Channel,
    message: amqplib.ConsumeMessage,
    queue: string,
    requeueOnError: boolean,
    validatePayload: ((payload: unknown) => boolean) | undefined,
    handler: MessageHandler<TPayload>,
  ): Promise<void> {
    let settled = false;
    const settleOnce = (action: 'ack' | 'nack', requeue: boolean): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (action === 'ack') {
        this.safeAck(channel, message, queue);
      } else {
        this.safeNack(channel, message, requeue, queue);
      }
    };

    try {
      const event = this.deserializeAndValidateMessage<TPayload>(
        message,
        queue,
        validatePayload,
      );

      if (!event) {
        this.logger.warn(
          `Rejecting malformed message without requeue (queue="${queue}", routingKey="${message.fields.routingKey}", messageId="${String(message.properties.messageId ?? 'unknown')}")`,
        );
        settleOnce('nack', false);
        return;
      }

      const context: MessageContext = {
        routingKey: message.fields.routingKey,
        exchange: message.fields.exchange,
        queue,
        redelivered: message.fields.redelivered,
        consumerTag: message.fields.consumerTag,
        messageId:
          typeof message.properties.messageId === 'string'
            ? message.properties.messageId
            : undefined,
        correlationId:
          typeof message.properties.correlationId === 'string'
            ? message.properties.correlationId
            : undefined,
      };

      try {
        await handler(event, context);
        settleOnce('ack', false);
      } catch (err: unknown) {
        // Prevent infinite requeue loops: never requeue redelivered messages.
        // When no DLX/DLQ is configured, nack(requeue=false) discards the message.
        const shouldRequeue = requeueOnError && !message.fields.redelivered;
        const reason =
          err instanceof Error
            ? sanitizeErrorMessage(err.message)
            : sanitizeErrorMessage(String(err));

        this.logger.error(
          `Handler failed for event "${event.eventId}" (eventType="${event.eventType}", queue="${queue}", routingKey="${context.routingKey}", redelivered=${context.redelivered}, requeue=${shouldRequeue}): ${reason}`,
        );

        settleOnce('nack', shouldRequeue);
      }
    } catch (err: unknown) {
      const reason =
        err instanceof Error
          ? sanitizeErrorMessage(err.message)
          : sanitizeErrorMessage(String(err));
      this.logger.error(
        `Unexpected delivery processing error on queue "${queue}" (routingKey="${message.fields.routingKey}", messageId="${String(message.properties.messageId ?? 'unknown')}"): ${reason}`,
      );
      settleOnce('nack', false);
    }
  }

  private deserializeAndValidateMessage<TPayload>(
    message: amqplib.ConsumeMessage,
    queue: string,
    validatePayload?: (payload: unknown) => boolean,
  ): MessagingEvent<TPayload> | null {
    let parsed: unknown;
    try {
      const raw = message.content.toString('utf8');
      parsed = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }

    const envelope = this.validateEventEnvelope<TPayload>(parsed);
    if (!envelope) {
      return null;
    }

    if (validatePayload) {
      try {
        if (!validatePayload(envelope.payload)) {
          return null;
        }
      } catch (err: unknown) {
        const reason =
          err instanceof Error
            ? sanitizeErrorMessage(err.message)
            : sanitizeErrorMessage(String(err));
        this.logger.warn(
          `Payload validator threw an exception for event "${envelope.eventId}" (queue="${queue}", routingKey="${message.fields.routingKey}"): ${reason}`,
        );
        return null;
      }
    }

    return envelope;
  }

  private validateEventEnvelope<TPayload>(
    parsed: unknown,
  ): MessagingEvent<TPayload> | null {
    if (!this.isRecord(parsed)) {
      return null;
    }

    const { eventId, eventType, occurredAt, payload } = parsed;

    if (typeof eventId !== 'string' || eventId.trim().length === 0) {
      return null;
    }
    if (typeof eventType !== 'string' || eventType.trim().length === 0) {
      return null;
    }
    if (
      typeof occurredAt !== 'string' ||
      occurredAt.trim().length === 0 ||
      Number.isNaN(Date.parse(occurredAt))
    ) {
      return null;
    }
    if (!Object.prototype.hasOwnProperty.call(parsed, 'payload')) {
      return null;
    }
    if (payload === undefined) {
      return null;
    }

    return {
      eventId,
      eventType,
      occurredAt,
      payload: payload as TPayload,
    };
  }

  private safeAck(
    channel: amqplib.Channel,
    message: amqplib.ConsumeMessage,
    queue: string,
  ): void {
    try {
      channel.ack(message);
    } catch (err: unknown) {
      const reason =
        err instanceof Error ? sanitizeErrorMessage(err.message) : String(err);
      this.logger.warn(
        `Failed to ACK message on queue "${queue}" (channel may have closed; broker will redeliver): ${reason}`,
      );
    }
  }

  private safeNack(
    channel: amqplib.Channel,
    message: amqplib.ConsumeMessage,
    requeue: boolean,
    queue: string,
  ): void {
    try {
      channel.nack(message, false, requeue);
    } catch (err: unknown) {
      const reason =
        err instanceof Error ? sanitizeErrorMessage(err.message) : String(err);
      this.logger.warn(
        `Failed to NACK message on queue "${queue}" (channel may have closed): ${reason}`,
      );
    }
  }

  private serializeAndValidateEvent<TPayload>(
    event: MessagingEvent<TPayload>,
  ): { buffer: Buffer; envelope: MessagingEvent<TPayload> } {
    if (!this.isRecord(event)) {
      throw new MessagingSerializationError('Event must be a non-null object');
    }

    let serialized: string | undefined;
    try {
      serialized = JSON.stringify(event);
    } catch (err: unknown) {
      const reason =
        err instanceof Error ? sanitizeErrorMessage(err.message) : String(err);
      throw new MessagingSerializationError(
        `Failed to serialize event envelope: ${reason}`,
        { cause: err },
      );
    }

    if (serialized === undefined) {
      throw new MessagingSerializationError(
        'Event envelope serialized to undefined',
      );
    }

    let parsedSerialized: unknown;
    try {
      parsedSerialized = JSON.parse(serialized) as unknown;
    } catch (err: unknown) {
      const reason =
        err instanceof Error ? sanitizeErrorMessage(err.message) : String(err);
      throw new MessagingSerializationError(
        `Serialized event envelope is not valid JSON: ${reason}`,
        { cause: err },
      );
    }

    const envelope = this.validateEventEnvelope<TPayload>(parsedSerialized);
    if (!envelope) {
      throw new MessagingSerializationError(
        'Serialized event envelope must be a JSON object containing non-empty eventId, non-empty eventType, valid ISO-8601 occurredAt, and defined payload',
      );
    }

    assertAmqpShortString(
      envelope.eventId,
      'event.eventId',
      MessagingSerializationError,
      { trim: false },
    );

    return {
      buffer: Buffer.from(serialized, 'utf8'),
      envelope,
    };
  }

  private validateRoutingKey(routingKey: string): string {
    return assertAmqpShortString(
      routingKey,
      'routingKey',
      MessagingValidationError,
    );
  }

  private validateRoutingKeys(routingKeys: string[]): string[] {
    if (!Array.isArray(routingKeys) || routingKeys.length === 0) {
      throw new MessagingValidationError(
        'routingKeys must be a non-empty array of binding patterns',
      );
    }

    return routingKeys.map((key, index) =>
      assertAmqpShortString(
        key,
        `routingKeys[${index}]`,
        MessagingValidationError,
      ),
    );
  }

  private validateBooleanOption(
    value: unknown,
    defaultValue: boolean,
    fieldName: string,
  ): boolean {
    if (value === undefined) {
      return defaultValue;
    }
    if (typeof value !== 'boolean') {
      throw new MessagingValidationError(
        `${fieldName} must be a boolean (received ${typeof value})`,
      );
    }
    return value;
  }

  private validateHeaders(
    headers: unknown,
  ): Record<string, string | number | boolean> | undefined {
    if (headers === undefined) {
      return undefined;
    }
    if (!this.isRecord(headers)) {
      throw new MessagingValidationError('headers must be a plain object');
    }

    const validated: Record<string, string | number | boolean> = {};
    for (const [key, val] of Object.entries(headers)) {
      const normalizedKey = assertAmqpShortString(
        key,
        'headers key',
        MessagingValidationError,
      );
      if (
        typeof val !== 'string' &&
        typeof val !== 'boolean' &&
        (typeof val !== 'number' || !Number.isFinite(val))
      ) {
        throw new MessagingValidationError(
          `headers["${normalizedKey}"] must be a string, boolean, or finite number`,
        );
      }
      validated[normalizedKey] = val;
    }

    return validated;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
