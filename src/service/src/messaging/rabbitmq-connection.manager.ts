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
import { AsyncLocalStorage } from 'node:async_hooks';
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
  ConsumerRegistrationMode,
  ConsumerRegistrationState,
  MessagingConfig,
  QueueType,
} from './interfaces/messaging.interfaces';
import {
  formatAmqpReplyMetadata,
  formatConfiguredEndpoint,
  formatSafeErrorSummary,
  getSafeAmqpReplyText,
  isReservedDlqQueueName,
  isTerminalConnectionAuthError,
  isTerminalConsumerSetupError,
  logSafeDiagnostic,
  normalizeAmqpReplyCode,
} from './messaging.diagnostics';
import {
  MESSAGING_CONFIG_TOKEN,
  MESSAGING_DEFAULTS,
  MESSAGING_HEADERS,
  MESSAGING_LIMITS,
} from './messaging.constants';

interface PublisherChannelState {
  closed: boolean;
}

interface PendingPublish {
  eventId: string;
  exchange: string;
  routingKey: string;
  channel: amqplib.ConfirmChannel;
  channelState: PublisherChannelState;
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
  dlqQueue: string | null;
  routingKeys: string[];
  prefetch: number;
  durable: boolean;
  queueType: QueueType;
  deadLetter: boolean;
  deliveryLimit: number;
  maxRegistrationAttempts: number | undefined;
  setupAttempts: number;
  onMessage: RawConsumerParams['onMessage'];
  wrapper: ChannelWrapper;
  activeChannel: amqplib.Channel | null;
  establishingChannel: amqplib.Channel | null;
  consumerTag: string | null;
  state: ConsumerRegistrationState;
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
  readySettled: boolean;
  readyPromise: Promise<void>;
  resolveReady: () => void;
  rejectReady: (error: Error) => void;
  activeHandlers: Set<Promise<void>>;
}

export interface RawPublishParams {
  exchange?: string;
  routingKey: string;
  content: Buffer;
  eventId: string;
  mandatory: boolean;
  persistent: boolean;
  expirationMs?: number;
  timeoutMs: number;
  correlationId?: string;
  headers?: Record<string, string | number | boolean>;
}

export interface RawQueueBindingParams {
  queue: string;
  routingKeys: string[];
  durable: boolean;
  queueType: QueueType;
  deadLetter: boolean;
  deliveryLimit?: number;
  arguments?: Record<string, string | number>;
}

export interface RawConsumerParams {
  queue: string;
  routingKeys: string[];
  prefetch: number;
  durable: boolean;
  queueType?: QueueType;
  deadLetter?: boolean;
  deliveryLimit?: number;
  registrationTimeoutMs: number;
  registrationMode?: ConsumerRegistrationMode;
  maxRegistrationAttempts?: number;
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
  private brokerBlocked = false;
  private readonly inFlightPublishes = new Map<string, PendingPublish>();
  private readonly inFlightDrainWaiters = new Set<() => void>();
  private readonly pendingRetryWaits = new Set<PendingRetryWait>();
  private readonly consumers = new Map<string, ConsumerRegistration>();
  private readonly queueBindingWrappers = new Map<string, ChannelWrapper>();
  private readonly ownedDlqs = new Map<string, string>();
  private readonly retiringDlqs = new Map<string, string>();
  private readonly retiringWrappersByWrapper = new Map<
    ChannelWrapper,
    RetiringWrapperEntry
  >();
  private readonly retiringQueueWrappers = new Map<
    string,
    Set<ChannelWrapper>
  >();
  private readonly activeHandlerPromises = new Set<Promise<void>>();
  private readonly admittedHandlerContext = new AsyncLocalStorage<boolean>();
  private openingAbortController: AbortController | null = null;
  private publisherRecoveryTimer: NodeJS.Timeout | null = null;
  private publisherRecovering = false;
  private publisherRecoveryPending = false;
  private isDraining = false;
  private publishAdmissionClosed = false;
  private isShuttingDown = false;
  private terminalAuthError: MessagingConnectionError | null = null;
  private shutdownDeadlineAt: number | null = null;
  private drainPromise: Promise<void> | null = null;
  private shutdownPromise: Promise<void> | null = null;
  private readonly ambiguousPublishErrors = new WeakSet<object>();
  private readonly publisherChannelStates = new WeakMap<
    amqplib.ConfirmChannel,
    PublisherChannelState
  >();
  private readonly errorChannelStates = new WeakMap<
    object,
    PublisherChannelState
  >();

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

    logSafeDiagnostic(
      this.logger,
      'log',
      'Initializing RabbitMQ connection manager',
      { config: this.config },
    );

    const handshakeTimeoutMs = Math.min(
      this.config.publishTimeoutMs,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
    );

