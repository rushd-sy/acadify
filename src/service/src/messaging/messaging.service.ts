import { Inject, Injectable, Logger } from '@nestjs/common';
import type * as amqplib from 'amqplib';
import {
  MessagingConfigurationError,
  MessagingConnectionError,
  MessagingPublishError,
  MessagingPublishOutcomeUnknownError,
  MessagingSerializationError,
  MessagingTimeoutError,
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
  QueueBindingOptions,
} from './interfaces/messaging.interfaces';
import { assertAmqpShortString, assertIntegerRange } from './messaging.config';
import {
  formatSafeErrorSummary,
  isReservedDlqQueueName,
  logSafeDiagnostic,
} from './messaging.diagnostics';
import {
  MESSAGING_CONFIG_TOKEN,
  MESSAGING_DEFAULTS,
  MESSAGING_HEADERS,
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

  isConfigured(): boolean {
    return this.connectionManager.isConfigured();
  }

  isConnected(): boolean {
    return this.connectionManager.isConnected();
  }

  async ensureQueueBinding(options: QueueBindingOptions): Promise<void> {
    if (!this.isRecord(options)) {
      throw new MessagingValidationError(
        'Queue binding options must be an object',
      );
    }

    const queue = assertAmqpShortString(
      options.queue,
      'queue',
      MessagingValidationError,
    );
    const routingKeys = this.validateRoutingKeys(options.routingKeys);
    const durable = this.validateBooleanOption(
      options.durable,
      MESSAGING_DEFAULTS.DURABLE_QUEUE,
      'durable',
    );
    const queueType = options.queueType ?? (durable ? 'quorum' : 'classic');
    if (queueType !== 'quorum' && queueType !== 'classic') {
      throw new MessagingValidationError(
        'queueType must be "quorum" or "classic" when provided',
      );
    }
    if (queueType === 'quorum' && !durable) {
      throw new MessagingValidationError('Quorum queues require durable=true');
    }

    const deadLetter = this.validateBooleanOption(
      options.deadLetter,
      durable && queueType === 'quorum',
      'deadLetter',
    );
    if (deadLetter) {
      assertAmqpShortString(
        `${queue}${MESSAGING_DEFAULTS.DLQ_SUFFIX}`,
        'dead-letter queue name',
        MessagingValidationError,
      );
    }

    const deliveryLimit =
      options.deliveryLimit !== undefined
        ? assertIntegerRange(
            options.deliveryLimit,
            'deliveryLimit',
            MESSAGING_LIMITS.DELIVERY_LIMIT_MIN,
            MESSAGING_LIMITS.DELIVERY_LIMIT_MAX,
            MessagingValidationError,
          )
        : queueType === 'quorum' && deadLetter
          ? MESSAGING_DEFAULTS.QUORUM_DELIVERY_LIMIT
          : undefined;

    await this.connectionManager.registerQueueBinding({
      queue,
      routingKeys,
      durable,
      queueType,
      deadLetter,
      deliveryLimit,
      arguments: options.arguments,
    });
  }

  beginShutdownDrain(): Promise<void> {
    return this.connectionManager.beginDrain();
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
    const exchange =
      options.exchange === undefined
        ? undefined
        : assertAmqpShortString(
            options.exchange,
            'exchange',
            MessagingValidationError,
          );
    const expirationMs =
      options.expirationMs === undefined
        ? undefined
        : assertIntegerRange(
            options.expirationMs,
            'expirationMs',
            MESSAGING_LIMITS.PUBLISH_TIMEOUT_MIN_MS,
            MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
            MessagingValidationError,
          );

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

    if (this.connectionManager.isPublishBlockedForCaller()) {
      throw new MessagingConnectionError(
        'Cannot publish event: RabbitMQ messaging is shutting down',
      );
    }

    let lastError: unknown;
    let sawAmbiguousOutcome = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (this.connectionManager.isPublishBlockedForCaller()) {
        if (sawAmbiguousOutcome) {
          throw new MessagingPublishOutcomeUnknownError(
            `Publish outcome is ambiguous because shutdown interrupted retries after ${attempt - 1} attempt(s): ${formatSafeErrorSummary(lastError)}`,
            attempt - 1,
            envelope.eventId,
          );
        }
        throw new MessagingConnectionError(
          'Cannot publish event: RabbitMQ messaging is shutting down',
        );
      }

      try {
        await this.connectionManager.publishOnce({
          exchange,
          routingKey: normalizedRoutingKey,
          content: payloadBuffer,
          eventId: envelope.eventId,
          mandatory,
          persistent,
          expirationMs,
          timeoutMs,
          correlationId,
          headers,
        });

        logSafeDiagnostic(
          this.logger,
          'debug',
          `Published event (attempt=${attempt})`,
          { config: this.config },
        );
        return;
      } catch (err: unknown) {
        lastError = err;

        // Unroutable, configuration, validation, and serialization errors are non-transient.
        if (err instanceof MessagingUnroutableError) {
          logSafeDiagnostic(
            this.logger,
            'error',
            'Unroutable event rejected by broker',
            { config: this.config, err },
          );
          if (sawAmbiguousOutcome) {
            throw new MessagingPublishOutcomeUnknownError(
              `Publish outcome is ambiguous after ${attempt} attempt(s): ${formatSafeErrorSummary(err)}`,
              attempt,
              envelope.eventId,
            );
          }
          throw err;
        }

        if (
          err instanceof MessagingConfigurationError ||
          err instanceof MessagingValidationError ||
          err instanceof MessagingSerializationError
        ) {
          if (sawAmbiguousOutcome) {
            throw new MessagingPublishOutcomeUnknownError(
              `Publish outcome is ambiguous after ${attempt} attempt(s): ${formatSafeErrorSummary(err)}`,
              attempt,
              envelope.eventId,
            );
          }
          throw err;
        }

        if (
          err instanceof MessagingTimeoutError ||
          this.connectionManager.isAmbiguousPublishError(err)
        ) {
          sawAmbiguousOutcome = true;
        }

        if (this.connectionManager.isPublishBlockedForCaller()) {
          const summary = formatSafeErrorSummary(err);
          logSafeDiagnostic(
            this.logger,
            'warn',
            'Aborting publish retries during shutdown',
            { config: this.config, err },
          );
          if (sawAmbiguousOutcome) {
            throw new MessagingPublishOutcomeUnknownError(
              `Publish outcome is ambiguous after ${attempt} attempt(s): ${summary}`,
              attempt,
              envelope.eventId,
            );
          }
          throw err instanceof MessagingConnectionError ||
            err instanceof MessagingTimeoutError
            ? err
            : new MessagingConnectionError(
                `Cannot publish event: RabbitMQ messaging is shutting down (${summary})`,
              );
        }

        if (this.connectionManager.hasTerminalAuthError()) {
          logSafeDiagnostic(
            this.logger,
            'error',
            'Aborting publish retries due to terminal broker authentication failure',
            { config: this.config, err },
          );
          break;
        }

        if (attempt < maxAttempts) {
          logSafeDiagnostic(
            this.logger,
            'warn',
            `Publish attempt ${attempt}/${maxAttempts} failed; retrying in ${retryDelayMs}ms`,
            { config: this.config, err },
          );
          if (retryDelayMs > 0) {
            try {
              await this.connectionManager.waitForRetryDelay(retryDelayMs);
            } catch (waitErr: unknown) {
              if (sawAmbiguousOutcome) {
                throw new MessagingPublishOutcomeUnknownError(
                  `Publish outcome is ambiguous after ${attempt} attempt(s): ${formatSafeErrorSummary(waitErr)}`,
                  attempt,
                  envelope.eventId,
                );
              }
              throw waitErr;
            }
          }
        } else {
          logSafeDiagnostic(
            this.logger,
            'error',
            `Failed to publish event after ${maxAttempts} attempt(s)`,
            { config: this.config, err },
          );
        }
      }
    }

    const lastSummary = formatSafeErrorSummary(lastError);

    if (sawAmbiguousOutcome) {
      throw new MessagingPublishOutcomeUnknownError(
        `Publish outcome is ambiguous after ${maxAttempts} attempt(s): ${lastSummary}`,
        maxAttempts,
        envelope.eventId,
      );
    }

    throw new MessagingPublishError(
      `Failed to publish event after ${maxAttempts} attempt(s): ${lastSummary}`,
      maxAttempts,
    );
  }

  async publishToDeadLetterQueue<TPayload = unknown>(
    sourceQueue: string,
    event: MessagingEvent<TPayload>,
    options: Omit<PublishOptions, 'exchange' | 'mandatory'> = {},
  ): Promise<void> {
    const normalizedQueue = assertAmqpShortString(
      sourceQueue,
      'sourceQueue',
      MessagingValidationError,
    );
    const dlxExchange = `${this.config.exchange}${MESSAGING_DEFAULTS.DLX_EXCHANGE_SUFFIX}`;
    const dlqRoutingKey = assertAmqpShortString(
      `${normalizedQueue}${MESSAGING_DEFAULTS.DLQ_SUFFIX}`,
      'dead-letter routing key',
      MessagingValidationError,
    );

    await this.publish(dlqRoutingKey, event, {
      ...options,
      exchange: dlxExchange,
      mandatory: true,
    });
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
    if (isReservedDlqQueueName(queue)) {
      throw new MessagingValidationError(
        `Cannot register consumer on reserved dead-letter queue suffix "${MESSAGING_DEFAULTS.DLQ_SUFFIX}"`,
      );
    }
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
    const queueType = options.queueType ?? (durable ? 'quorum' : 'classic');
    if (queueType !== 'quorum' && queueType !== 'classic') {
      throw new MessagingValidationError(
        'queueType must be "quorum" or "classic" when provided',
      );
    }
    if (queueType === 'quorum' && !durable) {
      throw new MessagingValidationError('Quorum queues require durable=true');
    }

    const deadLetter = this.validateBooleanOption(
      options.deadLetter,
      durable && queueType === 'quorum',
      'deadLetter',
    );
    if (deadLetter) {
      assertAmqpShortString(
        `${queue}${MESSAGING_DEFAULTS.DLQ_SUFFIX}`,
        'dead-letter queue name',
        MessagingValidationError,
      );
    }

    const deliveryLimit =
      options.deliveryLimit !== undefined
        ? assertIntegerRange(
            options.deliveryLimit,
            'deliveryLimit',
            MESSAGING_LIMITS.DELIVERY_LIMIT_MIN,
            MESSAGING_LIMITS.DELIVERY_LIMIT_MAX,
            MessagingValidationError,
          )
        : queueType === 'quorum' && deadLetter
          ? MESSAGING_DEFAULTS.QUORUM_DELIVERY_LIMIT
          : undefined;

    const requeueOnError = this.validateBooleanOption(
      options.requeueOnError,
      false,
      'requeueOnError',
    );
    const registrationMode = options.registrationMode ?? 'bounded';
    if (registrationMode !== 'bounded' && registrationMode !== 'background') {
      throw new MessagingValidationError(
        'registrationMode must be "bounded" or "background" when provided',
      );
    }
    const maxRegistrationAttempts =
      options.maxRegistrationAttempts !== undefined
        ? assertIntegerRange(
            options.maxRegistrationAttempts,
            'maxRegistrationAttempts',
            MESSAGING_LIMITS.REGISTRATION_ATTEMPTS_MIN,
            MESSAGING_LIMITS.REGISTRATION_ATTEMPTS_MAX,
            MessagingValidationError,
          )
        : undefined;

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
      queueType,
      deadLetter,
      deliveryLimit,
      registrationTimeoutMs,
      registrationMode,
      maxRegistrationAttempts,
      onMessage: async (channel, message) => {
        await this.processMessage(
          channel,
          message,
          queue,
          queueType,
          requeueOnError,
          deliveryLimit,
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
    queueType: 'quorum' | 'classic',
    requeueOnError: boolean,
    deliveryLimit: number | undefined,
    validatePayload: ((payload: unknown) => boolean) | undefined,
    handler: MessageHandler<TPayload>,
  ): Promise<void> {
    let settled = false;
    const settleOnce = (
      action: 'ack' | 'nack' | 'reject',
      requeue: boolean,
    ): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (action === 'ack') {
        this.safeAck(channel, message, queue);
      } else if (action === 'reject') {
        this.safeRejectRequeue(channel, message, requeue, queue);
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
        logSafeDiagnostic(
          this.logger,
          'warn',
          'Rejecting malformed message without requeue',
          { config: this.config },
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
        headers: this.isRecord(message.properties.headers)
          ? { ...message.properties.headers }
          : undefined,
      };

      try {
        await handler(event, context);
        settleOnce('ack', false);
      } catch (err: unknown) {
        const rawDeliveryCount: unknown =
          message.properties.headers?.[MESSAGING_HEADERS.DELIVERY_COUNT];
        const shouldRequeue = this.shouldRequeueOnHandlerError(
          requeueOnError,
          message.fields.redelivered,
          rawDeliveryCount,
          deliveryLimit,
        );

        logSafeDiagnostic(
          this.logger,
          'error',
          `Consumer handler failed (redelivered=${context.redelivered}, requeue=${shouldRequeue})`,
          { config: this.config, err },
        );

        // On RabbitMQ 4.4.2 quorum queues, basic.reject(requeue=true) increments
        // x-delivery-count and enforces x-delivery-limit, whereas basic.nack(requeue=true)
        // only increments x-acquired-count.
        const useQuorumReject =
          shouldRequeue &&
          queueType === 'quorum' &&
          typeof (channel as { reject?: unknown }).reject === 'function';
        settleOnce(useQuorumReject ? 'reject' : 'nack', shouldRequeue);
      }
    } catch (err: unknown) {
      logSafeDiagnostic(
        this.logger,
        'error',
        'Unexpected delivery processing error',
        { config: this.config, err },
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
        logSafeDiagnostic(
          this.logger,
          'warn',
          'Payload validator threw an exception',
          { config: this.config, err },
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
    _queue: string,
  ): void {
    try {
      channel.ack(message);
    } catch (err: unknown) {
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Failed to ACK message (channel may have closed; broker will redeliver)',
        { config: this.config, err },
      );
    }
  }

  private safeNack(
    channel: amqplib.Channel,
    message: amqplib.ConsumeMessage,
    requeue: boolean,
    _queue: string,
  ): void {
    try {
      channel.nack(message, false, requeue);
    } catch (err: unknown) {
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Failed to NACK message (channel may have closed)',
        { config: this.config, err },
      );
    }
  }

  private safeRejectRequeue(
    channel: amqplib.Channel,
    message: amqplib.ConsumeMessage,
    requeue: boolean,
    _queue: string,
  ): void {
    try {
      channel.reject(message, requeue);
    } catch (err: unknown) {
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Failed to reject message (channel may have closed)',
        { config: this.config, err },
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
      throw new MessagingSerializationError(
        `Failed to serialize event envelope: ${formatSafeErrorSummary(err)}`,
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
      throw new MessagingSerializationError(
        `Serialized event envelope is not valid JSON: ${formatSafeErrorSummary(err)}`,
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
      throw new MessagingValidationError(`${fieldName} must be a boolean`);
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
          'headers values must be a string, boolean, or finite number',
        );
      }
      validated[normalizedKey] = val;
    }

    return validated;
  }

  private shouldRequeueOnHandlerError(
    requeueOnError: boolean,
    redelivered: boolean,
    rawDeliveryCount: unknown,
    deliveryLimit?: number,
  ): boolean {
    if (!requeueOnError) {
      return false;
    }

    if (
      typeof rawDeliveryCount === 'number' &&
      Number.isInteger(rawDeliveryCount) &&
      rawDeliveryCount >= 0
    ) {
      return deliveryLimit !== undefined
        ? rawDeliveryCount < deliveryLimit
        : !redelivered;
    }

    return !redelivered;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
