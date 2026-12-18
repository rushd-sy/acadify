// Jest CJS runtime cannot load ESM-only promise-breaker@7.0.0 without transformIgnorePatterns changes;
// provide a faithful CJS shim for ChannelWrapper.addCallback inside this test file.
jest.mock('promise-breaker', () => ({
  __esModule: true,
  addCallback(
    done: ((err: unknown, result?: unknown) => void) | undefined,
    promiseOrFn: Promise<unknown> | (() => unknown),
  ) {
    const p =
      typeof promiseOrFn === 'function'
        ? Promise.resolve(promiseOrFn())
        : promiseOrFn;
    if (done) {
      p.then(
        (answer) => done(null, answer),
        (err) => done(err, undefined),
      );
      return undefined;
    }
    return p;
  },
}));

import { EventEmitter } from 'node:events';
import { inspect } from 'node:util';
import { Logger } from '@nestjs/common';
import amqp, {
  AmqpConnectionManager,
  ChannelWrapper,
} from 'amqp-connection-manager';
import type * as amqplib from 'amqplib';
import {
  MessagingConfigurationError,
  MessagingPublishError,
  MessagingPublishOutcomeUnknownError,
  MessagingUnroutableError,
  MessagingValidationError,
} from './errors/messaging.errors';
import type {
  MessagingConfig,
  MessagingEvent,
} from './interfaces/messaging.interfaces';
import { loadMessagingConfig } from './messaging.config';
import { MessagingService } from './messaging.service';
import { RabbitMqConnectionManager } from './rabbitmq-connection.manager';

interface RecordedPublish {
  exchange: string;
  routingKey: string;
  content: Buffer;
  options: amqplib.Options.Publish;
  confirmCallback?: (err: unknown, ok?: unknown) => void;
}

class FakeRawChannel extends EventEmitter {
  public readonly assertExchange = jest
    .fn<Promise<{ exchange: string }>, [string, string, unknown?]>()
    .mockImplementation((exchange) => Promise.resolve({ exchange }));
  public readonly assertQueue = jest
    .fn<Promise<{ queue: string }>, [string, unknown?]>()
    .mockImplementation((queue) => Promise.resolve({ queue }));
  public readonly bindQueue = jest
    .fn<Promise<Record<string, never>>, [string, string, string]>()
    .mockResolvedValue({});
  public readonly prefetch = jest
    .fn<Promise<Record<string, never>>, [number]>()
    .mockResolvedValue({});
  public readonly cancel = jest
    .fn<Promise<Record<string, never>>, [string]>()
    .mockResolvedValue({});
  public readonly ack = jest.fn<void, [amqplib.Message]>(() => {
    if (this.closed) {
      throw new Error('IllegalOperationError: Channel closed');
    }
  });
  public readonly nack = jest.fn<void, [amqplib.Message, boolean?, boolean?]>(
    () => {
      if (this.closed) {
        throw new Error('IllegalOperationError: Channel closed');
      }
    },
  );
  public readonly close = jest
    .fn<Promise<void>, []>()
    .mockImplementation(() => {
      if (!this.closed) {
        this.closed = true;
        this.emit('close');
      }
      return Promise.resolve();
    });
  public closed = false;
  public readonly published: RecordedPublish[] = [];
  public publishImpl: (
    entry: RecordedPublish,
    channel: FakeRawChannel,
  ) => boolean = (entry) => {
    entry.confirmCallback?.(null);
    return true;
  };

  private deliveryHandler:
    | ((msg: amqplib.ConsumeMessage | null) => void)
    | null = null;
  private consumerTagCounter = 0;

  publish = jest.fn(
    (
      exchange: string,
      routingKey: string,
      content: Buffer,
      options: amqplib.Options.Publish,
      confirmCallback?: (err: unknown, ok?: unknown) => void,
    ): boolean => {
      const entry: RecordedPublish = {
        exchange,
        routingKey,
        content,
        options,
        confirmCallback,
      };
      this.published.push(entry);
      return this.publishImpl(entry, this);
    },
  );