    const manager = amqp.connect(null, {
      reconnectTimeInSeconds: this.config.reconnectIntervalMs / 1000,
      heartbeatIntervalInSeconds: this.config.heartbeatIntervalSeconds,
      findServers: () => {
        if (this.isShuttingDown || this.terminalAuthError || !this.config.url) {
          return Promise.reject(
            this.terminalAuthError ??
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
      this.brokerBlocked = false;
      this.terminalAuthError = null;
      logSafeDiagnostic(this.logger, 'log', 'Connected to RabbitMQ broker', {
        config: this.config,
      });
      if (
        this.publisherRecoveryPending &&
        !this.activePublisherChannel &&
        !this.publisherRecovering &&
        !this.publisherRecoveryTimer
      ) {
        this.schedulePublisherRecovery(0);
      }
      this.resumePendingConsumerRecoveries();
    });

    manager.on('disconnect', ({ err }: { err?: unknown }) => {
      const endpoint = this.getBrokerEndpoint();
      const summary =
        err !== undefined
          ? formatSafeErrorSummary(err)
          : 'category=disconnected';
      if (err !== undefined) {
        logSafeDiagnostic(
          this.logger,
          'warn',
          'Disconnected from RabbitMQ broker',
          { config: this.config, err },
        );
      } else {
        this.logger.warn(
          `Disconnected from RabbitMQ broker (${endpoint}, ${summary})`,
        );
      }
      this.activePublisherChannel = null;
      this.publisherBackpressured = false;
      this.brokerBlocked = false;
      this.releaseAllRetiringWrappers();
      this.rejectAllInFlightPublishes(
        new MessagingConnectionError(
          `RabbitMQ connection lost (${endpoint}): ${summary}`,
        ),
      );
    });

    manager.on('connectFailed', ({ err }: { err: unknown }) => {
      this.openingAbortController = null;
      logSafeDiagnostic(
        this.logger,
        'warn',
        'RabbitMQ connection attempt failed',
        { config: this.config, err },
      );
      if (!this.isShuttingDown && isTerminalConnectionAuthError(err)) {
        this.handleTerminalConnectionAuthFailure(manager, err);
        return;
      }
      if (this.isShuttingDown) {
        // Clear any post-close reconnect timer scheduled by
        // amqp-connection-manager@5.0.1 after _connect() rejects post-close.
        queueMicrotask(() => {
          this.cancelManagerRetryTimer(manager);
        });
      }
    });

    manager.on('blocked', () => {
      this.brokerBlocked = true;
      logSafeDiagnostic(
        this.logger,
        'warn',
        'RabbitMQ connection blocked by broker',
        { config: this.config },
      );
    });

    manager.on('unblocked', () => {
      this.brokerBlocked = false;
      logSafeDiagnostic(
        this.logger,
        'log',
        'RabbitMQ connection unblocked by broker',
        { config: this.config },
      );
    });

    manager.on('error', (err: unknown) => {
      logSafeDiagnostic(this.logger, 'error', 'RabbitMQ connection error', {
        config: this.config,
        err,
      });
    });

    this.createPublisherWrapper(manager);
  }

  private createPublisherWrapper(manager: AmqpConnectionManager): void {
    const publisherWrapper = manager.createChannel({
      name: 'acadify-publisher',
      confirm: true,
      json: false,
    });

    publisherWrapper.on('connect', () => {
      logSafeDiagnostic(this.logger, 'log', 'Publisher channel ready', {
        config: this.config,
      });
    });

    publisherWrapper.on('error', (err: unknown) => {
      logSafeDiagnostic(this.logger, 'error', 'Publisher channel error', {
        config: this.config,
        err,
      });
    });

    publisherWrapper.on('close', () => {
      this.logger.debug('Publisher channel wrapper closed');
    });

    this.publisherWrapper = publisherWrapper;

    void publisherWrapper
      .addSetup(async (channel: amqplib.ConfirmChannel) => {
        if (this.publisherWrapper !== publisherWrapper) {
          await this.abortStaleChannelSetup(channel);
          return;
        }
        await this.setupPublisherChannel(channel, publisherWrapper);
      })
      .catch((err: unknown) => {
        logSafeDiagnostic(
          this.logger,
          'error',
          'Failed to set up publisher channel',
          { config: this.config, err },
        );
        if (
          !this.isDraining &&
          !this.isShuttingDown &&
          this.publisherWrapper === publisherWrapper &&
          this.activePublisherChannel === null
        ) {
          this.publisherRecovering = false;
          if (this.connectionManager?.isConnected()) {
            this.schedulePublisherRecovery(this.config.reconnectIntervalMs);
          }
        }
      });
  }

  private schedulePublisherRecovery(
    delayMs = Math.min(this.config.reconnectIntervalMs, 1000),
  ): void {
    if (
      this.isDraining ||
      this.isShuttingDown ||
      !this.connectionManager ||
      this.activePublisherChannel !== null ||
      this.publisherRecovering ||
      this.publisherRecoveryTimer
    ) {
      return;
    }

    this.publisherRecoveryTimer = setTimeout(() => {
      this.publisherRecoveryTimer = null;
      void this.recoverPublisherChannel();
    }, delayMs);
  }

  private async recoverPublisherChannel(): Promise<void> {
    if (
      this.isDraining ||
      this.isShuttingDown ||
      !this.connectionManager ||
      this.activePublisherChannel !== null
    ) {
      return;
    }

    if (!this.connectionManager.isConnected()) {
      this.publisherRecoveryPending = true;
      return;
    }

    this.publisherRecovering = true;
    this.publisherRecoveryPending = false;

    await this.closePublisherWrapper();

    if (
      this.isDraining ||
      this.isShuttingDown ||
      !this.connectionManager ||
      this.activePublisherChannel !== null
    ) {
      this.publisherRecovering = false;
      return;
    }

    if (!this.connectionManager.isConnected()) {
      this.publisherRecoveryPending = true;
      this.publisherRecovering = false;
      return;
    }

    this.createPublisherWrapper(this.connectionManager);
  }

  beginDrain(): Promise<void> {
    if (!this.drainPromise) {
      this.drainPromise = this.performDrain();
    }
    return this.drainPromise;
  }

  onModuleDestroy(): Promise<void> {
    if (!this.shutdownPromise) {
      this.shutdownPromise = this.performShutdown();
    }
    return this.shutdownPromise;
  }

  private async performDrain(): Promise<void> {
    this.isDraining = true;
    this.shutdownDeadlineAt ??= Date.now() + this.config.shutdownGracePeriodMs;
    const remainingMs = (): number =>
      Math.max(0, (this.shutdownDeadlineAt ?? 0) - Date.now());

    this.stopPendingRegistrationsAndRecoveries();

    if (!this.connectionManager) {
      this.publishAdmissionClosed = true;
      this.isShuttingDown = true;
      this.rejectAllPendingRetryWaits(
        new MessagingConnectionError(
          'Messaging infrastructure is shutting down',
        ),
      );
      this.rejectAllInFlightPublishes(
        new MessagingConnectionError(
          'Messaging infrastructure is shutting down',
        ),
      );
      this.publisherBackpressured = false;
      this.brokerBlocked = false;
      return;
    }

    this.logger.log(
      `Draining RabbitMQ messaging infrastructure (budget=${this.config.shutdownGracePeriodMs}ms)...`,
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

    this.publishAdmissionClosed = true;
    this.rejectAllPendingRetryWaits(
      new MessagingConnectionError('Messaging infrastructure is shutting down'),
    );

    if (this.countUnsettledInFlightPublishes() > 0) {
      await this.runShutdownPhase(
        'Publisher confirm draining',
        () => this.waitForInFlightPublishes(),
        remainingMs(),
      );
    }

    this.isShuttingDown = true;
    this.rejectAllInFlightPublishes(
      new MessagingConnectionError('Messaging infrastructure is shutting down'),
    );
    this.publisherBackpressured = false;
    this.brokerBlocked = false;
  }

  private async performShutdown(): Promise<void> {
    await this.beginDrain();

    if (!this.connectionManager) {
      this.consumers.clear();
      this.ownedDlqs.clear();
      this.retiringDlqs.clear();
      return;
    }

    const remainingMs = (): number =>
      Math.max(0, (this.shutdownDeadlineAt ?? 0) - Date.now());

    await this.runShutdownPhase(
      'Channel cleanup',
      async () => {
        await this.closeAllConsumerWrappers();
        await this.closeAllQueueBindingWrappers();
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
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Error closing RabbitMQ connection manager',
        { config: this.config, err },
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
    this.queueBindingWrappers.clear();
    this.ownedDlqs.clear();
    this.retiringDlqs.clear();
    this.releaseAllRetiringWrappers();
    this.publisherWrapper = null;
    this.activePublisherChannel = null;
    this.connectionManager = null;

    this.logger.log('RabbitMQ messaging infrastructure shut down');
  }

  isShutdownInProgress(): boolean {
    return this.isShuttingDown || this.publishAdmissionClosed;
  }

  isPublishBlockedForCaller(): boolean {
    if (this.isShuttingDown || this.publishAdmissionClosed) {
      return true;
    }
    if (!this.isDraining) {
      return false;
    }
    return this.admittedHandlerContext.getStore() !== true;
  }

  isAmbiguousPublishError(err: unknown): boolean {
    if (typeof err !== 'object' || err === null) {
      return false;
    }
    if (this.ambiguousPublishErrors.has(err)) {
      return true;
    }
    return this.errorChannelStates.get(err)?.closed === true;
  }

  waitForRetryDelay(delayMs: number): Promise<void> {
    if (this.terminalAuthError) {
      return Promise.reject(
        new MessagingConnectionError(this.terminalAuthError.message),
      );
    }

    if (this.isPublishBlockedForCaller()) {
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

  hasTerminalAuthError(): boolean {
    return this.terminalAuthError !== null;
  }

  isConfigured(): boolean {
    return this.config.url !== null;
  }

  isConnected(): boolean {
    return Boolean(
      this.connectionManager?.isConnected() && this.activePublisherChannel,
    );
  }

  async registerQueueBinding(params: RawQueueBindingParams): Promise<void> {
    if (!this.config.url || !this.connectionManager) {
      throw new MessagingConfigurationError(
        'Cannot register queue binding: RABBITMQ_URL is not configured',
      );
    }

    if (this.isDraining || this.isShuttingDown) {
      throw new MessagingConnectionError(
        'Cannot register queue binding: RabbitMQ messaging is shutting down',
      );
    }

    const existingWrapper = this.queueBindingWrappers.get(params.queue);
    if (existingWrapper) {
      this.queueBindingWrappers.delete(params.queue);
      await this.closeWrapperBounded(
        `topology:${params.queue}`,
        existingWrapper,
        MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
      );
    }

    const wrapper = this.connectionManager.createChannel({
      name: `acadify-topology:${params.queue}`,
      confirm: false,
      json: false,
    });

    wrapper.on('error', (err: unknown) => {
      logSafeDiagnostic(this.logger, 'error', 'Queue topology channel error', {
        config: this.config,
        err,
      });
    });

    wrapper.on('close', () => {
      this.logger.debug(
        `Queue topology channel wrapper closed (queue=${params.queue})`,
      );
    });

    this.queueBindingWrappers.set(params.queue, wrapper);

    void wrapper
      .addSetup(async (channel: amqplib.Channel) => {
        const isCurrent = (): boolean =>
          !this.isDraining &&
          !this.isShuttingDown &&
          this.queueBindingWrappers.get(params.queue) === wrapper;

        if (!isCurrent()) {
          await this.abortStaleChannelSetup(channel);
          return;
        }

        await this.provisionQueueTopology(channel, params, {
          isSetupCurrent: isCurrent,
        });
      })
      .catch((err: unknown) => {
        logSafeDiagnostic(
          this.logger,
          'error',
          `Failed to declare queue topology for "${params.queue}"`,
          { config: this.config, err },
        );
      });
  }

  async publishOnce(params: RawPublishParams): Promise<void> {
    if (!this.config.url) {
      throw new MessagingConfigurationError(
        'Cannot publish event: RABBITMQ_URL is not configured',
      );
    }

    if (this.terminalAuthError) {
      throw new MessagingConnectionError(this.terminalAuthError.message);
    }

    if (this.isPublishBlockedForCaller()) {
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

    if (this.brokerBlocked) {
      throw new MessagingConnectionError(
        'RabbitMQ connection is blocked by broker resource alarm; awaiting unblock',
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

    const channelState = this.publisherChannelStates.get(channel) ?? {
      closed: false,
    };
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
        this.notifyInFlightPublishesIfEmpty();
        reject(
          new MessagingTimeoutError(
            `Publishing event timed out after ${params.timeoutMs}ms; delivery outcome is ambiguous because broker confirmation is still pending`,
          ),
        );
      }, params.timeoutMs);

      const targetExchange = params.exchange ?? this.config.exchange;

      const pendingEntry: PendingPublish = {
        eventId: params.eventId,
        exchange: targetExchange,
        routingKey: params.routingKey,
        channel,
        channelState,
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
        ...(params.expirationMs !== undefined
          ? { expiration: String(params.expirationMs) }
          : {}),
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
          targetExchange,
          params.routingKey,
          params.content,
          publishOptions,
          (err: unknown) => {
            const pending = this.inFlightPublishes.get(publishAttemptId);
            if (!pending) {
              return;
            }
            this.inFlightPublishes.delete(publishAttemptId);
            if (pending.timer) {
              clearTimeout(pending.timer);
              pending.timer = null;
            }
            this.notifyInFlightPublishesIfEmpty();

            if (pending.callerSettled) {
              if (err) {
                logSafeDiagnostic(
                  this.logger,
                  'warn',
                  'Late publish confirmation failure after caller settlement',
                  { config: this.config, err },
                );
              }
              return;
            }

            pending.callerSettled = true;

            if (err) {
              const endpoint = this.getBrokerEndpoint();
              const isChannelCloseError =
                pending.channelState.closed ||
                (err instanceof Error && err.message === 'channel closed');
              if (isChannelCloseError && typeof err === 'object') {
                this.ambiguousPublishErrors.add(err);
              }
              if (typeof err === 'object') {
                this.errorChannelStates.set(err, pending.channelState);
              }
              const wrapped = new MessagingConnectionError(
                `Broker rejected or failed publish confirmation (${endpoint}): ${formatSafeErrorSummary(err)}`,
              );
              if (isChannelCloseError) {
                this.ambiguousPublishErrors.add(wrapped);
              }
              this.errorChannelStates.set(wrapped, pending.channelState);
              pending.reject(wrapped);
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
          logSafeDiagnostic(
            this.logger,
            'warn',
            'Publisher channel write buffer full after handoff; pausing new writes until drain or channel replacement',
            { config: this.config },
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
          this.notifyInFlightPublishesIfEmpty();
          if (pending.callerSettled) {
            return;
          }
          pending.callerSettled = true;
        }
        reject(
          new MessagingConnectionError(
            `Failed to write event to RabbitMQ channel (${this.getBrokerEndpoint()}): ${formatSafeErrorSummary(err)}`,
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

    if (this.isDraining || this.isShuttingDown) {
      throw new MessagingConnectionError(
        'Cannot register consumer: RabbitMQ messaging is shutting down',
      );
    }

    if (isReservedDlqQueueName(params.queue)) {
      throw new MessagingConsumerRegistrationError(
        `Cannot register consumer on reserved dead-letter queue suffix "${MESSAGING_DEFAULTS.DLQ_SUFFIX}"`,
      );
    }

    if (this.terminalAuthError) {
      const authFailure = new MessagingConsumerRegistrationError(
        `Cannot register consumer: broker authentication failed (${this.getBrokerEndpoint()}): ${formatSafeErrorSummary(this.terminalAuthError)}`,
      );
      if (params.registrationMode === 'background') {
        const rejected = Promise.reject(authFailure);
        rejected.catch(() => undefined);
        return {
          queue: params.queue,
          whenReady: () => rejected,
          getState: () => 'failed',
          cancel: () => Promise.resolve(),
        };
      }
      throw authFailure;
    }

    const deadLetter =
      params.deadLetter ??
      (params.durable && (params.queueType ?? 'quorum') === 'quorum');
    const dlqQueue = deadLetter
      ? `${params.queue}${MESSAGING_DEFAULTS.DLQ_SUFFIX}`
      : null;

    if (this.consumers.has(params.queue)) {
      throw new MessagingConsumerRegistrationError(
        'A consumer is already registered for the requested queue',
      );
    }

    if (this.retiringQueueWrappers.has(params.queue)) {
      throw new MessagingConsumerRegistrationError(
        'Previous consumer cleanup is still in progress for the requested queue',
      );
    }

    if (
      this.ownedDlqs.has(params.queue) ||
      this.retiringDlqs.has(params.queue)
    ) {
      throw new MessagingConsumerRegistrationError(
        'Cannot register consumer: requested queue is already owned as a dead-letter queue',
      );
    }

    if (dlqQueue) {
      if (
        this.consumers.has(dlqQueue) ||
        this.retiringQueueWrappers.has(dlqQueue)
      ) {
        throw new MessagingConsumerRegistrationError(
          'Cannot reserve dead-letter queue: target dead-letter queue is already owned by a consumer',
        );
      }

      if (this.ownedDlqs.has(dlqQueue) || this.retiringDlqs.has(dlqQueue)) {
        throw new MessagingConsumerRegistrationError(
          'Cannot reserve dead-letter queue: dead-letter queue ownership collides with another consumer',
        );
      }
    }

    const registrationId = randomUUID();
    const wrapper = this.connectionManager.createChannel({
      name: `acadify-consumer:${params.queue}:${registrationId}`,
      confirm: false,
      json: false,
    });

    let resolveReady!: () => void;
    let rejectReady!: (error: Error) => void;
    const readyPromise = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    // Prevent spurious unhandled rejections when background callers do not
    // immediately attach a handler to whenReady(); explicit awaits still see the rejection.
    readyPromise.catch(() => undefined);

    const registration: ConsumerRegistration = {
      id: registrationId,
      queue: params.queue,
      dlqQueue,
      routingKeys: [...params.routingKeys],
      prefetch: params.prefetch,
      durable: params.durable,
      queueType: params.queueType ?? (params.durable ? 'quorum' : 'classic'),
      deadLetter,
      deliveryLimit:
        params.deliveryLimit ?? MESSAGING_DEFAULTS.QUORUM_DELIVERY_LIMIT,
      maxRegistrationAttempts: params.maxRegistrationAttempts,
      setupAttempts: 0,
      onMessage: params.onMessage,
      wrapper,
      activeChannel: null,
      establishingChannel: null,
      consumerTag: null,
      state: 'pending',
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
      readySettled: false,
      readyPromise,
      resolveReady,
      rejectReady,
      activeHandlers: new Set<Promise<void>>(),
    };

    // Reserve queue and DLQ ownership immediately to prevent concurrent
    // duplicate registrations or source/DLQ collisions.
    this.consumers.set(params.queue, registration);
    if (dlqQueue) {
      this.ownedDlqs.set(dlqQueue, params.queue);
    }
    this.attachConsumerWrapperListeners(registration, wrapper);

    if (params.registrationMode === 'background') {
      void wrapper
        .addSetup((channel: amqplib.Channel) =>
          this.runConsumerSetup(registration, wrapper, channel),
        )
        .catch((err: unknown) => {
          if (this.isRegistrationActive(registration, wrapper)) {
            logSafeDiagnostic(
              this.logger,
              'warn',
              'Background consumer setup attempt failed; recovery remains scheduled',
              { config: this.config, err },
            );
          }
        });
    } else {
      try {
        await this.awaitConsumerSetup(
          wrapper,
          registration,
          params.registrationTimeoutMs,
          true,
        );
      } catch (err: unknown) {
        const failureError =
          err instanceof Error
            ? err
            : new MessagingConsumerRegistrationError(
                'Failed to initialize consumer',
              );
        const closePromise = this.closeWrapperBounded(
          params.queue,
          registration.wrapper,
          MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
        );
        this.failRegistrationTerminally(registration, failureError, 'failed');
        await closePromise;
        throw err;
      }
    }

    let cancelPromise: Promise<void> | null = null;

    return {
      queue: params.queue,
      whenReady: () => registration.readyPromise,
      getState: () => registration.state,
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
    if (entry.state !== 'failed') {
      entry.state = 'cancelled';
    }
    entry.recoveryPending = false;
    entry.pendingSetup = null;
    if (entry.recoveryTimer) {
      clearTimeout(entry.recoveryTimer);
      entry.recoveryTimer = null;
    }

    if (!entry.readySettled) {
      entry.readySettled = true;
      entry.rejectReady(
        new MessagingConsumerRegistrationError(
          'Consumer registration was cancelled before becoming ready',
        ),
      );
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
          logSafeDiagnostic(
            this.logger,
            'warn',
            'Failed to cancel consumer tag',
            {
              config: this.config,
              err,
            },
          );
        }
      }

      if (entry.activeHandlers.size > 0) {
        try {
          await this.runWithTimeout(
            Promise.allSettled(Array.from(entry.activeHandlers)),
            this.config.shutdownGracePeriodMs,
          );
        } catch (err: unknown) {
          logSafeDiagnostic(
            this.logger,
            'warn',
            'Timed out waiting for active consumer handlers during cancellation',
            { config: this.config, err },
          );
        }
      }

      entry.activeChannel = null;
      entry.consumerTag = null;
    } finally {
      // Establish retirement ownership before releasing queue/DLQ reservations
      // so concurrent registrations cannot allocate a colliding resource prematurely.
      entry.wrapperRetired = true;
      this.startRetiringWrapper(queue, entry.wrapper);
      this.releaseConsumerReservation(entry);
    }

    await this.closeWrapperBounded(
      queue,
      entry.wrapper,
      MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
    );

    logSafeDiagnostic(this.logger, 'log', 'Consumer unregistered', {
      config: this.config,
    });
  }

  private getDlxExchangeName(): string {
    return `${this.config.exchange}${MESSAGING_DEFAULTS.DLX_EXCHANGE_SUFFIX}`;
  }

  private buildQueueTopologyArguments(params: {
    queueType: QueueType;
    deadLetter: boolean;
    dlxExchange?: string;
    dlqName?: string;
    deliveryLimit?: number;
    arguments?: Record<string, string | number>;
  }): Record<string, string | number> {
    const queueArguments: Record<string, string | number> = {
      ...(params.arguments ?? {}),
    };

    if (params.queueType === 'quorum') {
      queueArguments['x-queue-type'] = 'quorum';
    }

    if (params.deadLetter && params.dlxExchange && params.dlqName) {
      queueArguments['x-dead-letter-exchange'] = params.dlxExchange;
      queueArguments['x-dead-letter-routing-key'] = params.dlqName;
      if (params.queueType === 'quorum') {
        queueArguments['x-dead-letter-strategy'] = 'at-least-once';
        queueArguments['x-overflow'] = 'reject-publish';
        if (params.deliveryLimit !== undefined) {
          queueArguments['x-delivery-limit'] = params.deliveryLimit;
        }
      }
    }

    return queueArguments;
  }

  private async provisionQueueTopology(
    channel: amqplib.Channel,
    params: RawQueueBindingParams & { dlqQueue?: string },
    options?: {
      isSetupCurrent?: () => boolean;
      rejectDlqWithActiveConsumers?: boolean;
    },
  ): Promise<boolean> {
    const isSetupCurrent = options?.isSetupCurrent ?? (() => true);

    await channel.assertExchange(
      this.config.exchange,
      MESSAGING_DEFAULTS.EXCHANGE_TYPE,
      { durable: MESSAGING_DEFAULTS.DURABLE_EXCHANGE },
    );

    if (!isSetupCurrent()) {
      return false;
    }

    let dlxExchange: string | undefined;
    let dlqName: string | undefined;

    if (params.deadLetter) {
      dlxExchange = this.getDlxExchangeName();
      dlqName =
        params.dlqQueue ?? `${params.queue}${MESSAGING_DEFAULTS.DLQ_SUFFIX}`;

      await channel.assertExchange(
        dlxExchange,
        MESSAGING_DEFAULTS.DLX_EXCHANGE_TYPE,
        { durable: MESSAGING_DEFAULTS.DURABLE_EXCHANGE },
      );

      const dlqReply = await channel.assertQueue(dlqName, {
        durable: true,
        arguments: {
          'x-queue-type': 'quorum',
        },
      });
      if (options?.rejectDlqWithActiveConsumers && dlqReply.consumerCount > 0) {
        throw new MessagingConsumerRegistrationError(
          'Refusing to adopt existing dead-letter queue with active consumer(s)',
        );
      }
      await channel.bindQueue(dlqName, dlxExchange, dlqName);
    }

    const queueArguments = this.buildQueueTopologyArguments({
      queueType: params.queueType,
      deadLetter: params.deadLetter,
      dlxExchange,
      dlqName,
      deliveryLimit: params.deliveryLimit,
      arguments: params.arguments,
    });

    await channel.assertQueue(params.queue, {
      durable: params.durable,
      ...(Object.keys(queueArguments).length > 0
        ? { arguments: queueArguments }
        : {}),
    });

    for (const routingKey of params.routingKeys) {
      if (!isSetupCurrent()) {
        return false;
      }
      await channel.bindQueue(params.queue, this.config.exchange, routingKey);
    }

    return isSetupCurrent();
  }

  private async closeAllQueueBindingWrappers(): Promise<void> {
    const entries = Array.from(this.queueBindingWrappers.entries());
    this.queueBindingWrappers.clear();

    await Promise.all(
      entries.map(([queue, wrapper]) =>
        this.closeWrapperBounded(
          `topology:${queue}`,
          wrapper,
          MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
        ),
      ),
    );
  }

  private async setupPublisherChannel(
    channel: amqplib.ConfirmChannel,
    ownerWrapper: ChannelWrapper,
  ): Promise<void> {
    await channel.assertExchange(
      this.config.exchange,
      MESSAGING_DEFAULTS.EXCHANGE_TYPE,
      { durable: MESSAGING_DEFAULTS.DURABLE_EXCHANGE },
    );
    await channel.assertExchange(
      this.getDlxExchangeName(),
      MESSAGING_DEFAULTS.DLX_EXCHANGE_TYPE,
      { durable: MESSAGING_DEFAULTS.DURABLE_EXCHANGE },
    );

    const channelState: PublisherChannelState = { closed: false };
    this.publisherChannelStates.set(channel, channelState);

    const onReturn = (msg: amqplib.Message): void => {
      this.handleReturnedMessage(msg);
    };

    const onDrain = (): void => {
      if (this.activePublisherChannel === channel) {
        this.publisherBackpressured = false;
      }
    };

    const onError = (err: unknown): void => {
      logSafeDiagnostic(
        this.logger,
        'error',
        'Underlying publisher channel error',
        { config: this.config, err },
      );
    };

    const onClose = (): void => {
      channelState.closed = true;
      channel.removeListener('return', onReturn);
      channel.removeListener('drain', onDrain);
      channel.removeListener('error', onError);
      channel.removeListener('close', onClose);

      const wasActive = this.activePublisherChannel === channel;
      if (wasActive) {
        this.activePublisherChannel = null;
        this.publisherBackpressured = false;
      }
      this.rejectPublishesForChannel(
        channel,
        new MessagingConnectionError('RabbitMQ publisher channel closed'),
      );

      if (
        wasActive &&
        !this.isDraining &&
        !this.isShuttingDown &&
        this.publisherWrapper === ownerWrapper
      ) {
        logSafeDiagnostic(
          this.logger,
          'warn',
          'Publisher channel closed unexpectedly; scheduling recovery',
          { config: this.config },
        );
        if (this.connectionManager?.isConnected()) {
          this.schedulePublisherRecovery();
        } else {
          this.publisherRecoveryPending = true;
        }
      }
    };

    channel.on('return', onReturn);
    channel.on('drain', onDrain);
    channel.on('error', onError);
    channel.on('close', onClose);

    this.publisherBackpressured = false;
    this.publisherRecovering = false;
    this.publisherRecoveryPending = false;
    if (this.publisherRecoveryTimer) {
      clearTimeout(this.publisherRecoveryTimer);
      this.publisherRecoveryTimer = null;
    }
    this.activePublisherChannel = channel;
  }

  private handleReturnedMessage(msg: amqplib.Message): void {
    const fields = msg.fields as unknown as {
      replyCode?: number;
      replyText?: string;
      exchange: string;
      routingKey: string;
    };
    const replyCode = normalizeAmqpReplyCode(fields.replyCode);
    const replyText = getSafeAmqpReplyText(replyCode);

    const replyMetadata = formatAmqpReplyMetadata(replyCode);

    const rawHeader: unknown =
      msg.properties.headers?.[MESSAGING_HEADERS.PUBLISH_CORRELATION_ID];
    const publishAttemptId =
      typeof rawHeader === 'string' ? rawHeader : undefined;

    if (!publishAttemptId) {
      logSafeDiagnostic(
        this.logger,
        'warn',
        `Received unroutable returned message without correlation header (${replyMetadata})`,
        { config: this.config },
      );
      return;
    }

    const pending = this.inFlightPublishes.get(publishAttemptId);
    if (!pending) {
      return;
    }

    const unroutableError = new MessagingUnroutableError({
      exchange: pending.exchange,
      routingKey: pending.routingKey,
      replyCode,
      replyText,
    });

    pending.returnedError = unroutableError;

    // Keep entry in inFlightPublishes until the corresponding basic.ack confirm
    // callback fires or the channel closes, while settling the caller immediately.
    if (pending.callerSettled) {
      logSafeDiagnostic(
        this.logger,
        'warn',
        `Received late mandatory return after caller timeout (${replyMetadata})`,
        { config: this.config },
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
    this.rejectInFlightPublishes(error, channel);
  }

  private rejectAllInFlightPublishes(error: Error): void {
    this.rejectInFlightPublishes(error);
  }

  private rejectInFlightPublishes(
    error: Error,
    targetChannel?: amqplib.ConfirmChannel,
  ): void {
    let removed = false;
    for (const [publishAttemptId, pending] of this.inFlightPublishes) {
      if (targetChannel && pending.channel !== targetChannel) {
        continue;
      }
      this.inFlightPublishes.delete(publishAttemptId);
      removed = true;
      if (pending.timer) {
        clearTimeout(pending.timer);
        pending.timer = null;
      }
      if (!pending.callerSettled) {
        pending.callerSettled = true;
        if (!pending.returnedError) {
          this.ambiguousPublishErrors.add(error);
        }
        pending.reject(error);
      }
    }
    if (removed) {
      this.notifyInFlightPublishesIfEmpty();
    }
  }

  private attachConsumerWrapperListeners(
    registration: ConsumerRegistration,
    wrapper: ChannelWrapper,
  ): void {
    wrapper.on('error', (err: unknown) => {
      if (
        this.isDraining ||
        this.isShuttingDown ||
        registration.cancelled ||
        registration.wrapper !== wrapper
      ) {
        return;
      }

      const endpoint = this.getBrokerEndpoint();
      const summary = formatSafeErrorSummary(err);
      logSafeDiagnostic(this.logger, 'error', 'Consumer channel error', {
        config: this.config,
        err,
      });

      const pending = registration.pendingSetup;
      if (pending && pending.wrapper === wrapper) {
        registration.pendingSetup = null;
        pending.reject(
          new MessagingConsumerRegistrationError(
            `Failed to initialize consumer (${endpoint}): ${summary}`,
          ),
        );
        return;
      }

      if (!registration.readySettled && isTerminalConsumerSetupError(err)) {
        const regErr = new MessagingConsumerRegistrationError(
          `Terminal consumer setup failure (${endpoint}): ${summary}`,
        );
        void this.closeWrapperBounded(
          registration.queue,
          wrapper,
          MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
        );
        this.failRegistrationTerminally(registration, regErr, 'failed');
      }
    });
  }

  private isRegistrationActive(
    registration: ConsumerRegistration,
    wrapper: ChannelWrapper,
  ): boolean {
    return (
      !this.isDraining &&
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

  private async provisionConsumerTopology(
    channel: amqplib.Channel,
    registration: ConsumerRegistration,
    isSetupCurrent: () => boolean,
  ): Promise<boolean> {
    const provisioned = await this.provisionQueueTopology(
      channel,
      {
        queue: registration.queue,
        routingKeys: registration.routingKeys,
        durable: registration.durable,
        queueType: registration.queueType,
        deadLetter: registration.deadLetter,
        dlqQueue: registration.dlqQueue ?? undefined,
        deliveryLimit: registration.deliveryLimit,
      },
      {
        isSetupCurrent,
        rejectDlqWithActiveConsumers: true,
      },
    );

    if (!provisioned) {
      return false;
    }

    await channel.prefetch(registration.prefetch);
    return isSetupCurrent();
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
    registration.setupAttempts += 1;

    const isSetupCurrent = (): boolean =>
      this.isRegistrationActive(registration, wrapper) &&
      registration.channelGeneration === channelGeneration;

    const isOwnedChannel = (): boolean =>
      isSetupCurrent() &&
      (registration.activeChannel === channel ||
        registration.establishingChannel === channel);

    try {
      const topologyReady = await this.provisionConsumerTopology(
        channel,
        registration,
        isSetupCurrent,
      );
      if (!topologyReady) {
        await this.abortStaleChannelSetup(channel);
        return;
      }

      channel.once('close', () => {
        const wasOwned =
          registration.establishingChannel === channel ||
          registration.activeChannel === channel;
        if (registration.establishingChannel === channel) {
          registration.establishingChannel = null;
        }
        if (registration.activeChannel === channel) {
          registration.activeChannel = null;
          registration.consumerTag = null;
        }
        if (
          wasOwned &&
          !this.isDraining &&
          !this.isShuttingDown &&
          !registration.cancelled &&
          !registration.expired &&
          this.consumers.get(registration.queue) === registration
        ) {
          if (registration.state === 'active') {
            registration.state = 'recovering';
          }
          logSafeDiagnostic(
            this.logger,
            'warn',
            'Consumer channel closed unexpectedly; scheduling recovery',
            { config: this.config },
          );
          if (this.connectionManager?.isConnected()) {
            this.scheduleConsumerRecovery(registration);
          } else if (registration.wrapperRetired) {
            registration.recoveryPending = true;
          }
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
              logSafeDiagnostic(
                this.logger,
                'warn',
                'Consumer was cancelled by the broker during establishment',
                { config: this.config },
              );
            } else {
              if (registration.state === 'active') {
                registration.state = 'recovering';
              }
              logSafeDiagnostic(
                this.logger,
                'warn',
                'Consumer was cancelled by the broker; scheduling recovery',
                { config: this.config },
              );
              this.scheduleConsumerRecovery(registration);
            }
            return;
          }

          if (!isOwnedChannel()) {
            logSafeDiagnostic(
              this.logger,
              'warn',
              'Rejecting delivery with requeue=true for inactive or superseded consumer',
              { config: this.config },
            );
            try {
              channel.nack(msg, false, true);
            } catch (err: unknown) {
              logSafeDiagnostic(
                this.logger,
                'warn',
                'Failed to NACK obsolete delivery',
                { config: this.config, err },
              );
            }
            return;
          }

          const task = this.admittedHandlerContext
            .run(true, () => registration.onMessage(channel, msg))
            .catch((err: unknown) => {
              logSafeDiagnostic(
                this.logger,
                'error',
                'Terminal delivery error',
                {
                  config: this.config,
                  err,
                },
              );
            })
            .finally(() => {
              this.activeHandlerPromises.delete(task);
              registration.activeHandlers.delete(task);
            });
          this.activeHandlerPromises.add(task);
          registration.activeHandlers.add(task);
        },
        { noAck: MESSAGING_DEFAULTS.NO_ACK },
      );

      if (registration.establishingChannel === channel) {
        registration.establishingChannel = null;
      }

      if (cancelledDuringEstablishment) {
        await this.abortStaleChannelSetup(channel);
        const cancelErr = new MessagingConsumerRegistrationError(
          'Consumer was cancelled by the broker during establishment',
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

      this.markRegistrationReady(registration);

      logSafeDiagnostic(
        this.logger,
        'log',
        `Consumer registered (prefetch=${registration.prefetch}, bindingCount=${registration.routingKeys.length})`,
        { config: this.config },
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

      const terminalError = isTerminalConsumerSetupError(err);
      const attemptsExhausted =
        !registration.readySettled &&
        registration.maxRegistrationAttempts !== undefined &&
        registration.setupAttempts >= registration.maxRegistrationAttempts;
      const endpoint = this.getBrokerEndpoint();
      const summary = formatSafeErrorSummary(err);

      if (terminalError || attemptsExhausted) {
        const failureMessage = terminalError
          ? `Terminal consumer setup failure (${endpoint}): ${summary}`
          : `Consumer setup exhausted after ${registration.setupAttempts} attempt(s) (${endpoint}): ${summary}`;
        const regErr = new MessagingConsumerRegistrationError(failureMessage);

        logSafeDiagnostic(this.logger, 'error', 'Consumer setup aborted', {
          config: this.config,
          err,
        });

        if (isCurrentPending() && registration.pendingSetup) {
          const pending = registration.pendingSetup;
          registration.pendingSetup = null;
          pending.reject(regErr);
        }

        void this.closeWrapperBounded(
          registration.queue,
          wrapper,
          MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
        );
        this.failRegistrationTerminally(registration, regErr, 'failed');
        throw regErr;
      }

      if (isCurrentPending() && registration.pendingSetup) {
        const pending = registration.pendingSetup;
        registration.pendingSetup = null;
        pending.reject(
          new MessagingConsumerRegistrationError(
            `Failed to initialize consumer (${endpoint}): ${summary}`,
          ),
        );
      } else if (
        !registration.pendingSetup &&
        this.isRegistrationActive(registration, wrapper)
      ) {
        // Setup failed on a retryable attempt before initial readiness or on
        // reconnect; clear stale channel state and schedule recovery.
        registration.activeChannel = null;
        registration.consumerTag = null;
        logSafeDiagnostic(
          this.logger,
          'warn',
          'Consumer setup attempt failed',
          {
            config: this.config,
            err,
          },
        );
        if (this.connectionManager?.isConnected()) {
          this.scheduleConsumerRecovery(registration);
        } else {
          registration.recoveryPending = true;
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
      this.isDraining ||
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
      this.isDraining ||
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
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Deferring consumer recovery because previous wrapper cleanup is still outstanding',
        { config: this.config },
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
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Consumer recovery attempt failed',
        {
          config: this.config,
          err,
        },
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
    if (this.isDraining || this.isShuttingDown) {
      return;
    }

    for (const registration of this.consumers.values()) {
      if (
        !this.isDraining &&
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
          this.failRegistrationTerminally(
            registration,
            new MessagingTimeoutError(
              `Timed out after ${timeoutMs}ms waiting to register consumer`,
            ),
            'failed',
          );
        }
        fail(
          new MessagingTimeoutError(
            `Timed out after ${timeoutMs}ms waiting to register consumer`,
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
            new MessagingConsumerRegistrationError(
              `Failed to initialize consumer (${this.getBrokerEndpoint()}): ${formatSafeErrorSummary(err)}`,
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
        logSafeDiagnostic(
          this.logger,
          'warn',
          'Error while closing channel wrapper',
          { config: this.config, err },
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
        for (const [dlqName, ownerQueue] of this.retiringDlqs) {
          if (ownerQueue === queue) {
            this.retiringDlqs.delete(dlqName);
          }
        }
      }
    }
  }

  private releaseAllRetiringWrappers(): void {
    this.retiringWrappersByWrapper.clear();
    this.retiringQueueWrappers.clear();
    this.retiringDlqs.clear();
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
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Timed out while closing channel wrapper (retaining cleanup ownership until transport release)',
        { config: this.config, err },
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
    this.publisherRecoveryPending = false;
    if (this.publisherRecoveryTimer) {
      clearTimeout(this.publisherRecoveryTimer);
      this.publisherRecoveryTimer = null;
    }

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
      if (!entry.readySettled) {
        if (entry.state !== 'failed') {
          entry.state = 'cancelled';
        }
        entry.readySettled = true;
        entry.rejectReady(
          new MessagingConnectionError(
            'Messaging infrastructure is shutting down',
          ),
        );
      }
    }
  }

  private handleTerminalConnectionAuthFailure(
    manager: AmqpConnectionManager,
    err: unknown,
  ): void {
    const endpoint = this.getBrokerEndpoint();
    const summary = formatSafeErrorSummary(err);
    const authError = new MessagingConnectionError(
      `RabbitMQ authentication failed (${endpoint}): ${summary}`,
    );

    if (!this.terminalAuthError) {
      logSafeDiagnostic(
        this.logger,
        'error',
        'Terminal RabbitMQ authentication failure; aborting reconnect retries and pending registrations',
        { config: this.config, err },
      );
    }

    this.terminalAuthError = authError;
    this.publisherRecoveryPending = false;
    if (this.publisherRecoveryTimer) {
      clearTimeout(this.publisherRecoveryTimer);
      this.publisherRecoveryTimer = null;
    }

    for (const entry of Array.from(this.consumers.values())) {
      const regErr = new MessagingConsumerRegistrationError(
        `Consumer setup aborted due to broker authentication failure (${endpoint}): ${summary}`,
      );
      const pending = entry.pendingSetup;
      entry.pendingSetup = null;
      const closePromise = this.closeWrapperBounded(
        entry.queue,
        entry.wrapper,
        MESSAGING_DEFAULTS.CONSUMER_CLEANUP_TIMEOUT_MS,
      );
      this.failRegistrationTerminally(entry, regErr, 'failed');
      pending?.reject(regErr);
      void closePromise;
    }

    this.rejectAllPendingRetryWaits(authError);
    this.rejectAllInFlightPublishes(authError);

    queueMicrotask(() => {
      this.cancelManagerRetryTimer(manager);
      void manager.close().catch(() => undefined);
    });
  }

  private markRegistrationReady(registration: ConsumerRegistration): void {
    registration.state = 'active';
    if (!registration.readySettled) {
      registration.readySettled = true;
      registration.resolveReady();
    }
  }

  private failRegistrationTerminally(
    registration: ConsumerRegistration,
    error: Error,
    terminalState: 'cancelled' | 'failed',
  ): void {
    registration.cancelled = true;
    registration.expired = true;
    registration.recoveryPending = false;
    registration.recovering = false;
    if (registration.state !== 'failed') {
      registration.state = terminalState;
    }
    if (registration.recoveryTimer) {
      clearTimeout(registration.recoveryTimer);
      registration.recoveryTimer = null;
    }
    if (registration.pendingSetup) {
      registration.pendingSetup = null;
    }
    this.releaseConsumerReservation(registration);
    if (!registration.readySettled) {
      registration.readySettled = true;
      registration.rejectReady(error);
    }
  }

  private releaseConsumerReservation(registration: ConsumerRegistration): void {
    if (this.consumers.get(registration.queue) === registration) {
      this.consumers.delete(registration.queue);
    }
    if (registration.dlqQueue) {
      if (this.ownedDlqs.get(registration.dlqQueue) === registration.queue) {
        this.ownedDlqs.delete(registration.dlqQueue);
      }
      if (this.retiringQueueWrappers.has(registration.queue)) {
        this.retiringDlqs.set(registration.dlqQueue, registration.queue);
      } else if (
        this.retiringDlqs.get(registration.dlqQueue) === registration.queue
      ) {
        this.retiringDlqs.delete(registration.dlqQueue);
      }
    }
  }

  private countUnsettledInFlightPublishes(): number {
    let count = 0;
    for (const pending of this.inFlightPublishes.values()) {
      if (!pending.callerSettled) {
        count += 1;
      }
    }
    return count;
  }

  private waitForInFlightPublishes(): Promise<void> {
    const unsettledCount = this.countUnsettledInFlightPublishes();
    if (unsettledCount === 0) {
      return Promise.resolve();
    }

    this.logger.log(
      `Waiting for ${unsettledCount} in-flight publish confirm(s) to settle...`,
    );

    return new Promise<void>((resolve) => {
      this.inFlightDrainWaiters.add(resolve);
    });
  }

  private notifyInFlightPublishesIfEmpty(): void {
    if (
      this.countUnsettledInFlightPublishes() > 0 ||
      this.inFlightDrainWaiters.size === 0
    ) {
      return;
    }
    for (const resolve of this.inFlightDrainWaiters) {
      resolve();
    }
    this.inFlightDrainWaiters.clear();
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
      logSafeDiagnostic(
        this.logger,
        'warn',
        `Error during shutdown phase "${phaseName}"`,
        { config: this.config, err },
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
      logSafeDiagnostic(
        this.logger,
        'warn',
        'Failed to force-destroy underlying AMQP socket',
        { config: this.config, err },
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
              logSafeDiagnostic(
                this.logger,
                'warn',
                'Failed to cancel consumer',
                { config: this.config, err },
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

  private getBrokerEndpoint(): string {
    return formatConfiguredEndpoint(
      this.config.sanitizedUrl ?? this.config.url,
    );
  }
}
