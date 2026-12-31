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
import { Logger } from '@nestjs/common';
import amqp, {
  AmqpConnectionManager,
  ChannelWrapper,
} from 'amqp-connection-manager';
import type * as amqplib from 'amqplib';
import {
  MessagingConsumerRegistrationError,
  MessagingPublishError,
  MessagingTimeoutError,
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

  simulateUnexpectedRawClose(): void {
    if (!this.closed) {
      this.closed = true;
      this.emit('close');
    }
  }

  deliver(message: amqplib.ConsumeMessage | null): void {
    this.deliveryHandler?.(message);
  }
}

class FakeChannelWrapper extends EventEmitter {
  public readonly setups: Array<(channel: FakeRawChannel) => Promise<void>> =
    [];
  public rawChannel: FakeRawChannel | null = null;
  public closed = false;

  constructor(
    private readonly manager: FakeAmqpConnectionManager,
    public readonly options: { name?: string; confirm?: boolean },
  ) {
    super();
  }

  addSetup(setup: (channel: FakeRawChannel) => Promise<void>): Promise<void> {
    this.setups.push(setup);
    if (this.manager.isConnected() && this.rawChannel && !this.closed) {
      return setup(this.rawChannel);
    }
    return Promise.resolve();
  }

  async openAndSetup(): Promise<FakeRawChannel> {
    const channel = new FakeRawChannel();
    this.rawChannel = channel;
    // Mirror ChannelWrapper._onChannelClose: clearing _channel without recreating it.
    channel.on('close', () => {
      if (this.rawChannel === channel) {
        this.rawChannel = null;
      }
    });
    for (const setup of this.setups) {
      await setup(channel);
    }
    this.emit('connect');
    return channel;
  }

  async close(): Promise<void> {
    this.closed = true;
    const channel = this.rawChannel;
    this.rawChannel = null;
    if (channel && !channel.closed) {
      await channel.close();
    }
    this.emit('close');
  }
}

class FakeAmqpConnectionManager extends EventEmitter {
  public readonly wrappers: FakeChannelWrapper[] = [];
  public connection: { close: jest.Mock<Promise<void>, []> } | undefined =
    undefined;
  public _cancelRetriesHandler: (() => void) | undefined;
  private connected = false;