  consume = jest.fn(
    (
      _queue: string,
      onMessage: (msg: amqplib.ConsumeMessage | null) => void,
    ): Promise<{ consumerTag: string }> => {
      this.deliveryHandler = onMessage;
      this.consumerTagCounter += 1;
      return Promise.resolve({
        consumerTag: `ctag-${this.consumerTagCounter}`,
      });
    },
  );

  deliver(message: amqplib.ConsumeMessage | null): void {
    this.deliveryHandler?.(message);
  }
}

class FakeChannelWrapper extends EventEmitter {
  public readonly setups: Array<(channel: FakeRawChannel) => Promise<void>> =
    [];
  public rawChannel: FakeRawChannel | null = null;

  constructor(
    private readonly manager: FakeAmqpConnectionManager,
    public readonly options: { name?: string; confirm?: boolean },
  ) {
    super();
  }

  addSetup(setup: (channel: FakeRawChannel) => Promise<void>): Promise<void> {
    this.setups.push(setup);
    if (this.manager.isConnected() && this.rawChannel) {
      return setup(this.rawChannel);
    }
    return Promise.resolve();
  }

  async openAndSetup(): Promise<FakeRawChannel> {
    const channel = new FakeRawChannel();
    this.rawChannel = channel;
    for (const setup of this.setups) {
      await setup(channel);
    }
    this.emit('connect');
    return channel;
  }

  async close(): Promise<void> {
    if (this.rawChannel && !this.rawChannel.closed) {
      await this.rawChannel.close();
    }
    this.rawChannel = null;
    this.emit('close');
  }
}

class FakeAmqpConnectionManager extends EventEmitter {
  public readonly wrappers: FakeChannelWrapper[] = [];
  public connection: { close: jest.Mock<Promise<void>, []> } | undefined =
    undefined;
  private connected = false;

  createChannel(options: { name?: string; confirm?: boolean }): ChannelWrapper {
    const wrapper = new FakeChannelWrapper(this, options);
    this.wrappers.push(wrapper);
    if (this.connected) {
      void Promise.resolve().then(() => {
        if (this.connected) {
          void wrapper.openAndSetup().catch(() => undefined);
        }
      });
    }
    return wrapper as unknown as ChannelWrapper;
  }

  isConnected(): boolean {
    return this.connected;
  }

  async simulateConnect(): Promise<void> {
    this.connected = true;
    this.connection = {
      close: jest.fn<Promise<void>, []>().mockResolvedValue(undefined),
    };
    for (const wrapper of this.wrappers) {
      await wrapper.openAndSetup();
    }
    this.emit('connect', { connection: this.connection });
  }

  async close(): Promise<void> {
    this.connected = false;
    this.connection = undefined;
    for (const wrapper of this.wrappers) {
      await wrapper.close();
    }
  }
}

