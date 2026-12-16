import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import amqp, {
  AmqpConnectionManager,
  ChannelWrapper,
} from 'amqp-connection-manager';
import type * as amqplib from 'amqplib';
import { randomUUID } from 'node:crypto';
import {
  MessagingConfigurationError,
  MessagingConnectionError,
  MessagingConsumerRegistrationError,
  MessagingPublishError,
  MessagingTimeoutError,
  MessagingUnroutableError,
} from './errors/messaging.errors';
import type {
  ConsumerHandle,
  MessagingConfig,
} from './interfaces/messaging.interfaces';
import { sanitizeErrorMessage } from './messaging.config';
import {
  MESSAGING_CONFIG_TOKEN,
  MESSAGING_DEFAULTS,
  MESSAGING_HEADERS,
  MESSAGING_LIMITS,
} from './messaging.constants';

interface PendingPublish {
  eventId: string;
  channel: amqplib.ConfirmChannel;
  resolve: () => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout | null;
  callerSettled: boolean;
  returnedError: MessagingUnroutableError | null;
}

interface PendingConsumerSetup {
  wrapper: ChannelWrapper;
  generation: number;
  resolve: () => void;
  reject: (error: Error) => void;
}

interface PendingRetryWait {
  timer: NodeJS.Timeout;
  reject: (error: Error) => void;
}

type ShutdownPhaseResult = 'completed' | 'failed' | 'timed_out';

interface RetiringWrapperEntry {
  queue: string;
  wrapper: ChannelWrapper;
  closePromise: Promise<void>;
  failed: boolean;
}

interface ConsumerRegistration {
  id: string;
  queue: string;
  routingKeys: string[];
  prefetch: number;
  durable: boolean;
  onMessage: RawConsumerParams['onMessage'];
  wrapper: ChannelWrapper;
  activeChannel: amqplib.Channel | null;
  establishingChannel: amqplib.Channel | null;
  consumerTag: string | null;
  cancelled: boolean;
  expired: boolean;
  wrapperRetired: boolean;
  recoveryPending: boolean;
  recoveryTimer: NodeJS.Timeout | null;
  recovering: boolean;
  unregisterPromise: Promise<void> | null;
  setupGeneration: number;
  channelGeneration: number;
  pendingSetup: PendingConsumerSetup | null;
}

export interface RawPublishParams {
  routingKey: string;
  content: Buffer;
  eventId: string;
  mandatory: boolean;
  persistent: boolean;
  timeoutMs: number;
  correlationId?: string;
  headers?: Record<string, string | number | boolean>;
}

export interface RawConsumerParams {
  queue: string;
  routingKeys: string[];
  prefetch: number;
  durable: boolean;
  registrationTimeoutMs: number;
  onMessage: (
    channel: amqplib.Channel,
    message: amqplib.ConsumeMessage,
  ) => Promise<void>;
}