  createChannel(options: { name?: string; confirm?: boolean }): ChannelWrapper {
    const wrapper = new FakeChannelWrapper(this, options);
    this.wrappers.push(wrapper);
    if (this.connected) {
      void Promise.resolve().then(() => {
        if (this.connected && !wrapper.closed) {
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
      if (!wrapper.closed) {
        await wrapper.openAndSetup();
      }
    }
    this.emit('connect', { connection: this.connection });
  }

  async close(): Promise<void> {
    this.connected = false;
    this.connection = undefined;
    for (const wrapper of this.wrappers) {
      if (!wrapper.closed) {
        await wrapper.close();
      }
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
  eventId = 'evt-mgr-001',
): MessagingEvent<{ ok: true }> {
  return {
    eventId,
    eventType: 'test.manager.event',
    occurredAt: '2026-12-18T10:00:00.000Z',
    payload: { ok: true },
  };
}

function createConsumeMessage(
  content: string,
  routingKey = 'test.manager.event',
): amqplib.ConsumeMessage {
  return {
    content: Buffer.from(content, 'utf8'),
    fields: {
      deliveryTag: 1,
      redelivered: false,
      exchange: 'acadify.events',
      routingKey,
      consumerTag: 'ctag-1',
    },
    properties: {
      contentType: 'application/json',
      contentEncoding: 'utf-8',
      headers: {},
      deliveryMode: 2,
      priority: undefined,
      correlationId: undefined,
      replyTo: undefined,
      expiration: undefined,
      messageId: undefined,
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
  await Promise.resolve();
}

describe('RabbitMqConnectionManager', () => {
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
        'RabbitMqConnectionManager test teardown encountered cleanup failure(s)',
      );
    }
  });

  function setupManager(overrides: Partial<MessagingConfig> = {}): {
    manager: RabbitMqConnectionManager;
    service: MessagingService;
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
        RABBITMQ_PUBLISH_ATTEMPTS: '1',
        RABBITMQ_PUBLISH_RETRY_DELAY_MS: '0',
        RABBITMQ_RECONNECT_INTERVAL_MS: '100',
      }),
      ...overrides,
    };

    const manager = new RabbitMqConnectionManager(config);
    managersToDestroy.push(manager);
    manager.onModuleInit();

    const service = new MessagingService(config, manager);
    return { manager, service, fakeAmqpManager };
  }

  describe('Group 1 — Passing contract guards', () => {
    it('rejects with MessagingUnroutableError when basic.return is followed by broker ACK and releases capacity on ACK', async () => {
      const { manager, fakeAmqpManager } = setupManager({
        maxInFlightPublishes: 1,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      let savedConfirm: ((err: unknown) => void) | undefined;
      publisherChannel.publishImpl = (entry, channel) => {
        savedConfirm = entry.confirmCallback;
        queueMicrotask(() => {
          channel.emit('return', {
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
        });
        return true;
      };

      await expect(
        manager.publishOnce({
          routingKey: 'test.unroutable',
          content: Buffer.from('{}'),
          eventId: 'evt-return-ack-1',
          mandatory: true,
          persistent: true,
          timeoutMs: 200,
        }),
      ).rejects.toThrow(MessagingUnroutableError);

      // Capacity remains held until the broker confirm arrives for the returned frame.
      await expect(
        manager.publishOnce({
          routingKey: 'test.next',
          content: Buffer.from('{}'),
          eventId: 'evt-capacity-check',
          mandatory: true,
          persistent: true,
          timeoutMs: 200,
        }),
      ).rejects.toThrow(MessagingPublishError);

      // Now broker basic.ack arrives for the returned publish.
      savedConfirm?.(null);
      await flushMicrotasks();

      publisherChannel.publishImpl = (entry) => {
        entry.confirmCallback?.(null);
        return true;
      };
      await expect(
        manager.publishOnce({
          routingKey: 'test.next',
          content: Buffer.from('{}'),
          eventId: 'evt-capacity-freed',
          mandatory: true,
          persistent: true,
          timeoutMs: 200,
        }),
      ).resolves.toBeUndefined();
    });

    it('retains transport capacity after caller timeout until broker confirmation arrives', async () => {
      const { manager, fakeAmqpManager } = setupManager({
        maxInFlightPublishes: 2,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      const pendingConfirms: Array<(err: unknown) => void> = [];
      publisherChannel.publishImpl = (entry) => {
        if (entry.confirmCallback) {
          pendingConfirms.push(entry.confirmCallback);
        }
        return true;
      };

      await expect(
        manager.publishOnce({
          routingKey: 'test.timeout.1',
          content: Buffer.from('{}'),
          eventId: 'evt-timeout-1',
          mandatory: true,
          persistent: true,
          timeoutMs: 20,
        }),
      ).rejects.toThrow(MessagingTimeoutError);

      await expect(
        manager.publishOnce({
          routingKey: 'test.timeout.2',
          content: Buffer.from('{}'),
          eventId: 'evt-timeout-2',
          mandatory: true,
          persistent: true,
          timeoutMs: 20,
        }),
      ).rejects.toThrow(MessagingTimeoutError);

      // Both timed-out operations still occupy the 2-slot in-flight budget.
      await expect(
        manager.publishOnce({
          routingKey: 'test.blocked',
          content: Buffer.from('{}'),
          eventId: 'evt-timeout-3',
          mandatory: true,
          persistent: true,
          timeoutMs: 20,
        }),
      ).rejects.toThrow(
        'Maximum outstanding publish operations limit (2) reached',
      );

      // Settling both late broker confirms restores capacity.
      pendingConfirms.forEach((cb) => cb(null));
      await flushMicrotasks();

      publisherChannel.publishImpl = (entry) => {
        entry.confirmCallback?.(null);
        return true;
      };
      await expect(
        manager.publishOnce({
          routingKey: 'test.recovered',
          content: Buffer.from('{}'),
          eventId: 'evt-capacity-ok',
          mandatory: true,
          persistent: true,
          timeoutMs: 50,
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('Group 2 — Shutdown regressions', () => {
    it('[Expected baseline failure -> Phase 03] allows an already-admitted handler to publish downstream events during shutdown drain', async () => {
      const { manager, service, fakeAmqpManager } = setupManager({
        shutdownGracePeriodMs: 1000,
      });
      await fakeAmqpManager.simulateConnect();

      const handlerEntered = createDeferred<void>();
      const cancellationBarrier = createDeferred<void>();
      const allowPublish = createDeferred<void>();
      const releaseHandler = createDeferred<void>();
      let downstreamPublishError: unknown = null;
      let downstreamPublished = false;

      await service.consume(
        { queue: 'test.shutdown.pub.q', routingKeys: ['test.in'] },
        async () => {
          handlerEntered.resolve();
          await allowPublish.promise;
          try {
            await service.publish(
              'test.out',
              createTestEvent('evt-downstream-during-shutdown'),
            );
            downstreamPublished = true;
          } catch (err: unknown) {
            downstreamPublishError = err;
          } finally {
            releaseHandler.resolve();
          }
        },
      );

      try {
        const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;
        consumerChannel.cancel.mockImplementationOnce(() => {
          cancellationBarrier.resolve();
          return Promise.resolve({});
        });

        consumerChannel.deliver(
          createConsumeMessage(JSON.stringify(createTestEvent('evt-inbound'))),
        );
        await handlerEntered.promise;

        const destroyPromise = manager.onModuleDestroy();
        await Promise.race([
          cancellationBarrier.promise,
          destroyPromise.then(() => {
            throw new Error(
              'Shutdown completed before consumer cancellation barrier',
            );
          }),
        ]);

        allowPublish.resolve();
        await releaseHandler.promise;
        await destroyPromise;

        expect(downstreamPublishError).toBeNull();
        expect(downstreamPublished).toBe(true);
      } finally {
        cancellationBarrier.resolve();
        allowPublish.resolve();
        releaseHandler.resolve();
      }
    });

    it('[Expected baseline failure -> Phase 03] coordinates explicit handle.cancel() with an active handler so ACK succeeds before channel close', async () => {
      const { service, fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      const handlerEntered = createDeferred<void>();
      const releaseHandler = createDeferred<void>();
      const lifecycleOrder: string[] = [];

      const handle = await service.consume(
        { queue: 'test.cancel.race.q', routingKeys: ['test.race'] },
        async () => {
          handlerEntered.resolve();
          await releaseHandler.promise;
          lifecycleOrder.push('handler:resolved');
        },
      );

      const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;
      const baseAck = consumerChannel.ack.getMockImplementation()!;
      let ackThrewOnClosedChannel = false;
      consumerChannel.ack.mockImplementation((msg) => {
        try {
          baseAck(msg);
          lifecycleOrder.push('channel:ack');
        } catch (err: unknown) {
          ackThrewOnClosedChannel = true;
          lifecycleOrder.push('channel:ack-error');
          throw err;
        }
      });

      const baseClose = consumerChannel.close.getMockImplementation()!;
      consumerChannel.close.mockImplementation(async () => {
        lifecycleOrder.push('channel:close');
        await baseClose();
      });

      try {
        consumerChannel.deliver(
          createConsumeMessage(JSON.stringify(createTestEvent('evt-race-1'))),
        );
        await handlerEntered.promise;

        let cancelSettledBeforeHandler = false;
        const cancelPromise = handle.cancel().then(() => {
          lifecycleOrder.push('cancel:resolved');
          cancelSettledBeforeHandler = true;
        });

        // Deterministic wait until cancel() either reaches close() or yields.
        await Promise.race([
          cancelPromise,
          flushMicrotasks().then(flushMicrotasks),
        ]);
        const settledEarly = cancelSettledBeforeHandler;
        const channelClosedBeforeAck = consumerChannel.closed;

        releaseHandler.resolve();
        await cancelPromise;
        await flushMicrotasks();

        expect(settledEarly).toBe(false);
        expect(channelClosedBeforeAck).toBe(false);
        expect(ackThrewOnClosedChannel).toBe(false);
        expect(lifecycleOrder).toEqual([
          'handler:resolved',
          'channel:ack',
          'channel:close',
          'cancel:resolved',
        ]);
      } finally {
        releaseHandler.resolve();
      }
    });

    it('distinguishes recoverable unfinished work on shutdown timeout from a terminal NACK (passing characterization)', async () => {
      jest.useFakeTimers();
      const { manager, service, fakeAmqpManager } = setupManager({
        shutdownGracePeriodMs: 40,
      });
      await fakeAmqpManager.simulateConnect();

      const handlerEntered = createDeferred<void>();
      const neverSettledBeforeTimeout = createDeferred<void>();

      await service.consume(
        { queue: 'test.unfinished.q', routingKeys: ['test.unfinished'] },
        async () => {
          handlerEntered.resolve();
          await neverSettledBeforeTimeout.promise;
        },
      );

      try {
        const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;
        consumerChannel.deliver(
          createConsumeMessage(
            JSON.stringify(createTestEvent('evt-unfinished-work')),
          ),
        );
        await handlerEntered.promise;

        const destroyPromise = manager.onModuleDestroy();
        await jest.advanceTimersByTimeAsync(45);
        await destroyPromise;

        // Unfinished work is closed without nack(requeue=false), keeping it recoverable by the broker.
        expect(consumerChannel.nack).not.toHaveBeenCalled();
      } finally {
        neverSettledBeforeTimeout.resolve();
        await flushMicrotasks();
      }

      jest.useRealTimers();

      // Contrast with terminal handler error on an active consumer: sends nack(requeue=false).
      const terminalSetup = setupManager();
      await terminalSetup.fakeAmqpManager.simulateConnect();
      const termHandle = await terminalSetup.service.consume(
        { queue: 'test.terminal.nack.q', routingKeys: ['test.terminal'] },
        () => Promise.reject(new Error('terminal business failure')),
      );
      try {
        const termChannel =
          terminalSetup.fakeAmqpManager.wrappers[1].rawChannel!;
        const termMsg = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-terminal-fail')),
        );
        termChannel.deliver(termMsg);
        await flushMicrotasks();

        expect(termChannel.nack).toHaveBeenCalledWith(termMsg, false, false);
      } finally {
        await termHandle.cancel();
      }
    });
  });

  describe('Group 3 — Registration and recovery', () => {
    it('characterizes bounded consume() expiring cleanly and leaving no subscription on late broker availability (passing guard)', async () => {
      jest.useFakeTimers();
      const { service, fakeAmqpManager } = setupManager({
        publishTimeoutMs: 50,
      });

      const handler = jest.fn();
      const consumeAttempt = service
        .consume(
          {
            queue: 'test.bounded.late.q',
            routingKeys: ['test.bounded'],
            registrationTimeoutMs: 30,
          },
          handler,
        )
        .then(
          () => ({ ok: true as const }),
          (err: unknown) => ({ ok: false as const, err }),
        );

      await jest.advanceTimersByTimeAsync(30);
      const outcome = await consumeAttempt;
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.err).toBeInstanceOf(MessagingTimeoutError);
      }

      // Broker becomes available only after bounded registration expired.
      await fakeAmqpManager.simulateConnect();
      await jest.advanceTimersByTimeAsync(50);

      const nonPublisherWrappers = fakeAmqpManager.wrappers.slice(1);
      const activeConsumerChannels = nonPublisherWrappers.filter(
        (wrapper) => wrapper.rawChannel !== null && !wrapper.closed,
      );
      expect(activeConsumerChannels).toHaveLength(0);
      expect(handler).not.toHaveBeenCalled();
    });

    it('[Expected baseline failure -> Phase 04] recovers publisher channel after unexpected raw channel closure while connection remains up', async () => {
      jest.useFakeTimers();
      const { service, fakeAmqpManager } = setupManager({
        reconnectIntervalMs: 100,
      });
      await fakeAmqpManager.simulateConnect();

      expect(service.isConnected()).toBe(true);
      await expect(
        service.publish(
          'test.pub.before',
          createTestEvent('evt-pub-before-close'),
        ),
      ).resolves.toBeUndefined();

      const initialPublisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      initialPublisherChannel.simulateUnexpectedRawClose();

      // Connection itself remains up; advance bounded recovery timer.
      expect(fakeAmqpManager.isConnected()).toBe(true);
      await jest.advanceTimersByTimeAsync(200);
      await flushMicrotasks();

      expect(service.isConnected()).toBe(true);
      await expect(
        service.publish(
          'test.pub.after',
          createTestEvent('evt-pub-after-close'),
        ),
      ).resolves.toBeUndefined();

      const recoveredPublisherChannel = fakeAmqpManager.wrappers
        .filter((wrapper) => wrapper.options.confirm)
        .map((wrapper) => wrapper.rawChannel)
        .find(
          (ch) => ch !== null && ch !== initialPublisherChannel && !ch.closed,
        );
      expect(recoveredPublisherChannel).toBeDefined();
      expect(
        recoveredPublisherChannel?.published.some(
          (p) => p.options.messageId === 'evt-pub-after-close',
        ),
      ).toBe(true);
    });

    it('[Expected baseline failure -> Phase 04] recovers consumer channel after unexpected raw channel closure while connection remains up', async () => {
      jest.useFakeTimers();
      const { service, fakeAmqpManager } = setupManager({
        reconnectIntervalMs: 100,
      });
      await fakeAmqpManager.simulateConnect();

      const deliveredIds: string[] = [];
      const handle = await service.consume<{ ok: true }>(
        { queue: 'test.cons.recover.q', routingKeys: ['test.recover'] },
        (event) => {
          deliveredIds.push(event.eventId);
        },
      );

      try {
        const firstConsumerChannel = fakeAmqpManager.wrappers[1].rawChannel!;
        firstConsumerChannel.deliver(
          createConsumeMessage(
            JSON.stringify(createTestEvent('evt-before-close')),
          ),
        );
        await flushMicrotasks();
        expect(deliveredIds).toEqual(['evt-before-close']);

        // Simulate unexpected raw channel close without broker basic.cancel or connection disconnect.
        firstConsumerChannel.simulateUnexpectedRawClose();
        expect(fakeAmqpManager.isConnected()).toBe(true);

        await jest.advanceTimersByTimeAsync(250);
        await flushMicrotasks();

        const recoveredChannel = fakeAmqpManager.wrappers
          .slice(1)
          .map((wrapper) => wrapper.rawChannel)
          .find(
            (ch) => ch !== null && ch !== firstConsumerChannel && !ch.closed,
          );

        expect(recoveredChannel).toBeDefined();
        const postCloseMsg = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-after-close')),
        );
        recoveredChannel?.deliver(postCloseMsg);
        await flushMicrotasks();

        expect(deliveredIds).toEqual(['evt-before-close', 'evt-after-close']);
        expect(recoveredChannel?.ack).toHaveBeenCalledWith(postCloseMsg);
      } finally {
        await handle.cancel();
      }
    });

    it('registers consumer in background mode during broker outage and activates once broker connects', async () => {
      jest.useFakeTimers();
      const { service, fakeAmqpManager } = setupManager({
        publishTimeoutMs: 25,
      });

      const deliveredIds: string[] = [];
      const handle = await service.consume<{ ok: true }>(
        {
          queue: 'test.bg.register.q',
          routingKeys: ['test.bg.*'],
          registrationMode: 'background',
          registrationTimeoutMs: 10,
        },
        (event) => {
          deliveredIds.push(event.eventId);
        },
      );

      try {
        // Outage lasts longer than registrationTimeoutMs without rejecting caller startup.
        await jest.advanceTimersByTimeAsync(30);
        expect(fakeAmqpManager.isConnected()).toBe(false);

        await fakeAmqpManager.simulateConnect();
        await flushMicrotasks();

        const consumerChannel = fakeAmqpManager.wrappers[1].rawChannel;
        expect(consumerChannel).toBeDefined();

        const msg = createConsumeMessage(
          JSON.stringify(createTestEvent('evt-bg-1')),
          'test.bg.created',
        );
        consumerChannel?.deliver(msg);
        await flushMicrotasks();

        expect(deliveredIds).toEqual(['evt-bg-1']);
        expect(consumerChannel?.ack).toHaveBeenCalledWith(msg);
      } finally {
        await handle.cancel();
      }
    });
  });

  describe('Group 4 — Credential redaction in manager logger paths', () => {
    it('[Expected baseline failure -> Phase 02] redacts credentials when publisherWrapper emits a non-Error string', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      const { fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      const publisherWrapper = fakeAmqpManager.wrappers[0];
      publisherWrapper.emit(
        'error',
        'Wrapper failed for amqp://svcuser:synthetic-wrapper-secret@broker.internal:5672/%2F',
      );

      const loggedText = errorSpy.mock.calls
        .map((call) => call.map((arg) => String(arg)).join(' '))
        .join('\n');

      expect(loggedText).toContain('Publisher channel error');
      expect(loggedText).not.toContain('synthetic-wrapper-secret');
      expect(loggedText).not.toContain('svcuser');
    });

    it('emits allowlisted error codes while omitting arbitrary externally supplied code values', async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      const { fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      const publisherWrapper = fakeAmqpManager.wrappers[0];
      publisherWrapper.emit(
        'error',
        Object.assign(new Error('raw broker ECONNREFUSED details'), {
          code: 'ECONNREFUSED',
        }),
      );
      publisherWrapper.emit(
        'error',
        Object.assign(new Error('raw broker custom failure details'), {
          code: 'ARBITRARY_SECRET_CODE_42',
        }),
      );

      const loggedText = errorSpy.mock.calls
        .map((call) => call.map((arg) => String(arg)).join(' '))
        .join('\n');

      expect(loggedText).toContain('category=connection_refused');
      expect(loggedText).toContain('code=ECONNREFUSED');
      expect(loggedText).toContain('category=unexpected_error');
      expect(loggedText).not.toContain('ARBITRARY_SECRET_CODE_42');
      expect(loggedText).not.toContain('raw broker ECONNREFUSED details');
      expect(loggedText).not.toContain('raw broker custom failure details');
    });

    it('derives safe AMQP reply text and uses trusted publish metadata on returned messages', async () => {
      const warnSpy = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      const secretOriginalExchange =
        'amqp://exuser:ex-secret@broker.internal:5672/%2F';
      const secretOriginalRoutingKey =
        'amqp://rkuser:rk-secret@broker.internal:5672/%2F';

      const { manager, service, fakeAmqpManager } = setupManager({
        exchange: secretOriginalExchange,
        publishAttempts: 3,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      let returnedReplyCode = 312;
      let returnedReplyText =
        'NO_ROUTE in vhost "/secret-vhost" for user "secret-u"';

      publisherChannel.publishImpl = (entry, channel) => {
        const replyCodeForCall = returnedReplyCode;
        const replyTextForCall = returnedReplyText;
        queueMicrotask(() => {
          channel.emit('return', {
            content: entry.content,
            fields: {
              exchange: 'broker-spoofed-exchange',
              routingKey: 'broker-spoofed-routing-key',
              replyCode: replyCodeForCall,
              replyText: replyTextForCall,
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

      let caught: unknown;
      try {
        await manager.publishOnce({
          routingKey: secretOriginalRoutingKey,
          content: Buffer.from('{}'),
          eventId: 'evt-return-safe-1',
          mandatory: true,
          persistent: true,
          timeoutMs: 200,
        });
      } catch (err: unknown) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(MessagingUnroutableError);
      const unroutable = caught as MessagingUnroutableError;
      expect(unroutable.exchange).toBe(secretOriginalExchange);
      expect(unroutable.routingKey).toBe(secretOriginalRoutingKey);
      expect(unroutable.replyCode).toBe(312);
      expect(unroutable.replyText).toBe('NO_ROUTE');
      expect(unroutable.message).not.toContain('/secret-vhost');
      expect(unroutable.message).not.toContain('secret-u');
      expect(unroutable.message).not.toContain('broker-spoofed');
      expect(unroutable.message).not.toContain('exuser');
      expect(unroutable.message).not.toContain('ex-secret');
      expect(unroutable.message).not.toContain('rkuser');
      expect(unroutable.message).not.toContain('rk-secret');

      const serialized = JSON.stringify(unroutable);
      expect(serialized).not.toContain('/secret-vhost');
      expect(serialized).not.toContain('secret-u');
      expect(serialized).not.toContain('broker-spoofed');
      expect(serialized).not.toContain('exuser');
      expect(serialized).not.toContain('ex-secret');
      expect(serialized).not.toContain('rkuser');
      expect(serialized).not.toContain('rk-secret');
      expect(serialized).not.toContain('stack');
      expect(serialized).not.toContain('cause');

      // Unknown broker reply code must stay off serialized JSON/messages/logs,
      // while preserving in-process properties and non-retry behavior.
      returnedReplyCode = 599;
      returnedReplyText = 'raw internal broker secret reply';
      const publishedCountBefore = publisherChannel.published.length;

      let unknownCaught: unknown;
      try {
        await service.publish(
          secretOriginalRoutingKey,
          createTestEvent('evt-return-unknown-599'),
        );
      } catch (err: unknown) {
        unknownCaught = err;
      }

      expect(publisherChannel.published).toHaveLength(publishedCountBefore + 1);
      expect(unknownCaught).toBeInstanceOf(MessagingUnroutableError);
      const unknownCodeErr = unknownCaught as MessagingUnroutableError;
      expect(unknownCodeErr.exchange).toBe(secretOriginalExchange);
      expect(unknownCodeErr.routingKey).toBe(secretOriginalRoutingKey);
      expect(unknownCodeErr.replyCode).toBe(599);
      expect(unknownCodeErr.replyText).toBe('BROKER_RETURNED');
      expect(unknownCodeErr.message).not.toContain('599');
      expect(unknownCodeErr.message).not.toContain(
        'raw internal broker secret reply',
      );
      expect(unknownCodeErr.message).not.toContain('ex-secret');
      expect(unknownCodeErr.message).not.toContain('rk-secret');

      const serializedUnknown = JSON.stringify(unknownCodeErr);
      expect(serializedUnknown).toContain('broker_returned');
      expect(serializedUnknown).toContain('BROKER_RETURNED');
      expect(serializedUnknown).not.toContain('599');
      expect(serializedUnknown).not.toContain(
        'raw internal broker secret reply',
      );
      expect(serializedUnknown).not.toContain('ex-secret');
      expect(serializedUnknown).not.toContain('rk-secret');

      // Uncorrelated return must also omit unknown replyCode, raw replyText, and broker fields.
      publisherChannel.emit('return', {
        content: Buffer.from('{}'),
        fields: {
          exchange: 'broker-spoofed-exchange',
          routingKey: 'broker-spoofed-routing-key',
          replyCode: 599,
          replyText: 'raw uncorrelated broker secret',
        },
        properties: { headers: {} },
      });

      const loggedText = [...warnSpy.mock.calls, ...errorSpy.mock.calls]
        .map((call) => call.map((arg) => String(arg)).join(' '))
        .join('\n');
      expect(loggedText).toContain('category=broker_returned');
      expect(loggedText).toContain('replyText="BROKER_RETURNED"');
      expect(loggedText).not.toContain('599');
      expect(loggedText).not.toContain('raw uncorrelated broker secret');
      expect(loggedText).not.toContain('broker-spoofed-exchange');
      expect(loggedText).not.toContain('broker-spoofed-routing-key');
      expect(loggedText).not.toContain('ex-secret');
      expect(loggedText).not.toContain('rk-secret');
    });

    it('gates publish admission on broker blocked frames until unblocked or connection replacement', async () => {
      const { service, fakeAmqpManager } = setupManager({
        publishAttempts: 1,
      });
      await fakeAmqpManager.simulateConnect();

      const ch1 = fakeAmqpManager.wrappers[0].rawChannel!;

      fakeAmqpManager.emit('blocked', { reason: 'low memory' });
      await expect(
        service.publish('test.blocked', createTestEvent('evt-blocked-1')),
      ).rejects.toThrow(MessagingPublishError);
      expect(ch1.published).toHaveLength(0);

      fakeAmqpManager.emit('unblocked');
      await expect(
        service.publish('test.unblocked', createTestEvent('evt-unblocked-1')),
      ).resolves.toBeUndefined();
      expect(ch1.published).toHaveLength(1);

      // Simulate connection loss + replacement while brokerBlocked was active.
      fakeAmqpManager.emit('blocked', { reason: 'disk' });
      await expect(
        service.publish('test.blocked.again', createTestEvent('evt-blocked-2')),
      ).rejects.toThrow(MessagingPublishError);

      fakeAmqpManager.emit('disconnect', {
        err: new Error('broker replaced connection'),
      });
      await fakeAmqpManager.simulateConnect();

      const ch2 = fakeAmqpManager.wrappers[0].rawChannel!;
      await expect(
        service.publish(
          'test.after.replacement',
          createTestEvent('evt-replaced-1'),
        ),
      ).resolves.toBeUndefined();
      expect(ch2.published).toHaveLength(1);
    });

    it('tracks background consumer readiness, retries transient errors, aborts terminal setup failures, bounds attempts, and supports cancellation', async () => {
      const { service, fakeAmqpManager } = setupManager({
        reconnectIntervalMs: 10,
        publishTimeoutMs: 500,
      });
      await fakeAmqpManager.simulateConnect();

      const interceptConsumerChannel = (onOpen: (ch: FakeRawChannel) => void) =>
        jest
          .spyOn(fakeAmqpManager, 'createChannel')
          .mockImplementation((options) => {
            const wrapper = new FakeChannelWrapper(fakeAmqpManager, options);
            fakeAmqpManager.wrappers.push(wrapper);
            wrapper.openAndSetup = async () => {
              const ch = new FakeRawChannel();
              onOpen(ch);
              wrapper.rawChannel = ch;
              for (const setup of wrapper.setups) {
                await setup(ch);
              }
              wrapper.emit('connect');
              return ch;
            };
            if (fakeAmqpManager.isConnected()) {
              void Promise.resolve().then(() => {
                if (fakeAmqpManager.isConnected() && !wrapper.closed) {
                  void wrapper.openAndSetup().catch(() => undefined);
                }
              });
            }
            return wrapper as unknown as ChannelWrapper;
          });

      // 1. Transient error once, then active -> whenReady resolves and state transitions pending -> active.
      let transientAttempts = 0;
      const createSpy = interceptConsumerChannel((ch) => {
        transientAttempts += 1;
        if (transientAttempts === 1) {
          ch.bindQueue.mockRejectedValueOnce(new Error('ETIMEDOUT transient'));
        }
      });

      const transientHandle = await service.consume(
        {
          queue: 'test.bg.transient',
          routingKeys: ['test.bg.transient'],
          registrationMode: 'background',
          maxRegistrationAttempts: 3,
        },
        () => undefined,
      );
      expect(transientHandle.getState()).toBe('pending');
      await expect(transientHandle.whenReady()).resolves.toBeUndefined();
      expect(transientHandle.getState()).toBe('active');
      expect(transientAttempts).toBe(2);
      await transientHandle.cancel();
      createSpy.mockRestore();

      // 2. Terminal AMQP setup error (406 PRECONDITION_FAILED) stops immediately after 1 attempt.
      let terminalAttempts = 0;
      const terminalSpy = interceptConsumerChannel((ch) => {
        terminalAttempts += 1;
        const amqp406 = Object.assign(
          new Error('PRECONDITION_FAILED - inequivalent arg x-queue-type'),
          { code: 406 },
        );
        ch.assertQueue.mockRejectedValueOnce(amqp406);
      });

      const terminalHandle = await service.consume(
        {
          queue: 'test.bg.terminal',
          routingKeys: ['test.bg.terminal'],
          registrationMode: 'background',
          maxRegistrationAttempts: 5,
        },
        () => undefined,
      );
      await expect(terminalHandle.whenReady()).rejects.toThrow(
        MessagingConsumerRegistrationError,
      );
      expect(terminalHandle.getState()).toBe('failed');
      expect(terminalAttempts).toBe(1);
      terminalSpy.mockRestore();

      // 3. Bounded maxRegistrationAttempts stops transient retries once limit is reached.
      let boundedAttempts = 0;
      const boundedSpy = interceptConsumerChannel((ch) => {
        boundedAttempts += 1;
        ch.bindQueue.mockRejectedValueOnce(new Error('temporary bind hiccup'));
      });

      const boundedHandle = await service.consume(
        {
          queue: 'test.bg.bounded',
          routingKeys: ['test.bg.bounded'],
          registrationMode: 'background',
          maxRegistrationAttempts: 2,
        },
        () => undefined,
      );
      await expect(boundedHandle.whenReady()).rejects.toThrow(
        MessagingConsumerRegistrationError,
      );
      expect(boundedHandle.getState()).toBe('failed');
      expect(boundedAttempts).toBe(2);
      boundedSpy.mockRestore();

      // 4. Cancellation while still pending transitions state to cancelled and rejects whenReady.
      const gate = createDeferred<void>();
      const cancelSpy = interceptConsumerChannel((ch) => {
        ch.assertQueue.mockImplementation(async (queue) => {
          await gate.promise;
          return { queue };
        });
      });

      const cancelHandle = await service.consume(
        {
          queue: 'test.bg.cancel',
          routingKeys: ['test.bg.cancel'],
          registrationMode: 'background',
        },
        () => undefined,
      );
      expect(cancelHandle.getState()).toBe('pending');
      const readyPromise = cancelHandle.whenReady();
      await cancelHandle.cancel();
      gate.resolve();
      await expect(readyPromise).rejects.toThrow(
        MessagingConsumerRegistrationError,
      );
      expect(cancelHandle.getState()).toBe('cancelled');
      cancelSpy.mockRestore();
    });

    it('rejects reserved .dlq names regardless of deadLetter configuration across independent managers', async () => {
      const { service, fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      const sourceHandle = await service.consume(
        {
          queue: 'orders.events',
          routingKeys: ['orders.*'],
          deadLetter: true,
        },
        () => undefined,
      );

      // Blocked both with deadLetter=false and deadLetter=true on the primary instance.
      await expect(
        service.consume(
          {
            queue: 'orders.events.dlq',
            routingKeys: ['orders.dlq'],
            deadLetter: false,
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);

      await expect(
        service.consume(
          {
            queue: 'orders.events.dlq',
            routingKeys: ['orders.dlq'],
            deadLetter: true,
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);

      // Also blocked directly on a second independent RabbitMqConnectionManager instance.
      const { manager: manager2, fakeAmqpManager: fake2 } = setupManager();
      await fake2.simulateConnect();
      await expect(
        manager2.registerConsumer({
          queue: 'orders.events.dlq',
          routingKeys: ['orders.dlq'],
          prefetch: 10,
          durable: true,
          deadLetter: false,
          registrationTimeoutMs: 100,
          onMessage: () => Promise.resolve(),
        }),
      ).rejects.toThrow(MessagingConsumerRegistrationError);

      await sourceHandle.cancel();

      // Even after cancelling `orders.events`, reserved `.dlq` names remain permanently invalid source queues.
      await expect(
        service.consume(
          {
            queue: 'orders.events.dlq',
            routingKeys: ['orders.dlq'],
            deadLetter: false,
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);
    });

    it('stops retries and fails pending background registrations on terminal connection auth failure while preserving transient outage recovery', async () => {
      // 1. Definitive connection-level authentication error stops retries and fails whenReady().
      const { service, fakeAmqpManager } = setupManager({
        reconnectIntervalMs: 10,
        publishAttempts: 3,
        publishRetryDelayMs: 5,
      });

      const cancelRetries = jest.fn();
      fakeAmqpManager._cancelRetriesHandler = cancelRetries;
      const managerCloseSpy = jest.spyOn(fakeAmqpManager, 'close');

      const handle = await service.consume(
        {
          queue: 'test.auth.fail',
          routingKeys: ['test.auth'],
          registrationMode: 'background',
        },
        () => undefined,
      );
      expect(handle.getState()).toBe('pending');

      const readyPromise = handle.whenReady();
      fakeAmqpManager.emit('connectFailed', {
        err: new Error(
          'Handshake terminated by server: 403 (ACCESS-REFUSED) with message "ACCESS_REFUSED - Login was refused using authentication mechanism PLAIN."',
        ),
      });

      await expect(readyPromise).rejects.toThrow(
        MessagingConsumerRegistrationError,
      );
      expect(handle.getState()).toBe('failed');
      expect(cancelRetries).toHaveBeenCalledTimes(1);
      expect(managerCloseSpy).toHaveBeenCalled();

      // Subsequent registrations/publishes fail fast with terminal auth state rather than retrying.
      const lateBgHandle = await service.consume(
        {
          queue: 'test.auth.late',
          routingKeys: ['test.auth'],
          registrationMode: 'background',
        },
        () => undefined,
      );
      expect(lateBgHandle.getState()).toBe('failed');
      await expect(lateBgHandle.whenReady()).rejects.toThrow(
        MessagingConsumerRegistrationError,
      );
      await expect(
        service.publish('test.auth.pub', createTestEvent('evt-auth-fail')),
      ).rejects.toThrow(MessagingPublishError);

      // 2. Contrast: transient ECONNREFUSED preserves background registration and activates once connected.
      const { service: transientService, fakeAmqpManager: transientFake } =
        setupManager({
          reconnectIntervalMs: 10,
        });
      const transientCancelRetries = jest.fn();
      transientFake._cancelRetriesHandler = transientCancelRetries;

      const transientHandle = await transientService.consume(
        {
          queue: 'test.transient.outage',
          routingKeys: ['test.transient'],
          registrationMode: 'background',
        },
        () => undefined,
      );

      transientFake.emit(
        'connectFailed',
        Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5672'), {
          code: 'ECONNREFUSED',
        }),
      );
      await flushMicrotasks();
      expect(transientHandle.getState()).toBe('pending');
      expect(transientCancelRetries).not.toHaveBeenCalled();

      await transientFake.simulateConnect();
      await expect(transientHandle.whenReady()).resolves.toBeUndefined();
      expect(transientHandle.getState()).toBe('active');
      await transientHandle.cancel();
    });

    it('drains outstanding broker confirms during beginDrain and preserves unfinished consumer deliveries for redelivery', async () => {
      const { manager, service, fakeAmqpManager } = setupManager({
        shutdownGracePeriodMs: 250,
        publishTimeoutMs: 500,
      });
      await fakeAmqpManager.simulateConnect();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      let deferredConfirm: ((err: unknown, ok?: unknown) => void) | undefined;
      publisherChannel.publishImpl = (entry) => {
        deferredConfirm = entry.confirmCallback;
        return true;
      };

      const publishPromise = service.publish(
        'test.confirm.drain',
        createTestEvent('evt-confirm-drain'),
      );
      await flushMicrotasks();

      let drainSettled = false;
      const drainPromise = manager.beginDrain().then(() => {
        drainSettled = true;
      });
      await flushMicrotasks();
      expect(drainSettled).toBe(false);

      // Broker confirm arrives within deadline -> both publish and drain settle cleanly.
      deferredConfirm?.(null, {});
      await expect(publishPromise).resolves.toBeUndefined();
      await drainPromise;
      expect(drainSettled).toBe(true);

      // Unfinished handler exceeding shutdownGracePeriodMs must NOT nack(requeue=false).
      const {
        manager: timeoutMgr,
        service: timeoutSvc,
        fakeAmqpManager: timeoutFake,
      } = setupManager({
        shutdownGracePeriodMs: 50,
      });
      await timeoutFake.simulateConnect();

      const releaseStuck = createDeferred<void>();
      await timeoutSvc.consume(
        {
          queue: 'test.stuck.redeliver',
          routingKeys: ['test.stuck'],
        },
        async () => {
          await releaseStuck.promise;
        },
      );
      const consumerCh = timeoutFake.wrappers[1].rawChannel!;
      consumerCh.deliver(
        createConsumeMessage(JSON.stringify(createTestEvent('evt-stuck-1'))),
      );
      await flushMicrotasks();

      await timeoutMgr.onModuleDestroy();
      expect(consumerCh.nack).not.toHaveBeenCalled();
      expect(consumerCh.ack).not.toHaveBeenCalled();
      releaseStuck.resolve();
    });
  });

  describe('Queue binding topology (registerQueueBinding / ensureQueueBinding)', () => {
    it('declares queue, quorum DLQ, and bindings on a dedicated channel matching consumer topology arguments (including classic + deadLetter)', async () => {
      const { service, fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      const publisherWrapper = fakeAmqpManager.wrappers[0];
      const publisherChannel = publisherWrapper.rawChannel!;

      await service.ensureQueueBinding({
        queue: 'notifications.telegram',
        routingKeys: ['notifications.telegram'],
      });
      await service.ensureQueueBinding({
        queue: 'notifications.classic.dlqtest',
        routingKeys: ['notifications.classic'],
        queueType: 'classic',
        deadLetter: true,
      });
      await flushMicrotasks();

      // Shared publisher channel never declared these queues.
      expect(publisherChannel.assertQueue).not.toHaveBeenCalled();

      const telegramWrapper = fakeAmqpManager.wrappers.find(
        (w) => w.options.name === 'acadify-topology:notifications.telegram',
      );
      const classicWrapper = fakeAmqpManager.wrappers.find(
        (w) =>
          w.options.name === 'acadify-topology:notifications.classic.dlqtest',
      );

      expect(telegramWrapper?.rawChannel).toBeTruthy();
      expect(telegramWrapper!.rawChannel!.assertQueue).toHaveBeenCalledWith(
        'notifications.telegram.dlq',
        {
          durable: true,
          arguments: { 'x-queue-type': 'quorum' },
        },
      );
      expect(telegramWrapper!.rawChannel!.assertQueue).toHaveBeenCalledWith(
        'notifications.telegram',
        {
          durable: true,
          arguments: {
            'x-queue-type': 'quorum',
            'x-dead-letter-exchange': 'acadify.events.dlx',
            'x-dead-letter-routing-key': 'notifications.telegram.dlq',
            'x-dead-letter-strategy': 'at-least-once',
            'x-overflow': 'reject-publish',
            'x-delivery-limit': 3,
          },
        },
      );
      expect(telegramWrapper!.rawChannel!.bindQueue).toHaveBeenCalledWith(
        'notifications.telegram',
        'acadify.events',
        'notifications.telegram',
      );

      // Classic queue with deadLetter=true must ALSO assert quorum DLQ to match provisionConsumerTopology.
      expect(classicWrapper?.rawChannel).toBeTruthy();
      expect(classicWrapper!.rawChannel!.assertQueue).toHaveBeenCalledWith(
        'notifications.classic.dlqtest.dlq',
        {
          durable: true,
          arguments: { 'x-queue-type': 'quorum' },
        },
      );
      expect(classicWrapper!.rawChannel!.assertQueue).toHaveBeenCalledWith(
        'notifications.classic.dlqtest',
        {
          durable: true,
          arguments: {
            'x-dead-letter-exchange': 'acadify.events.dlx',
            'x-dead-letter-routing-key': 'notifications.classic.dlqtest.dlq',
          },
        },
      );
    });

    it('re-declares queue bindings automatically after a disconnect and reconnect', async () => {
      const { service, fakeAmqpManager } = setupManager();

      // Register before initial connect (mirrors background startup)
      await service.ensureQueueBinding({
        queue: 'notifications.telegram',
        routingKeys: ['notifications.telegram'],
      });

      const topologyWrapper = fakeAmqpManager.wrappers.find(
        (w) => w.options.name === 'acadify-topology:notifications.telegram',
      );
      expect(topologyWrapper).toBeDefined();

      // Initial connect triggers declaration
      await fakeAmqpManager.simulateConnect();
      const firstChannel = topologyWrapper!.rawChannel!;
      expect(firstChannel.assertQueue).toHaveBeenCalledWith(
        'notifications.telegram',
        expect.anything(),
      );
      expect(firstChannel.bindQueue).toHaveBeenCalledWith(
        'notifications.telegram',
        'acadify.events',
        'notifications.telegram',
      );

      // Simulate disconnect + reconnect -> opens a fresh channel and re-declares queue & binding
      firstChannel.simulateUnexpectedRawClose();
      fakeAmqpManager.emit('disconnect', {
        err: new Error('Connection reset'),
      });
      await fakeAmqpManager.simulateConnect();

      const secondChannel = topologyWrapper!.rawChannel!;
      expect(secondChannel).not.toBe(firstChannel);
      expect(secondChannel.assertQueue).toHaveBeenCalledWith(
        'notifications.telegram',
        expect.anything(),
      );
      expect(secondChannel.bindQueue).toHaveBeenCalledWith(
        'notifications.telegram',
        'acadify.events',
        'notifications.telegram',
      );
    });

    it('isolates queue declaration failures (e.g. 406 PRECONDITION_FAILED) so the shared publisher stays active', async () => {
      const { service, fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      await service.ensureQueueBinding({
        queue: 'notifications.telegram',
        routingKeys: ['notifications.telegram'],
      });

      const topologyWrapper = fakeAmqpManager.wrappers.find(
        (w) => w.options.name === 'acadify-topology:notifications.telegram',
      )!;
      // Simulate a 406 PRECONDITION_FAILED error on this queue's dedicated topology channel
      const failingChannel = new FakeRawChannel();
      failingChannel.assertQueue.mockRejectedValue(
        Object.assign(
          new Error('PRECONDITION_FAILED - inequivalent arg x-delivery-limit'),
          { code: 406 },
        ),
      );
      await expect(topologyWrapper.setups[0](failingChannel)).rejects.toThrow(
        'PRECONDITION_FAILED',
      );

      // Shared publisher channel remains connected and unaffected -> publishing other events succeeds!
      expect(service.isConnected()).toBe(true);
      await expect(
        service.publish('student.created', createTestEvent('evt-still-works')),
      ).resolves.toBeUndefined();

      const publisherChannel = fakeAmqpManager.wrappers[0].rawChannel!;
      expect(publisherChannel.published).toHaveLength(1);
      expect(publisherChannel.published[0].routingKey).toBe('student.created');
    });

    it('closes dedicated queue binding wrappers on shutdown', async () => {
      const { manager, service, fakeAmqpManager } = setupManager();
      await fakeAmqpManager.simulateConnect();

      await service.ensureQueueBinding({
        queue: 'notifications.telegram',
        routingKeys: ['notifications.telegram'],
      });
      await flushMicrotasks();

      const topologyWrapper = fakeAmqpManager.wrappers.find(
        (w) => w.options.name === 'acadify-topology:notifications.telegram',
      )!;
      expect(topologyWrapper.closed).toBe(false);

      await manager.onModuleDestroy();
      expect(topologyWrapper.closed).toBe(true);
    });
  });
});