function createDeferred<T = void>(): {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
} {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createTestEvent(
  eventId = 'evt-test-001',
  payload: Record<string, unknown> = { entityId: 'student-1' },
): MessagingEvent<Record<string, unknown>> {
  return {
    eventId,
    eventType: 'test.event.created',
    occurredAt: '2026-12-18T10:00:00.000Z',
    payload,
  };
}

function createConsumeMessage(
  content: string | Buffer,
  overrides: Partial<{
    routingKey: string;
    exchange: string;
    redelivered: boolean;
    consumerTag: string;
    messageId: string;
    correlationId: string;
  }> = {},
): amqplib.ConsumeMessage {
  return {
    content:
      typeof content === 'string' ? Buffer.from(content, 'utf8') : content,
    fields: {
      deliveryTag: 1,
      redelivered: overrides.redelivered ?? false,
      exchange: overrides.exchange ?? 'acadify.events',
      routingKey: overrides.routingKey ?? 'test.event.created',
      consumerTag: overrides.consumerTag ?? 'ctag-1',
    },
    properties: {
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      headers: {},
      deliveryMode: 2,
      priority: undefined,
      correlationId: overrides.correlationId,
      replyTo: undefined,
      expiration: undefined,
      messageId: overrides.messageId,
      timestamp: undefined,
      type: undefined,
      userId: undefined,
      appId: undefined,
      clusterId: undefined,
    },
  };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>((resolve) => setImmediate(resolve));
}

describe('MessagingService', () => {
  const managersToDestroy: RabbitMqConnectionManager[] = [];

  afterEach(async () => {
    const errors: unknown[] = [];
    jest.useRealTimers();
    jest.restoreAllMocks();
    while (managersToDestroy.length > 0) {
      const manager = managersToDestroy.pop();
      if (manager) {
        try {
          await manager.onModuleDestroy();
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(
        errors,
        'MessagingService test teardown encountered cleanup failure(s)',
      );
    }
  });

  function setupWithFakeBroker(overrides: Partial<MessagingConfig> = {}): {
    service: MessagingService;
    manager: RabbitMqConnectionManager;
    fakeAmqpManager: FakeAmqpConnectionManager;
  } {
    const fakeAmqpManager = new FakeAmqpConnectionManager();
    jest
      .spyOn(amqp, 'connect')
      .mockReturnValue(fakeAmqpManager as unknown as AmqpConnectionManager);

    const config: MessagingConfig = {
      ...loadMessagingConfig({
        RABBITMQ_URL: 'amqp://test:test@localhost:5672/%2F',
        RABBITMQ_PUBLISH_TIMEOUT_MS: '100',
        RABBITMQ_PUBLISH_ATTEMPTS: '3',
        RABBITMQ_PUBLISH_RETRY_DELAY_MS: '0',
      }),
      ...overrides,
    };

    const manager = new RabbitMqConnectionManager(config);
    managersToDestroy.push(manager);
    manager.onModuleInit();

    const service = new MessagingService(config, manager);
    return { service, manager, fakeAmqpManager };
  }

  describe('Group 1 — Passing contract guards', () => {
    it('fails explicitly with MessagingConfigurationError when RABBITMQ_URL is unset', async () => {
      const config = loadMessagingConfig({});
      const manager = new RabbitMqConnectionManager(config);
      managersToDestroy.push(manager);
      manager.onModuleInit();
      const service = new MessagingService(config, manager);

      expect(service.isConnected()).toBe(false);
      await expect(
        service.publish('test.unconfigured', createTestEvent()),
      ).rejects.toThrow(MessagingConfigurationError);
      await expect(
        service.consume(
          { queue: 'test.unconfigured.q', routingKeys: ['test.*'] },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingConfigurationError);
    });

    it('preserves exact eventId and serialized envelope across finite publish retries', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 3,
        publishRetryDelayMs: 0,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      let attempt = 0;
      publisherChannel.publishImpl = (entry) => {
        attempt += 1;
        if (attempt < 3) {
          entry.confirmCallback?.(
            new Error(`transient broker error ${attempt}`),
          );
        } else {
          entry.confirmCallback?.(null);
        }
        return true;
      };

      const event = createTestEvent('evt-stable-id-123');
      await service.publish('test.retry.ok', event);

      expect(attempt).toBe(3);
      expect(publisherChannel.published).toHaveLength(3);
      const ids = publisherChannel.published.map(
        (item) => item.options.messageId,
      );
      const bodies = publisherChannel.published.map((item) =>
        item.content.toString('utf8'),
      );
      expect(ids).toEqual([
        'evt-stable-id-123',
        'evt-stable-id-123',
        'evt-stable-id-123',
      ]);
      expect(new Set(bodies).size).toBe(1);
    });

    it('stops after finite maxAttempts and does not retry validation or unroutable errors', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 3,
        publishRetryDelayMs: 0,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      publisherChannel.publishImpl = (entry) => {
        entry.confirmCallback?.(new Error('persistent nack'));
        return true;
      };

      await expect(
        service.publish('test.retry.exhaust', createTestEvent('evt-exhaust-1')),
      ).rejects.toThrow(MessagingPublishError);
      expect(publisherChannel.published).toHaveLength(3);

      await expect(
        service.publish('   ', createTestEvent('evt-bad-key')),
      ).rejects.toThrow(MessagingValidationError);
      expect(publisherChannel.published).toHaveLength(3);
    });

    it('treats mandatory basic.return followed by broker basic.ack as MessagingUnroutableError without retrying', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 3,
        publishRetryDelayMs: 0,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      publisherChannel.publishImpl = (entry, channel) => {
        const currentChannel = channel;
        queueMicrotask(() => {
          currentChannel.emit('return', {
            content: entry.content,
            fields: {
              exchange: entry.exchange,
              routingKey: entry.routingKey,
              replyCode: 312,
              replyText: 'NO_ROUTE',
            },
            properties: {
              headers: entry.options.headers as Record<string, unknown>,
            },
          });
          queueMicrotask(() => {
            entry.confirmCallback?.(null);
          });
        });
        return true;
      };

      await expect(
        service.publish('test.unroutable', createTestEvent('evt-return-1')),
      ).rejects.toThrow(MessagingUnroutableError);

      await flushMicrotasks();
      expect(publisherChannel.published).toHaveLength(1);
    });

    it('ACKs a message only after the async handler resolves and on its issuing channel', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker();
      await fakeAmqpManager.simulateConnect();

      const handlerGate = createDeferred<void>();
      const handle = await service.consume(
        { queue: 'test.ack.q', routingKeys: ['test.ack'] },
        async () => {
          await handlerGate.promise;
        },
      );

      try {
        const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;
        const delivered = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-ack-after-resolve')),
          { routingKey: 'test.ack', messageId: 'evt-ack-after-resolve' },
        );

        consumerChannel.deliver(delivered);
        await flushMicrotasks();

        expect(consumerChannel.ack).not.toHaveBeenCalled();
        expect(consumerChannel.nack).not.toHaveBeenCalled();

        handlerGate.resolve();
        await flushMicrotasks();

        expect(consumerChannel.ack).toHaveBeenCalledTimes(1);
        expect(consumerChannel.ack).toHaveBeenCalledWith(delivered);
        expect(consumerChannel.nack).not.toHaveBeenCalled();
      } finally {
        handlerGate.resolve();
        await handle.cancel();
      }
    });

    it('NACKs with requeue=false by default on handler error and requeues only first delivery when requeueOnError=true', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker();
      await fakeAmqpManager.simulateConnect();

      const defaultHandle = await service.consume(
        { queue: 'test.nack.default.q', routingKeys: ['test.nack'] },
        () => Promise.reject(new Error('boom')),
      );
      try {
        const defaultChannel = fakeAmqpManager.wrappers[1].rawChannel!;
        const msg1 = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-nack-1')),
        );
        defaultChannel.deliver(msg1);
        await flushMicrotasks();
        expect(defaultChannel.nack).toHaveBeenCalledWith(msg1, false, false);
      } finally {
        await defaultHandle.cancel();
      }

      const requeueHandle = await service.consume(
        {
          queue: 'test.nack.requeue.q',
          routingKeys: ['test.nack'],
          requeueOnError: true,
        },
        () => Promise.reject(new Error('boom')),
      );
      try {
        const requeueChannel = fakeAmqpManager.wrappers[2].rawChannel!;
        const firstDelivery = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-nack-2')),
          { redelivered: false },
        );
        const secondDelivery = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-nack-3')),
          { redelivered: true },
        );
        requeueChannel.deliver(firstDelivery);
        requeueChannel.deliver(secondDelivery);
        await flushMicrotasks();

        expect(requeueChannel.nack).toHaveBeenNthCalledWith(
          1,
          firstDelivery,
          false,
          true,
        );
        expect(requeueChannel.nack).toHaveBeenNthCalledWith(
          2,
          secondDelivery,
          false,
          false,
        );
      } finally {
        await requeueHandle.cancel();
      }
    });
  });

  describe('Group 4 — Credentials and publish ambiguity', () => {
    it('[Expected baseline failure -> Phase 02] redacts credentials when non-Error string is thrown into MessagingService logger path', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);

      const { service, fakeAmqpManager } = setupWithFakeBroker();
      await fakeAmqpManager.simulateConnect();

      const handle = await service.consume(
        { queue: 'test.string.leak.q', routingKeys: ['test.leak'] },
        () => undefined,
      );

      try {
        const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;
        consumerChannel.ack.mockImplementation(() => {
          // Synthetic non-Error string containing credentials thrown by transport.
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw 'ack failed for amqp://svcuser:synthetic-ack-secret@broker.internal:5672/%2F';
        });

        consumerChannel.deliver(
          createConsumeMessage(
            JSON.stringify(createTestEvent('evt-ack-throw')),
          ),
        );
        await flushMicrotasks();

        const loggedText = warnSpy.mock.calls
          .map((call) => call.map((arg) => String(arg)).join(' '))
          .join('\n');

        expect(loggedText).toContain('Failed to ACK message');
        expect(loggedText).not.toContain('synthetic-ack-secret');
        expect(loggedText).not.toContain('svcuser');
      } finally {
        await handle.cancel();
      }
    });

    it('characterizes simulated duplicate broker writes when attempt 1 confirm is withheld and retry succeeds (passing guard)', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 2,
        publishTimeoutMs: 25,
        publishRetryDelayMs: 0,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      const brokerWrittenIds: string[] = [];
      let callCount = 0;

      publisherChannel.publishImpl = (entry) => {
        callCount += 1;
        const decoded = JSON.parse(
          entry.content.toString('utf8'),
        ) as MessagingEvent;
        // Simulated broker write on both attempts; confirm withheld on attempt 1.
        brokerWrittenIds.push(decoded.eventId);
        if (callCount === 2) {
          entry.confirmCallback?.(null);
        }
        return true;
      };

      await service.publish(
        'test.ambiguous.retry',
        createTestEvent('evt-dup-on-withheld-confirm'),
      );

      expect(callCount).toBe(2);
      expect(brokerWrittenIds).toEqual([
        'evt-dup-on-withheld-confirm',
        'evt-dup-on-withheld-confirm',
      ]);
    });

    it('[Expected baseline failure -> Phase 06] preserves unknown-outcome classification and stable eventId when an earlier ambiguous handoff is followed by a definite pre-handoff failure', async () => {
      jest.useFakeTimers();
      const { service, manager, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 2,
        publishTimeoutMs: 25,
        publishRetryDelayMs: 1,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      const brokerWrittenIds: string[] = [];

      publisherChannel.publishImpl = (entry) => {
        const decoded = JSON.parse(
          entry.content.toString('utf8'),
        ) as MessagingEvent;
        brokerWrittenIds.push(decoded.eventId);
        // Withhold confirm on attempt 1 so it times out after handoff.
        return true;
      };

      const origWaitForRetryDelay = (
        RabbitMqConnectionManager.prototype as {
          waitForRetryDelay: (delayMs: number) => Promise<void>;
        }
      ).waitForRetryDelay;
      jest
        .spyOn(manager, 'waitForRetryDelay')
        .mockImplementationOnce(async (delayMs) => {
          // Close publisher channel deterministically between attempt 1 timeout
          // and attempt 2 so attempt 2 fails pre-handoff.
          await publisherChannel.close();
          await Reflect.apply<
            RabbitMqConnectionManager,
            [number],
            Promise<void>
          >(origWaitForRetryDelay, manager, [delayMs]);
        });

      const publishPromise = service
        .publish(
          'test.ambiguous.final',
          createTestEvent('evt-ambiguous-final-1'),
        )
        .then(
          () => ({ ok: true as const }),
          (err: unknown) => ({ ok: false as const, err }),
        );

      await jest.advanceTimersByTimeAsync(25);
      await jest.advanceTimersByTimeAsync(1);
      const outcome = await publishPromise;

      expect(brokerWrittenIds).toEqual(['evt-ambiguous-final-1']);
      expect(outcome.ok).toBe(false);
      const caughtError = outcome.ok ? undefined : outcome.err;
      expect(caughtError).toBeInstanceOf(Error);

      const errorRecord = caughtError as Error & { eventId?: unknown };
      // Phase 06 target must classify the final error as
      // MessagingPublishOutcomeUnknownError with structured eventId even when
      // a later retry fails pre-handoff.
      expect(errorRecord.name).toBe('MessagingPublishOutcomeUnknownError');
      expect(errorRecord.eventId).toBe('evt-ambiguous-final-1');
    });

    it('omits caller-supplied identifiers from routine logs and validation/publish errors', async () => {
      const logSpy = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);
      const debugSpy = jest
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 1,
      });
      await fakeAmqpManager.simulateConnect();

      let validationErr: unknown;
      try {
        await service.publish(
          'secret-caller-routing-key',
          {
            eventId: 'secret-caller-event-id',
            eventType: 'secret-caller-event-type',
            occurredAt: '2026-12-18T10:00:00.000Z',
            payload: { ok: true },
          },
          {
            headers: {
              'secret-caller-header-key': undefined as unknown as string,
            },
          },
        );
      } catch (err: unknown) {
        validationErr = err;
      }

      expect(validationErr).toBeInstanceOf(MessagingValidationError);
      const valError = validationErr as MessagingValidationError;
      expect(valError.message).not.toContain('secret-caller-header-key');
      expect(JSON.stringify(valError)).not.toContain(
        'secret-caller-header-key',
      );

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      publisherChannel.publishImpl = (entry) => {
        entry.confirmCallback?.(new Error('raw broker confirm failure'));
        return true;
      };

      let publishErr: unknown;
      try {
        await service.publish('secret-caller-routing-key', {
          eventId: 'secret-caller-event-id',
          eventType: 'secret-caller-event-type',
          occurredAt: '2026-12-18T10:00:00.000Z',
          payload: { ok: true },
        });
      } catch (err: unknown) {
        publishErr = err;
      }

      expect(publishErr).toBeInstanceOf(MessagingPublishError);
      const pubError = publishErr as MessagingPublishError;
      expect(pubError.message).not.toContain('secret-caller-routing-key');
      expect(pubError.message).not.toContain('secret-caller-event-id');
      expect(pubError.message).not.toContain('raw broker confirm failure');
      expect(JSON.stringify(pubError)).not.toContain(
        'secret-caller-routing-key',
      );
      expect(JSON.stringify(pubError)).not.toContain('secret-caller-event-id');

      const allLogs = [
        ...logSpy.mock.calls,
        ...debugSpy.mock.calls,
        ...warnSpy.mock.calls,
        ...errorSpy.mock.calls,
      ]
        .map((call) => call.map((arg) => String(arg)).join(' '))
        .join('\n');

      expect(allLogs).not.toContain('secret-caller-routing-key');
      expect(allLogs).not.toContain('secret-caller-event-id');
      expect(allLogs).not.toContain('secret-caller-event-type');
      expect(allLogs).not.toContain('secret-caller-header-key');
      expect(allLogs).not.toContain('raw broker confirm failure');
    });

    it('rejects invalid queueType, deadLetter, and registrationMode options in consume()', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker();
      await fakeAmqpManager.simulateConnect();

      await expect(
        service.consume(
          {
            queue: 'test.invalid.quorum',
            routingKeys: ['test.invalid'],
            durable: false,
            queueType: 'quorum',
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);

      await expect(
        service.consume(
          {
            queue: 'q'.repeat(253),
            routingKeys: ['test.invalid'],
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);

      await expect(
        service.consume(
          {
            queue: 'test.invalid.mode',
            routingKeys: ['test.invalid'],
            registrationMode: 'invalid' as unknown as 'bounded',
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);
    });

    it('classifies post-handoff channel closure before confirm as MessagingPublishOutcomeUnknownError', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 1,
        publishTimeoutMs: 500,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      publisherChannel.publishImpl = (_entry, channel) => {
        queueMicrotask(() => {
          void channel.close();
        });
        return true;
      };

      let caught: unknown;
      try {
        await service.publish(
          'test.channel.drop',
          createTestEvent('evt-channel-drop-unknown'),
        );
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(MessagingPublishError);
      const errRecord = caught as Error & { eventId?: unknown };
      expect(errRecord.name).toBe('MessagingPublishOutcomeUnknownError');
      expect(errRecord.eventId).toBe('evt-channel-drop-unknown');
      expect(JSON.stringify(errRecord)).not.toContain(
        'evt-channel-drop-unknown',
      );
    });

    it('preserves MessagingPublishOutcomeUnknownError when installed amqplib confirm-close listener runs before manager close listener', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 1,
        publishTimeoutMs: 500,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      const pendingConfirmCallbacks = new Set<
        (err: unknown, ok?: unknown) => void
      >();

      // Mirror amqplib ConfirmChannel constructor installing its own close listener BEFORE user/manager listeners.
      publisherChannel.prependListener('close', () => {
        for (const cb of pendingConfirmCallbacks) {
          cb(new Error('channel closed'));
        }
        pendingConfirmCallbacks.clear();
      });

      publisherChannel.publishImpl = (entry) => {
        if (entry.confirmCallback) {
          pendingConfirmCallbacks.add(entry.confirmCallback);
        }
        queueMicrotask(() => {
          publisherChannel.closed = true;
          publisherChannel.emit('close');
        });
        return true;
      };

      await expect(
        service.publish(
          'test.confirm.close.order',
          createTestEvent('evt-confirm-close-order'),
        ),
      ).rejects.toThrow(MessagingPublishOutcomeUnknownError);

      // Contrast: explicit broker basic.nack on an open channel must NOT become ambiguous.
      const { service: nackService, fakeAmqpManager: nackManager } =
        setupWithFakeBroker({
          publishAttempts: 1,
          publishTimeoutMs: 500,
        });
      await nackManager.simulateConnect();
      const nackChannel = nackManager.wrappers[0].rawChannel!;
      nackChannel.publishImpl = (entry) => {
        queueMicrotask(() => {
          entry.confirmCallback?.(new Error('message nacked'));
        });
        return true;
      };

      let nackErr: unknown;
      try {
        await nackService.publish(
          'test.explicit.nack',
          createTestEvent('evt-explicit-nack'),
        );
      } catch (err: unknown) {
        nackErr = err;
      }
      expect(nackErr).toBeInstanceOf(MessagingPublishError);
      expect(nackErr).not.toBeInstanceOf(MessagingPublishOutcomeUnknownError);
      expect((nackErr as Error).message).toContain(
        'error=MessagingConnectionError',
      );
    });

    it('preserves MessagingPublishOutcomeUnknownError across later mandatory return or shutdown interruption', async () => {
      // Case 1: attempt 1 channel close (ambiguous) -> attempt 2 mandatory return (MessagingUnroutableError).
      const { service, fakeAmqpManager } = setupWithFakeBroker({
        publishAttempts: 2,
        publishTimeoutMs: 500,
        publishRetryDelayMs: 1,
      });
      await fakeAmqpManager.simulateConnect();

      let publishCallCount = 0;
      const attachAttemptBehavior = () => {
        const ch = fakeAmqpManager.wrappers[0].rawChannel!;
        ch.publishImpl = (entry, channel) => {
          publishCallCount += 1;
          if (publishCallCount === 1) {
            queueMicrotask(() => {
              void channel.close();
            });
            return true;
          }
          queueMicrotask(() => {
            const headers: Record<string, unknown> =
              (entry.options.headers as Record<string, unknown> | undefined) ??
              {};
            channel.emit('return', {
              content: entry.content,
              fields: {
                replyCode: 312,
                replyText: 'NO_ROUTE',
                exchange: entry.exchange,
                routingKey: entry.routingKey,
              },
              properties: { headers },
            });
            entry.confirmCallback?.(null, {});
          });
          return true;
        };
      };
      attachAttemptBehavior();
      fakeAmqpManager.wrappers[0].on('connect', attachAttemptBehavior);

      await expect(
        service.publish(
          'test.ambiguous.then.return',
          createTestEvent('evt-ambiguous-return'),
        ),
      ).rejects.toThrow(MessagingPublishOutcomeUnknownError);

      // Case 2: attempt 1 channel close (ambiguous) -> shutdown interrupts retry delay.
      const { service: shutdownService, fakeAmqpManager: shutdownManager } =
        setupWithFakeBroker({
          publishAttempts: 3,
          publishTimeoutMs: 500,
          publishRetryDelayMs: 500,
        });
      await shutdownManager.simulateConnect();
      const shutdownCh = shutdownManager.wrappers[0].rawChannel!;
      shutdownCh.publishImpl = (_entry, channel) => {
        queueMicrotask(() => {
          void channel.close();
        });
        return true;
      };

      const publishPromise = shutdownService.publish(
        'test.ambiguous.then.shutdown',
        createTestEvent('evt-ambiguous-shutdown'),
      );
      await new Promise((resolve) => setTimeout(resolve, 15));
      await shutdownService.beginShutdownDrain();

      await expect(publishPromise).rejects.toThrow(
        MessagingPublishOutcomeUnknownError,
      );
    });

    it('keeps structured identifiers accessible in-process while hiding them from util.inspect, Object.keys, and JSON', () => {
      const secretEventId = 'secret-event-amqp://user:pass@host/vhost';
      const unknownErr = new MessagingPublishOutcomeUnknownError(
        'Outcome unknown after channel drop',
        2,
        secretEventId,
      );

      expect(unknownErr.eventId).toBe(secretEventId);
      expect(Object.keys(unknownErr)).not.toContain('eventId');
      expect({
        ...(unknownErr as unknown as Record<string, unknown>),
      }).not.toHaveProperty('eventId');
      expect(JSON.stringify(unknownErr)).not.toContain(secretEventId);
      expect(inspect(unknownErr)).not.toContain(secretEventId);
      expect(inspect(unknownErr)).not.toContain('pass');

      const secretExchange = 'amqps://ex:expass@broker/vhost';
      const secretRoutingKey = 'amqps://rk:rkpass@broker/vhost';
      const unroutableErr = new MessagingUnroutableError({
        exchange: secretExchange,
        routingKey: secretRoutingKey,
        replyCode: 312,
        replyText: 'NO_ROUTE',
      });

      expect(unroutableErr.exchange).toBe(secretExchange);
      expect(unroutableErr.routingKey).toBe(secretRoutingKey);
      expect(Object.keys(unroutableErr)).not.toContain('exchange');
      expect(Object.keys(unroutableErr)).not.toContain('routingKey');
      expect(JSON.stringify(unroutableErr)).not.toContain('expass');
      expect(JSON.stringify(unroutableErr)).not.toContain('rkpass');
      expect(inspect(unroutableErr)).not.toContain('expass');
      expect(inspect(unroutableErr)).not.toContain('rkpass');
    });

    it('uses x-delivery-count against deliveryLimit when requeueOnError is enabled', async () => {
      const { service, fakeAmqpManager } = setupWithFakeBroker();
      await fakeAmqpManager.simulateConnect();

      await service.consume(
        {
          queue: 'test.delivery.limit',
          routingKeys: ['test.delivery.limit'],
          requeueOnError: true,
          deliveryLimit: 2,
        },
        () => Promise.reject(new Error('transient handler error')),
      );

      const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;

      // Attempt 1 (no x-delivery-count, redelivered=false) -> requeue=true
      consumerChannel.deliver({
        content: Buffer.from(JSON.stringify(createTestEvent('evt-dl-1'))),
        fields: { redelivered: false },
        properties: { headers: {} },
      } as unknown as amqplib.ConsumeMessage);
      // Attempt 2 (x-delivery-count=1 < 2, redelivered=true) -> requeue=true
      consumerChannel.deliver({
        content: Buffer.from(JSON.stringify(createTestEvent('evt-dl-1'))),
        fields: { redelivered: true },
        properties: { headers: { 'x-delivery-count': 1 } },
      } as unknown as amqplib.ConsumeMessage);
      // Attempt 3 (x-delivery-count=2 >= 2) -> requeue=false (dead-lettered)
      consumerChannel.deliver({
        content: Buffer.from(JSON.stringify(createTestEvent('evt-dl-1'))),
        fields: { redelivered: true },
        properties: { headers: { 'x-delivery-count': 2 } },
      } as unknown as amqplib.ConsumeMessage);

      await new Promise((resolve) => setTimeout(resolve, 25));

      expect(consumerChannel.nack).toHaveBeenNthCalledWith(
        1,
        expect.anything(),
        false,
        true,
      );
      expect(consumerChannel.nack).toHaveBeenNthCalledWith(
        2,
        expect.anything(),
        false,
        true,
      );
      expect(consumerChannel.nack).toHaveBeenNthCalledWith(
        3,
        expect.anything(),
        false,
        false,
      );
    });
  });
});