@Injectable()
export class RabbitMqConnectionManager
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RabbitMqConnectionManager.name);
  private connectionManager: AmqpConnectionManager | null = null;
  private publisherWrapper: ChannelWrapper | null = null;
  private activePublisherChannel: amqplib.ConfirmChannel | null = null;
  private publisherBackpressured = false;
  private readonly inFlightPublishes = new Map<string, PendingPublish>();
  private readonly pendingRetryWaits = new Set<PendingRetryWait>();
  private readonly consumers = new Map<string, ConsumerRegistration>();
  private readonly retiringWrappersByWrapper = new Map<
    ChannelWrapper,
    RetiringWrapperEntry
  >();
  private readonly retiringQueueWrappers = new Map<
    string,
    Set<ChannelWrapper>
  >();
  private readonly activeHandlerPromises = new Set<Promise<void>>();
  private openingAbortController: AbortController | null = null;
  private isShuttingDown = false;

  constructor(
    @Inject(MESSAGING_CONFIG_TOKEN)
    private readonly config: MessagingConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.url) {
      this.logger.warn(
        'RABBITMQ_URL is not configured; RabbitMQ connection is disabled and messaging operations will fail explicitly.',
      );
      return;
    }

    this.logger.log(
      `Initializing RabbitMQ connection manager for ${this.config.sanitizedUrl}`,
    );

    const handshakeTimeoutMs = Math.min(
      this.config.publishTimeoutMs,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
    );

    const manager = amqp.connect(null, {
      reconnectTimeInSeconds: this.config.reconnectIntervalMs / 1000,
      heartbeatIntervalInSeconds: this.config.heartbeatIntervalSeconds,
      findServers: () => {
        if (this.isShuttingDown || !this.config.url) {
          return Promise.reject(
            new MessagingConnectionError(
              'RabbitMQ connection aborted because messaging is shutting down',
            ),
          );
        }
        const abortController = new AbortController();
        this.openingAbortController = abortController;
        return Promise.resolve({
          url: this.config.url,
          connectionOptions: {
            timeout: handshakeTimeoutMs,
            signal: abortController.signal,
          },
        });
      },
    });

    this.connectionManager = manager;

    manager.on('connect', () => {
      this.openingAbortController = null;
      this.logger.log(
        `Connected to RabbitMQ broker (${this.config.sanitizedUrl})`,
      );
      this.resumePendingConsumerRecoveries();
    });

    manager.on('disconnect', ({ err }) => {
      const reason = err
        ? sanitizeErrorMessage(err.message)
        : 'unknown disconnect reason';
      this.logger.warn(`Disconnected from RabbitMQ broker: ${reason}`);
      this.activePublisherChannel = null;
      this.publisherBackpressured = false;
      this.releaseAllRetiringWrappers();
      this.rejectAllInFlightPublishes(
        new MessagingConnectionError(`RabbitMQ connection lost: ${reason}`),
      );
    });

    manager.on('connectFailed', ({ err }) => {
      this.openingAbortController = null;
      this.logger.warn(
        `RabbitMQ connection attempt failed: ${sanitizeErrorMessage(err.message)}`,
      );
      if (this.isShuttingDown) {
        // Clear any post-close reconnect timer scheduled by
        // amqp-connection-manager@5.0.1 after _connect() rejects post-close.
        queueMicrotask(() => {
          this.cancelManagerRetryTimer(manager);
        });
      }
    });

    manager.on('blocked', ({ reason }) => {
      this.logger.warn(`RabbitMQ connection blocked by broker: ${reason}`);
    });

    manager.on('unblocked', () => {
      this.logger.log('RabbitMQ connection unblocked by broker');
    });

    manager.on('error', (err) => {
      this.logger.error(
        `RabbitMQ connection error: ${sanitizeErrorMessage(err.message)}`,
      );
    });

    const publisherWrapper = manager.createChannel({
      name: 'acadify-publisher',
      confirm: true,
      json: false,
    });

    publisherWrapper.on('connect', () => {
      this.logger.log(
        `Publisher channel ready (exchange="${this.config.exchange}")`,
      );
    });

    publisherWrapper.on('error', (err) => {
      const message =
        err instanceof Error ? sanitizeErrorMessage(err.message) : String(err);
      this.logger.error(`Publisher channel error: ${message}`);
    });

    publisherWrapper.on('close', () => {
      this.logger.debug('Publisher channel wrapper closed');
    });

    this.publisherWrapper = publisherWrapper;

    void publisherWrapper
      .addSetup(async (channel: amqplib.ConfirmChannel) => {
        await this.setupPublisherChannel(channel);
      })
      .catch((err: unknown) => {
        const message =
          err instanceof Error
            ? sanitizeErrorMessage(err.message)
            : String(err);
        this.logger.error(`Failed to set up publisher channel: ${message}`);
      });
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;

    const deadlineAt = Date.now() + this.config.shutdownGracePeriodMs;
    const remainingMs = (): number => Math.max(0, deadlineAt - Date.now());

    this.stopPendingRegistrationsAndRecoveries();
    this.rejectAllPendingRetryWaits(
      new MessagingConnectionError('Messaging infrastructure is shutting down'),
    );
    this.rejectAllInFlightPublishes(
      new MessagingConnectionError('Messaging infrastructure is shutting down'),
    );
    this.publisherBackpressured = false;

    if (!this.connectionManager) {
      return;
    }

    this.logger.log(
      `Shutting down RabbitMQ messaging infrastructure (budget=${this.config.shutdownGracePeriodMs}ms)...`,
    );

    const cancelBudgetMs = Math.min(
      remainingMs(),
      Math.max(50, Math.floor(this.config.shutdownGracePeriodMs * 0.25)),
      1250,
    );
    await this.runShutdownPhase(
      'Consumer cancellation',
      () => this.cancelAllConsumers(),
      cancelBudgetMs,
    );

    if (this.activeHandlerPromises.size > 0) {
      await this.runShutdownPhase(
        'Active handler draining',
        () => this.waitForActiveHandlers(),
        remainingMs(),
      );
    }

    await this.runShutdownPhase(
      'Channel cleanup',
      async () => {
        await this.closeAllConsumerWrappers();
        await this.closePendingClosingWrappers();
        await this.closePublisherWrapper();
      },
      remainingMs(),
    );

    const manager = this.connectionManager;
    const rawConnection = manager.connection;
    const openingAbortController = this.openingAbortController;
    this.openingAbortController = null;

    // Attach rejection handling immediately so late or post-deadline rejections
    // from manager.close() never surface as unhandled promise rejections.
    const connectionClosePromise = manager.close().catch((err: unknown) => {
      this.logger.warn(
        `Error closing RabbitMQ connection manager: ${this.formatError(err)}`,
      );
      throw err;
    });
    connectionClosePromise.catch(() => undefined);

    if (!rawConnection && openingAbortController) {
      this.logger.log(
        'Aborting in-progress RabbitMQ connection handshake during shutdown',
      );
      openingAbortController.abort();
      this.cancelManagerRetryTimer(manager);
      await Promise.race([
        connectionClosePromise.catch(() => undefined),
        new Promise<void>((resolve) => {
          const settleTimer = setTimeout(resolve, Math.min(remainingMs(), 50));
          settleTimer.unref?.();
        }),
      ]);
      this.cancelManagerRetryTimer(manager);
    } else {
      const closeResult = await this.runShutdownPhase(
        'Connection cleanup',
        () => connectionClosePromise,
        remainingMs(),
      );

      if (closeResult !== 'completed') {
        this.forceDestroyRawConnection(rawConnection);
      }
      this.cancelManagerRetryTimer(manager);
    }

    this.consumers.clear();
    this.releaseAllRetiringWrappers();
    this.publisherWrapper = null;
    this.activePublisherChannel = null;
    this.connectionManager = null;

    this.logger.log('RabbitMQ messaging infrastructure shut down');
  }

  isShutdownInProgress(): boolean {
    return this.isShuttingDown;
  }

  waitForRetryDelay(delayMs: number): Promise<void> {
    if (this.isShuttingDown) {
      return Promise.reject(
        new MessagingConnectionError(
          'Cannot retry publish: RabbitMQ messaging is shutting down',
        ),
      );
    }

    return new Promise<void>((resolve, reject) => {
      const entry: PendingRetryWait = {
        timer: setTimeout(() => {
          this.pendingRetryWaits.delete(entry);
          resolve();
        }, delayMs),
        reject,
      };
      this.pendingRetryWaits.add(entry);
    });
  }

  isConfigured(): boolean {
    return this.config.url !== null;
  }

  isConnected(): boolean {
    return Boolean(
      this.connectionManager?.isConnected() && this.activePublisherChannel,
    );
  }

  async publishOnce(params: RawPublishParams): Promise<void> {
    if (!this.config.url) {
      throw new MessagingConfigurationError(
        'Cannot publish event: RABBITMQ_URL is not configured',
      );
    }

    if (this.isShuttingDown) {
      throw new MessagingConnectionError(
        'Cannot publish event: RabbitMQ messaging is shutting down',
      );
    }

    const channel = this.activePublisherChannel;
    if (!this.connectionManager?.isConnected() || !channel) {
      throw new MessagingConnectionError(
        'RabbitMQ publisher channel is currently unavailable',
      );
    }

    if (this.publisherBackpressured) {
      throw new MessagingConnectionError(
        'RabbitMQ publisher channel is under write backpressure; awaiting drain',
      );
    }

    if (this.inFlightPublishes.size >= this.config.maxInFlightPublishes) {
      throw new MessagingPublishError(
        `Maximum outstanding publish operations limit (${this.config.maxInFlightPublishes}) reached`,
        1,
      );
    }

    const publishAttemptId = randomUUID();

    return new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const entry = this.inFlightPublishes.get(publishAttemptId);
        if (!entry || entry.callerSettled) {
          return;
        }
        // Keep the entry in inFlightPublishes until broker confirmation or
        // channel closure so timed-out writes do not free transport capacity.
        entry.callerSettled = true;
        entry.timer = null;
        reject(
          new MessagingTimeoutError(
            `Publishing event "${params.eventId}" timed out after ${params.timeoutMs}ms; delivery outcome is ambiguous because broker confirmation is still pending`,
          ),
        );
      }, params.timeoutMs);

      const pendingEntry: PendingPublish = {
        eventId: params.eventId,
        channel,
        resolve,
        reject,
        timer,
        callerSettled: false,
        returnedError: null,
      };

      this.inFlightPublishes.set(publishAttemptId, pendingEntry);

      const publishOptions: amqplib.Options.Publish = {
        persistent: params.persistent,
        mandatory: params.mandatory,
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        messageId: params.eventId,
        correlationId: params.correlationId,
        timestamp: Math.floor(Date.now() / 1000),
        headers: {
          ...params.headers,
          [MESSAGING_HEADERS.PUBLISH_CORRELATION_ID]: publishAttemptId,
        },
      };

      try {
        const hasBufferSpace = channel.publish(
          this.config.exchange,
          params.routingKey,
          params.content,
          publishOptions,
          (err) => {
            const pending = this.inFlightPublishes.get(publishAttemptId);
            if (!pending) {
              return;
            }
            this.inFlightPublishes.delete(publishAttemptId);
            if (pending.timer) {
              clearTimeout(pending.timer);
              pending.timer = null;
            }

            if (pending.callerSettled) {
              if (err) {
                const reason =
                  err instanceof Error
                    ? sanitizeErrorMessage(err.message)
                    : String(err);
                this.logger.warn(
                  `Late publish confirmation failure after caller settlement for event "${pending.eventId}": ${reason}`,
                );
              }
              return;
            }

            pending.callerSettled = true;

            if (err) {
              const reason =
                err instanceof Error
                  ? sanitizeErrorMessage(err.message)
                  : String(err);
              pending.reject(
                new MessagingConnectionError(
                  `Broker rejected or failed publish confirmation for event "${params.eventId}": ${reason}`,
                  { cause: err },
                ),
              );
              return;
            }

            if (pending.returnedError) {
              pending.reject(pending.returnedError);
              return;
            }

            pending.resolve();
          },
        );

        if (!hasBufferSpace) {
          this.publisherBackpressured = true;
          this.logger.warn(
            `Publisher channel write buffer full after handoff of event "${params.eventId}"; pausing new writes until drain or channel replacement`,
          );
        }
      } catch (err: unknown) {
        const pending = this.inFlightPublishes.get(publishAttemptId);
        if (pending) {
          this.inFlightPublishes.delete(publishAttemptId);
          if (pending.timer) {
            clearTimeout(pending.timer);
            pending.timer = null;
          }
          if (pending.callerSettled) {
            return;
          }
          pending.callerSettled = true;
        }
        reject(
          new MessagingConnectionError(
            `Failed to write event "${params.eventId}" to RabbitMQ channel: ${this.formatError(err)}`,
            { cause: err },
          ),
        );
      }
    });
  }

  async registerConsumer(params: RawConsumerParams): Promise<ConsumerHandle> {
    if (!this.config.url || !this.connectionManager) {
      throw new MessagingConfigurationError(
        'Cannot register consumer: RABBITMQ_URL is not configured',
      );
    }

    if (this.isShuttingDown) {
      throw new MessagingConnectionError(
        'Cannot register consumer: RabbitMQ messaging is shutting down',
      );
    }

    if (this.consumers.has(params.queue)) {
      throw new MessagingConsumerRegistrationError(
        `A consumer is already registered for queue "${params.queue}"`,
      );
    }

    if (this.retiringQueueWrappers.has(params.queue)) {
      throw new MessagingConsumerRegistrationError(
        `Previous consumer cleanup is still in progress for queue "${params.queue}"`,
      );
    }

    const registrationId = randomUUID();
    const wrapper = this.connectionManager.createChannel({
      name: `acadify-consumer:${params.queue}:${registrationId}`,
      confirm: false,
      json: false,
    });

    const registration: ConsumerRegistration = {
      id: registrationId,
      queue: params.queue,
      routingKeys: [...params.routingKeys],
      prefetch: params.prefetch,
      durable: params.durable,
      onMessage: params.onMessage,
      wrapper,
      activeChannel: null,
      establishingChannel: null,
      consumerTag: null,
      cancelled: false,
      expired: false,
      wrapperRetired: false,
      recoveryPending: false,
      recoveryTimer: null,
      recovering: false,
      unregisterPromise: null,
      setupGeneration: 0,
      channelGeneration: 0,
      pendingSetup: null,
    };

    // Reserve queue entry immediately to prevent concurrent duplicate registrations.
    this.consumers.set(params.queue, registration);
    this.attachConsumerWrapperListeners(registration, wrapper);

    try {
      await this.awaitConsumerSetup(
        wrapper,
        registration,
        params.registrationTimeoutMs,
        true,
      );
    } catch (err: unknown) {
      registration.cancelled = true;
      registration.expired = true;
      if (registration.pendingSetup?.wrapper === wrapper) {
        registration.pendingSetup = null;
      }
      if (registration.recoveryTimer) {
        clearTimeout(registration.recoveryTimer);
        registration.recoveryTimer = null;
      }
      if (this.consumers.get(params.queue) === registration) {
        this.consumers.delete(params.queue);
      }
      await this.closeWrapperBounded(
        params.queue,
        registration.wrapper,
        MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
      );
      throw err;
    }

    let cancelPromise: Promise<void> | null = null;

    return {
      queue: params.queue,
      cancel: () => {
        if (!cancelPromise) {
          cancelPromise = this.unregisterConsumer(
            params.queue,
            registration.id,
          );
        }
        return cancelPromise;
      },
    };
  }

  async unregisterConsumer(
    queue: string,
    expectedRegistrationId?: string,
  ): Promise<void> {
    const entry = this.consumers.get(queue);
    if (!entry) {
      return;
    }
    if (
      expectedRegistrationId !== undefined &&
      entry.id !== expectedRegistrationId
    ) {
      return;
    }

    if (entry.unregisterPromise) {
      await entry.unregisterPromise;
      return;
    }

    entry.cancelled = true;
    entry.recoveryPending = false;
    entry.pendingSetup = null;
    if (entry.recoveryTimer) {
      clearTimeout(entry.recoveryTimer);
      entry.recoveryTimer = null;
    }

    entry.unregisterPromise = this.performUnregisterConsumer(queue, entry);
    await entry.unregisterPromise;
  }

  private async performUnregisterConsumer(
    queue: string,
    entry: ConsumerRegistration,
  ): Promise<void> {
    try {
      if (entry.activeChannel && entry.consumerTag) {
        try {
          await this.runWithTimeout(
            entry.activeChannel.cancel(entry.consumerTag),
            MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
          );
        } catch (err: unknown) {
          this.logger.warn(
            `Failed to cancel consumer tag for queue "${queue}": ${this.formatError(err)}`,
          );
        }
        entry.activeChannel = null;
        entry.consumerTag = null;
      }
    } finally {
      // Establish retirement ownership before releasing the queue reservation
      // so concurrent registrations cannot allocate a replacement prematurely.
      entry.wrapperRetired = true;
      this.startRetiringWrapper(queue, entry.wrapper);
      if (this.consumers.get(queue) === entry) {
        this.consumers.delete(queue);
      }
    }

    await this.closeWrapperBounded(
      queue,
      entry.wrapper,
      MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
    );

    this.logger.log(`Consumer unregistered for queue "${queue}"`);
  }

  private async setupPublisherChannel(
    channel: amqplib.ConfirmChannel,
  ): Promise<void> {
    await channel.assertExchange(
      this.config.exchange,
      MESSAGING_DEFAULTS.EXCHANGE_TYPE,
      { durable: MESSAGING_DEFAULTS.DURABLE_EXCHANGE },
    );

    const onReturn = (msg: amqplib.Message): void => {
      this.handleReturnedMessage(msg);
    };

    const onDrain = (): void => {
      if (this.activePublisherChannel === channel) {
        this.publisherBackpressured = false;
      }
    };

    const onError = (err: Error): void => {
      this.logger.error(
        `Underlying publisher channel error: ${sanitizeErrorMessage(err.message)}`,
      );
    };

    const onClose = (): void => {
      channel.removeListener('return', onReturn);
      channel.removeListener('drain', onDrain);
      channel.removeListener('error', onError);
      channel.removeListener('close', onClose);

      if (this.activePublisherChannel === channel) {
        this.activePublisherChannel = null;
        this.publisherBackpressured = false;
      }
      this.rejectPublishesForChannel(
        channel,
        new MessagingConnectionError('RabbitMQ publisher channel closed'),
      );
    };

    channel.on('return', onReturn);
    channel.on('drain', onDrain);
    channel.on('error', onError);
    channel.on('close', onClose);

    this.publisherBackpressured = false;
    this.activePublisherChannel = channel;
  }

  private handleReturnedMessage(msg: amqplib.Message): void {
    const fields = msg.fields as unknown as {
      replyCode?: number;
      replyText?: string;
      exchange: string;
      routingKey: string;
    };
    const replyCode = fields.replyCode ?? 312;
    const replyText = fields.replyText ?? 'NO_ROUTE';

    const rawHeader: unknown =
      msg.properties.headers?.[MESSAGING_HEADERS.PUBLISH_CORRELATION_ID];
    const publishAttemptId =
      typeof rawHeader === 'string' ? rawHeader : undefined;

    if (!publishAttemptId) {
      this.logger.warn(
        `Received unroutable returned message without correlation header (exchange="${fields.exchange}", routingKey="${fields.routingKey}", replyCode=${replyCode})`,
      );
      return;
    }

    const pending = this.inFlightPublishes.get(publishAttemptId);
    if (!pending) {
      return;
    }

    const unroutableError = new MessagingUnroutableError({
      exchange: fields.exchange,
      routingKey: fields.routingKey,
      replyCode,
      replyText,
    });

    pending.returnedError = unroutableError;

    // Keep entry in inFlightPublishes until the corresponding basic.ack confirm
    // callback fires or the channel closes, while settling the caller immediately.
    if (pending.callerSettled) {
      this.logger.warn(
        `Received late mandatory return after caller timeout for event "${pending.eventId}" (routingKey="${fields.routingKey}", replyCode=${replyCode})`,
      );
      return;
    }

    pending.callerSettled = true;
    if (pending.timer) {
      clearTimeout(pending.timer);
      pending.timer = null;
    }
    pending.reject(unroutableError);
  }

  private rejectPublishesForChannel(
    channel: amqplib.ConfirmChannel,
    error: Error,
  ): void {
    for (const [publishAttemptId, pending] of this.inFlightPublishes) {
      if (pending.channel !== channel) {
        continue;
      }
      this.inFlightPublishes.delete(publishAttemptId);
      if (pending.timer) {
        clearTimeout(pending.timer);
        pending.timer = null;
      }
      if (!pending.callerSettled) {
        pending.callerSettled = true;
        pending.reject(error);
      }
    }
  }

  private rejectAllInFlightPublishes(error: Error): void {
    for (const [publishAttemptId, pending] of this.inFlightPublishes) {
      this.inFlightPublishes.delete(publishAttemptId);
      if (pending.timer) {
        clearTimeout(pending.timer);
        pending.timer = null;
      }
      if (!pending.callerSettled) {
        pending.callerSettled = true;
        pending.reject(error);
      }
    }
  }

  private attachConsumerWrapperListeners(
    registration: ConsumerRegistration,
    wrapper: ChannelWrapper,
  ): void {
    wrapper.on('error', (err) => {
      if (
        this.isShuttingDown ||
        registration.cancelled ||
        registration.wrapper !== wrapper
      ) {
        return;
      }

      const reason = this.formatError(err);
      this.logger.error(
        `Consumer channel error for queue "${registration.queue}": ${reason}`,
      );

      const pending = registration.pendingSetup;
      if (pending && pending.wrapper === wrapper) {
        registration.pendingSetup = null;
        pending.reject(
          err instanceof Error
            ? new MessagingConsumerRegistrationError(
                `Failed to initialize consumer for queue "${registration.queue}": ${reason}`,
                { cause: err },
              )
            : new MessagingConsumerRegistrationError(
                `Failed to initialize consumer for queue "${registration.queue}"`,
              ),
        );
      }
    });
  }

  private isRegistrationActive(
    registration: ConsumerRegistration,
    wrapper: ChannelWrapper,
  ): boolean {
    return (
      !this.isShuttingDown &&
      !registration.cancelled &&
      !registration.expired &&
      this.consumers.get(registration.queue) === registration &&
      registration.wrapper === wrapper
    );
  }

  private async abortStaleChannelSetup(
    channel: amqplib.Channel,
  ): Promise<void> {
    await channel.close().catch(() => undefined);
  }

  private async runConsumerSetup(
    registration: ConsumerRegistration,
    wrapper: ChannelWrapper,
    channel: amqplib.Channel,
    expectedGeneration?: number,
  ): Promise<void> {
    const isCurrentPending = (): boolean => {
      const pending = registration.pendingSetup;
      if (!pending || pending.wrapper !== wrapper) {
        return false;
      }
      if (
        expectedGeneration !== undefined &&
        pending.generation !== expectedGeneration
      ) {
        return false;
      }
      return true;
    };

    if (!this.isRegistrationActive(registration, wrapper)) {
      await this.abortStaleChannelSetup(channel);
      return;
    }

    const channelGeneration = ++registration.channelGeneration;

    const isOwnedChannel = (): boolean =>
      this.isRegistrationActive(registration, wrapper) &&
      registration.channelGeneration === channelGeneration &&
      (registration.activeChannel === channel ||
        registration.establishingChannel === channel);

    try {
      await channel.assertExchange(
        this.config.exchange,
        MESSAGING_DEFAULTS.EXCHANGE_TYPE,
        { durable: MESSAGING_DEFAULTS.DURABLE_EXCHANGE },
      );

      if (
        !this.isRegistrationActive(registration, wrapper) ||
        registration.channelGeneration !== channelGeneration
      ) {
        await this.abortStaleChannelSetup(channel);
        return;
      }

      await channel.assertQueue(registration.queue, {
        durable: registration.durable,
      });

      for (const routingKey of registration.routingKeys) {
        if (
          !this.isRegistrationActive(registration, wrapper) ||
          registration.channelGeneration !== channelGeneration
        ) {
          await this.abortStaleChannelSetup(channel);
          return;
        }
        await channel.bindQueue(
          registration.queue,
          this.config.exchange,
          routingKey,
        );
      }

      if (
        !this.isRegistrationActive(registration, wrapper) ||
        registration.channelGeneration !== channelGeneration
      ) {
        await this.abortStaleChannelSetup(channel);
        return;
      }

      await channel.prefetch(registration.prefetch);

      if (
        !this.isRegistrationActive(registration, wrapper) ||
        registration.channelGeneration !== channelGeneration
      ) {
        await this.abortStaleChannelSetup(channel);
        return;
      }

      channel.once('close', () => {
        if (registration.establishingChannel === channel) {
          registration.establishingChannel = null;
        }
        if (registration.activeChannel === channel) {
          registration.activeChannel = null;
          registration.consumerTag = null;
        }
      });

      // Record channel ownership before invoking consume() so valid early
      // deliveries arriving prior to consume() resolution are admitted.
      registration.establishingChannel = channel;
      let cancelledDuringEstablishment = false;

      const consumeReply = await channel.consume(
        registration.queue,
        (msg) => {
          if (!msg) {
            if (!isOwnedChannel()) {
              return;
            }
            const wasEstablishing =
              registration.activeChannel === null &&
              registration.establishingChannel === channel;
            registration.establishingChannel = null;
            registration.activeChannel = null;
            registration.consumerTag = null;
            if (wasEstablishing) {
              cancelledDuringEstablishment = true;
              this.logger.warn(
                `Consumer for queue "${registration.queue}" was cancelled by the broker during establishment`,
              );
            } else {
              this.logger.warn(
                `Consumer for queue "${registration.queue}" was cancelled by the broker; scheduling recovery`,
              );
              this.scheduleConsumerRecovery(registration);
            }
            return;
          }

          if (!isOwnedChannel()) {
            this.logger.warn(
              `Rejecting delivery with requeue=true for inactive or superseded consumer on queue "${registration.queue}"`,
            );
            try {
              channel.nack(msg, false, true);
            } catch (err: unknown) {
              this.logger.warn(
                `Failed to NACK obsolete delivery for queue "${registration.queue}": ${this.formatError(err)}`,
              );
            }
            return;
          }

          const task = registration
            .onMessage(channel, msg)
            .catch((err: unknown) => {
              this.logger.error(
                `Terminal delivery error for queue "${registration.queue}": ${this.formatError(err)}`,
              );
            })
            .finally(() => {
              this.activeHandlerPromises.delete(task);
            });
          this.activeHandlerPromises.add(task);
        },
        { noAck: MESSAGING_DEFAULTS.NO_ACK },
      );

      if (registration.establishingChannel === channel) {
        registration.establishingChannel = null;
      }

      if (cancelledDuringEstablishment) {
        await this.abortStaleChannelSetup(channel);
        const cancelErr = new MessagingConsumerRegistrationError(
          `Consumer for queue "${registration.queue}" was cancelled by the broker during establishment`,
        );
        if (isCurrentPending() && registration.pendingSetup) {
          const pending = registration.pendingSetup;
          registration.pendingSetup = null;
          pending.reject(cancelErr);
          return;
        }
        if (
          this.isRegistrationActive(registration, wrapper) &&
          this.connectionManager?.isConnected()
        ) {
          this.scheduleConsumerRecovery(registration);
        }
        throw cancelErr;
      }

      if (
        !this.isRegistrationActive(registration, wrapper) ||
        registration.channelGeneration !== channelGeneration
      ) {
        await channel.cancel(consumeReply.consumerTag).catch(() => undefined);
        await this.abortStaleChannelSetup(channel);
        return;
      }

      registration.activeChannel = channel;
      registration.consumerTag = consumeReply.consumerTag;
      registration.recovering = false;
      registration.recoveryPending = false;
      if (registration.recoveryTimer) {
        clearTimeout(registration.recoveryTimer);
        registration.recoveryTimer = null;
      }

      this.logger.log(
        `Consumer registered for queue "${registration.queue}" (prefetch=${registration.prefetch}, bindings=[${registration.routingKeys.join(', ')}])`,
      );

      if (isCurrentPending() && registration.pendingSetup) {
        const pending = registration.pendingSetup;
        registration.pendingSetup = null;
        pending.resolve();
      }
    } catch (err: unknown) {
      if (registration.establishingChannel === channel) {
        registration.establishingChannel = null;
      }
      if (isCurrentPending() && registration.pendingSetup) {
        const pending = registration.pendingSetup;
        registration.pendingSetup = null;
        pending.reject(
          err instanceof Error
            ? new MessagingConsumerRegistrationError(
                `Failed to initialize consumer for queue "${registration.queue}": ${sanitizeErrorMessage(err.message)}`,
                { cause: err },
              )
            : new MessagingConsumerRegistrationError(
                `Failed to initialize consumer for queue "${registration.queue}"`,
              ),
        );
      } else if (
        !registration.pendingSetup &&
        this.isRegistrationActive(registration, wrapper)
      ) {
        // Setup failed on an ordinary reconnect after initial registration had
        // already succeeded; clear stale channel state and schedule recovery.
        registration.activeChannel = null;
        registration.consumerTag = null;
        this.logger.warn(
          `Reconnect setup failed for queue "${registration.queue}": ${this.formatError(err)}`,
        );
        if (this.connectionManager?.isConnected()) {
          this.scheduleConsumerRecovery(registration);
        }
      }
      throw err;
    }
  }

  private scheduleConsumerRecovery(
    registration: ConsumerRegistration,
    delayMs = Math.min(this.config.reconnectIntervalMs, 1000),
  ): void {
    if (
      this.isShuttingDown ||
      registration.cancelled ||
      registration.expired ||
      this.consumers.get(registration.queue) !== registration
    ) {
      return;
    }

    if (registration.recovering || registration.recoveryTimer) {
      return;
    }

    registration.recoveryTimer = setTimeout(() => {
      registration.recoveryTimer = null;
      void this.recoverCancelledConsumer(registration);
    }, delayMs);
  }

  private async recoverCancelledConsumer(
    registration: ConsumerRegistration,
  ): Promise<void> {
    if (
      this.isShuttingDown ||
      registration.cancelled ||
      registration.expired ||
      this.consumers.get(registration.queue) !== registration ||
      registration.activeChannel !== null
    ) {
      return;
    }

    if (!this.connectionManager?.isConnected()) {
      // If the wrapper was already retired (its reconnect listener was removed
      // by close()), preserve pending recovery until connect fires; otherwise
      // AmqpConnectionManager will re-run setup on the active wrapper.
      if (registration.wrapperRetired) {
        registration.recoveryPending = true;
      }
      return;
    }

    registration.recovering = true;
    registration.recoveryPending = false;

    const oldWrapper = registration.wrapper;
    if (!registration.wrapperRetired) {
      registration.wrapperRetired = true;
      await this.closeWrapperBounded(
        registration.queue,
        oldWrapper,
        MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
      );
    }

    if (this.retiringQueueWrappers.has(registration.queue)) {
      this.logger.warn(
        `Deferring consumer recovery for queue "${registration.queue}" because previous wrapper cleanup is still outstanding`,
      );
      registration.recovering = false;
      if (
        !this.isShuttingDown &&
        !registration.cancelled &&
        !registration.expired &&
        this.consumers.get(registration.queue) === registration
      ) {
        if (this.connectionManager?.isConnected()) {
          this.scheduleConsumerRecovery(
            registration,
            this.config.reconnectIntervalMs,
          );
        } else {
          registration.recoveryPending = true;
        }
      }
      return;
    }

    if (
      this.isShuttingDown ||
      registration.cancelled ||
      registration.expired ||
      this.consumers.get(registration.queue) !== registration
    ) {
      registration.recovering = false;
      return;
    }

    if (!this.connectionManager?.isConnected()) {
      registration.recoveryPending = true;
      registration.recovering = false;
      return;
    }

    const newWrapper = this.connectionManager.createChannel({
      name: `acadify-consumer:${registration.queue}:${registration.id}`,
      confirm: false,
      json: false,
    });

    registration.wrapper = newWrapper;
    registration.wrapperRetired = false;
    registration.recoveryPending = false;
    this.attachConsumerWrapperListeners(registration, newWrapper);

    if (!this.isRegistrationActive(registration, newWrapper)) {
      registration.recovering = false;
      registration.wrapperRetired = true;
      await this.closeWrapperBounded(
        registration.queue,
        newWrapper,
        MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
      );
      return;
    }

    try {
      await this.awaitConsumerSetup(
        newWrapper,
        registration,
        this.config.publishTimeoutMs,
        false,
      );
    } catch (err: unknown) {
      this.logger.warn(
        `Consumer recovery attempt failed for queue "${registration.queue}": ${this.formatError(err)}`,
      );
    } finally {
      if (!registration.activeChannel) {
        registration.recovering = false;
        if (this.isRegistrationActive(registration, newWrapper)) {
          if (this.connectionManager?.isConnected()) {
            this.scheduleConsumerRecovery(
              registration,
              this.config.reconnectIntervalMs,
            );
          } else if (registration.wrapperRetired) {
            registration.recoveryPending = true;
          }
        }
      }
    }
  }

  private resumePendingConsumerRecoveries(): void {
    if (this.isShuttingDown) {
      return;
    }

    for (const registration of this.consumers.values()) {
      if (
        !this.isShuttingDown &&
        !registration.cancelled &&
        !registration.expired &&
        registration.activeChannel === null &&
        registration.recoveryPending &&
        !registration.recovering &&
        !registration.recoveryTimer
      ) {
        this.scheduleConsumerRecovery(registration, 0);
      }
    }
  }

  private async awaitConsumerSetup(
    wrapper: ChannelWrapper,
    registration: ConsumerRegistration,
    timeoutMs: number,
    expireOnTimeout: boolean,
  ): Promise<void> {
    const generation = ++registration.setupGeneration;

    await new Promise<void>((resolve, reject) => {
      let settled = false;

      const isCurrentPending = (): boolean => {
        const pending = registration.pendingSetup;
        return Boolean(
          pending &&
          pending.wrapper === wrapper &&
          pending.generation === generation,
        );
      };

      const cleanup = (): void => {
        clearTimeout(timer);
        if (isCurrentPending()) {
          registration.pendingSetup = null;
        }
      };

      const succeed = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve();
      };

      const fail = (err: Error): void => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(err);
      };

      registration.pendingSetup = {
        wrapper,
        generation,
        resolve: succeed,
        reject: fail,
      };

      // Start the deadline before initiating setup so declaration, binding,
      // prefetch, and basic.consume are all covered.
      const timer = setTimeout(() => {
        if (expireOnTimeout) {
          registration.expired = true;
          registration.cancelled = true;
          if (this.consumers.get(registration.queue) === registration) {
            this.consumers.delete(registration.queue);
          }
        }
        fail(
          new MessagingTimeoutError(
            `Timed out after ${timeoutMs}ms waiting to register consumer for queue "${registration.queue}"`,
          ),
        );
      }, timeoutMs);

      wrapper
        .addSetup((channel: amqplib.Channel) =>
          this.runConsumerSetup(registration, wrapper, channel, generation),
        )
        .catch((err: unknown) => {
          if (!isCurrentPending() && settled) {
            return;
          }
          fail(
            err instanceof Error
              ? new MessagingConsumerRegistrationError(
                  `Failed to initialize consumer for queue "${registration.queue}": ${sanitizeErrorMessage(err.message)}`,
                  { cause: err },
                )
              : new MessagingConsumerRegistrationError(
                  `Failed to initialize consumer for queue "${registration.queue}"`,
                ),
          );
        });
    });
  }

  private startRetiringWrapper(
    queue: string,
    wrapper: ChannelWrapper,
  ): RetiringWrapperEntry {
    const existing = this.retiringWrappersByWrapper.get(wrapper);
    if (existing) {
      return existing;
    }

    let queueSet = this.retiringQueueWrappers.get(queue);
    if (!queueSet) {
      queueSet = new Set<ChannelWrapper>();
      this.retiringQueueWrappers.set(queue, queueSet);
    }
    queueSet.add(wrapper);

    const entry: RetiringWrapperEntry = {
      queue,
      wrapper,
      closePromise: Promise.resolve(),
      failed: false,
    };

    entry.closePromise = wrapper
      .close()
      .then(() => {
        this.releaseRetiringWrapper(queue, wrapper);
      })
      .catch((err: unknown) => {
        // Retain ownership when close rejects until confirmed cleanup or
        // relevant transport loss.
        entry.failed = true;
        this.logger.warn(
          `Error while closing channel wrapper for queue "${queue}": ${this.formatError(err)}`,
        );
      });

    this.retiringWrappersByWrapper.set(wrapper, entry);
    return entry;
  }

  private releaseRetiringWrapper(queue: string, wrapper: ChannelWrapper): void {
    this.retiringWrappersByWrapper.delete(wrapper);
    const queueSet = this.retiringQueueWrappers.get(queue);
    if (queueSet) {
      queueSet.delete(wrapper);
      if (queueSet.size === 0) {
        this.retiringQueueWrappers.delete(queue);
      }
    }
  }

  private releaseAllRetiringWrappers(): void {
    this.retiringWrappersByWrapper.clear();
    this.retiringQueueWrappers.clear();
  }

  private async closeWrapperBounded(
    queue: string,
    wrapper: ChannelWrapper,
    timeoutMs: number,
  ): Promise<void> {
    const entry = this.startRetiringWrapper(queue, wrapper);

    try {
      await this.runWithTimeout(entry.closePromise, timeoutMs);
    } catch (err: unknown) {
      this.logger.warn(
        `Timed out while closing channel wrapper for queue "${queue}" (retaining cleanup ownership until transport release): ${this.formatError(err)}`,
      );
    }
  }

  private async closePendingClosingWrappers(): Promise<void> {
    if (this.retiringWrappersByWrapper.size === 0) {
      return;
    }

    const entries = Array.from(this.retiringWrappersByWrapper.values());
    await Promise.allSettled(
      entries.map((entry) => {
        if (!entry.failed) {
          return entry.closePromise;
        }
        return entry.wrapper
          .close()
          .then(() => {
            this.releaseRetiringWrapper(entry.queue, entry.wrapper);
          })
          .catch(() => undefined);
      }),
    );
  }

  private async runWithTimeout<T>(
    promise: Promise<T>,
    timeoutMs: number,
  ): Promise<T> {
    // Ensure background rejection does not surface as unhandled if timeout wins.
    promise.catch(() => undefined);

    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => {
            reject(
              new MessagingTimeoutError(
                `Operation exceeded ${timeoutMs}ms timeout`,
              ),
            );
          }, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }

  private rejectAllPendingRetryWaits(error: Error): void {
    for (const entry of this.pendingRetryWaits) {
      clearTimeout(entry.timer);
      this.pendingRetryWaits.delete(entry);
      entry.reject(error);
    }
  }

  private stopPendingRegistrationsAndRecoveries(): void {
    for (const entry of this.consumers.values()) {
      entry.cancelled = true;
      entry.recoveryPending = false;
      if (entry.recoveryTimer) {
        clearTimeout(entry.recoveryTimer);
        entry.recoveryTimer = null;
      }
      if (entry.pendingSetup) {
        const pending = entry.pendingSetup;
        entry.pendingSetup = null;
        pending.reject(
          new MessagingConnectionError(
            'Messaging infrastructure is shutting down',
          ),
        );
      }
    }
  }

  private async runShutdownPhase(
    phaseName: string,
    operation: () => Promise<void>,
    budgetMs: number,
  ): Promise<ShutdownPhaseResult> {
    if (budgetMs <= 0) {
      this.logger.warn(
        `Shutdown phase "${phaseName}" exceeded overall shutdown deadline (0ms remaining); proceeding with teardown`,
      );
      return 'timed_out';
    }

    let failed = false;
    const opPromise = operation().catch((err: unknown) => {
      failed = true;
      this.logger.warn(
        `Error during shutdown phase "${phaseName}": ${this.formatError(err)}`,
      );
    });

    let timer: NodeJS.Timeout | undefined;
    let timedOut = false;

    try {
      await Promise.race([
        opPromise,
        new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            timedOut = true;
            resolve();
          }, budgetMs);
        }),
      ]);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }

    if (timedOut) {
      this.logger.warn(
        `Shutdown phase "${phaseName}" exceeded its ${budgetMs}ms deadline; initiating remaining teardown (any unfinished unacknowledged messages remain eligible for broker redelivery)`,
      );
      return 'timed_out';
    }

    return failed ? 'failed' : 'completed';
  }

  private async closePublisherWrapper(): Promise<void> {
    if (!this.publisherWrapper) {
      return;
    }
    const wrapper = this.publisherWrapper;
    this.publisherWrapper = null;
    this.activePublisherChannel = null;
    await this.closeWrapperBounded(
      '__publisher__',
      wrapper,
      MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
    );
  }

  /**
   * Clears any pending reconnect wait timer scheduled by `amqp-connection-manager@5.0.1`
   * when `_connect()` fails after `manager.close()` was already invoked.
   */
  private cancelManagerRetryTimer(manager: AmqpConnectionManager): void {
    const internalManager = manager as unknown as {
      _cancelRetriesHandler?: unknown;
    };
    if (typeof internalManager._cancelRetriesHandler === 'function') {
      (internalManager._cancelRetriesHandler as () => void)();
      internalManager._cancelRetriesHandler = undefined;
    }
  }

  /**
   * Emergency transport teardown when `AmqpConnectionManager.close()` fails or stalls.
   * Relies on pinned `amqplib@2.4.4` `ChannelModel.connection` internals (`heartbeater.clear`
   * and `stream.destroy`) to clear heartbeat intervals and close the socket immediately
   * without using `process.exit()`. Guarded for runtime structural safety.
   */
  private forceDestroyRawConnection(
    channelModel: amqplib.ChannelModel | undefined,
  ): void {
    if (!channelModel || typeof channelModel !== 'object') {
      return;
    }

    const internalConnection = (
      channelModel as unknown as { connection?: unknown }
    ).connection;
    if (!internalConnection || typeof internalConnection !== 'object') {
      return;
    }

    const typedInternal = internalConnection as {
      heartbeater?: { clear?: () => void };
      stream?: { destroy?: () => void };
    };

    try {
      if (typeof typedInternal.heartbeater?.clear === 'function') {
        typedInternal.heartbeater.clear();
      }
      if (typeof typedInternal.stream?.destroy === 'function') {
        typedInternal.stream.destroy();
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to force-destroy underlying AMQP socket: ${this.formatError(err)}`,
      );
    }
  }

  private async cancelAllConsumers(): Promise<void> {
    const cancellations: Promise<void>[] = [];

    for (const entry of this.consumers.values()) {
      if (entry.activeChannel && entry.consumerTag) {
        const channel = entry.activeChannel;
        const tag = entry.consumerTag;
        entry.activeChannel = null;
        entry.consumerTag = null;

        cancellations.push(
          channel
            .cancel(tag)
            .then(() => undefined)
            .catch((err: unknown) => {
              this.logger.warn(
                `Failed to cancel consumer for queue "${entry.queue}": ${this.formatError(err)}`,
              );
            }),
        );
      }
    }

    await Promise.all(cancellations);
  }

  private async waitForActiveHandlers(): Promise<void> {
    if (this.activeHandlerPromises.size === 0) {
      return;
    }

    this.logger.log(
      `Waiting for ${this.activeHandlerPromises.size} in-flight consumer handler(s) to finish...`,
    );

    await Promise.allSettled(Array.from(this.activeHandlerPromises));
  }

  private async closeAllConsumerWrappers(): Promise<void> {
    const closings = Array.from(this.consumers.values()).map(
      (entry) =>
        this.startRetiringWrapper(entry.queue, entry.wrapper).closePromise,
    );

    await Promise.allSettled(closings);
    this.consumers.clear();
  }

  private formatError(err: unknown): string {
    if (err instanceof Error) {
      return sanitizeErrorMessage(err.message);
    }
    return sanitizeErrorMessage(String(err));
  }
}
