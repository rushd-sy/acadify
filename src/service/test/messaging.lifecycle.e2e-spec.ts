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

import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import * as path from 'node:path';
import {
  Injectable,
  Logger,
  Module,
  OnApplicationShutdown,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import amqp, {
  AmqpConnectionManager,
  ChannelWrapper,
} from 'amqp-connection-manager';
import type * as amqplib from 'amqplib';
import {
  ConsumerHandle,
  MESSAGING_CONFIG_TOKEN,
  MessagingConfigurationError,
  MessagingConfig,
  MessagingConnectionError,
  MessagingEvent,
  MessagingModule,
  MessagingService,
} from '../src/messaging';
import { configureGracefulShutdown } from '../src/main';
import { loadMessagingConfig } from '../src/messaging/messaging.config';
import { RabbitMqConnectionManager } from '../src/messaging/rabbitmq-connection.manager';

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

  private deliveryHandler:
    | ((msg: amqplib.ConsumeMessage | null) => void)
    | null = null;
  private consumerTagCounter = 0;

  publish = jest.fn(
    (
      _exchange: string,
      _routingKey: string,
      _content: Buffer,
      _options: amqplib.Options.Publish,
      confirmCallback?: (err: unknown, ok?: unknown) => void,
    ): boolean => {
      confirmCallback?.(null);
      return true;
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
  private connected = false;

  createChannel(options: { name?: string; confirm?: boolean }): ChannelWrapper {
    const wrapper = new FakeChannelWrapper(this, options);
    this.wrappers.push(wrapper);
    if (this.connected) {
      queueMicrotask(() => {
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
} {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function createConsumeMessage(
  event: MessagingEvent<unknown>,
  routingKey = 'test.lifecycle.event',
): amqplib.ConsumeMessage {
  return {
    content: Buffer.from(JSON.stringify(event), 'utf8'),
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
      messageId: event.eventId,
      timestamp: undefined,
      type: undefined,
      userId: undefined,
      appId: undefined,
      clusterId: undefined,
    },
  };
}

describe('MessagingModule NestJS Lifecycle (e2e)', () => {
  const modulesToClose: TestingModule[] = [];

  afterEach(async () => {
    const errors: unknown[] = [];
    jest.restoreAllMocks();
    while (modulesToClose.length > 0) {
      const mod = modulesToClose.pop();
      if (mod) {
        try {
          await mod.close();
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(
        errors,
        'Messaging lifecycle test teardown encountered cleanup failure(s)',
      );
    }
  });

  it('boots cleanly without RABBITMQ_URL and rejects messaging operations explicitly (passing guard)', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [MessagingModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(loadMessagingConfig({}))
      .compile();
    modulesToClose.push(moduleRef);

    await moduleRef.init();
    const service = moduleRef.get(MessagingService);

    expect(service.isConnected()).toBe(false);
    await expect(
      service.publish('test.unset', {
        eventId: 'evt-unset-1',
        eventType: 'test.unset',
        occurredAt: new Date().toISOString(),
        payload: { ok: true },
      }),
    ).rejects.toThrow(MessagingConfigurationError);

    await moduleRef.close();
    modulesToClose.pop();
  });

  it('observes NestJS dependency destruction ordering across dependent module and MessagingModule (passing characterization)', async () => {
    const fakeAmqpManager = new FakeAmqpConnectionManager();
    jest
      .spyOn(amqp, 'connect')
      .mockReturnValue(fakeAmqpManager as unknown as AmqpConnectionManager);

    const events: string[] = [];
    const origDestroy: () => Promise<void> = (
      RabbitMqConnectionManager.prototype as {
        onModuleDestroy: () => Promise<void>;
      }
    ).onModuleDestroy;
    jest
      .spyOn(RabbitMqConnectionManager.prototype, 'onModuleDestroy')
      .mockImplementation(async function (this: RabbitMqConnectionManager) {
        events.push('RabbitMqConnectionManager.onModuleDestroy:start');
        await origDestroy.call(this);
        events.push('RabbitMqConnectionManager.onModuleDestroy:end');
      });

    @Injectable()
    class DependentFeatureService
      implements OnModuleInit, OnModuleDestroy, OnApplicationShutdown
    {
      constructor(private readonly messagingService: MessagingService) {}

      onModuleInit(): void {
        events.push(
          `DependentFeatureService.onModuleInit:connected=${String(this.messagingService.isConnected())}`,
        );
      }

      onModuleDestroy(): void {
        events.push(
          `DependentFeatureService.onModuleDestroy:connected=${String(this.messagingService.isConnected())}`,
        );
      }

      onApplicationShutdown(): void {
        events.push('DependentFeatureService.onApplicationShutdown');
      }
    }

    @Module({
      imports: [MessagingModule],
      providers: [DependentFeatureService],
    })
    class DependentFeatureModule {}

    const config: MessagingConfig = loadMessagingConfig({
      RABBITMQ_URL: 'amqp://test:test@localhost:5672/%2F',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [DependentFeatureModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();
    modulesToClose.push(moduleRef);

    await moduleRef.init();
    await fakeAmqpManager.simulateConnect();
    await moduleRef.close();
    modulesToClose.pop();

    const depDestroyIdx = events.findIndex((e) =>
      e.startsWith('DependentFeatureService.onModuleDestroy'),
    );
    const mgrDestroyStartIdx = events.indexOf(
      'RabbitMqConnectionManager.onModuleDestroy:start',
    );
    const appShutdownIdx = events.indexOf(
      'DependentFeatureService.onApplicationShutdown',
    );

    expect(depDestroyIdx).toBeGreaterThanOrEqual(0);
    expect(mgrDestroyStartIdx).toBeGreaterThan(depDestroyIdx);
    expect(appShutdownIdx).toBeGreaterThan(mgrDestroyStartIdx);
  });

  it('[Expected baseline failure -> Phase 03] lets an admitted handler publish during Nest app.close() drain', async () => {
    const fakeAmqpManager = new FakeAmqpConnectionManager();
    jest
      .spyOn(amqp, 'connect')
      .mockReturnValue(fakeAmqpManager as unknown as AmqpConnectionManager);

    const handlerEntered = createDeferred<void>();
    const cancellationBarrier = createDeferred<void>();
    const allowDownstreamPublish = createDeferred<void>();
    const handlerFinished = createDeferred<void>();
    let downstreamError: unknown = null;
    let downstreamSucceeded = false;

    const config: MessagingConfig = {
      ...loadMessagingConfig({
        RABBITMQ_URL: 'amqp://test:test@localhost:5672/%2F',
      }),
      shutdownGracePeriodMs: 1000,
    };

    const moduleRef = await Test.createTestingModule({
      imports: [MessagingModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();
    modulesToClose.push(moduleRef);

    await moduleRef.init();
    await fakeAmqpManager.simulateConnect();

    const messagingService = moduleRef.get(MessagingService);
    await messagingService.consume(
      { queue: 'test.lifecycle.drain.q', routingKeys: ['test.lifecycle.in'] },
      async () => {
        handlerEntered.resolve();
        await allowDownstreamPublish.promise;
        try {
          await messagingService.publish('test.lifecycle.out', {
            eventId: 'evt-lifecycle-downstream',
            eventType: 'test.lifecycle.out',
            occurredAt: new Date().toISOString(),
            payload: { ok: true },
          });
          downstreamSucceeded = true;
        } catch (err: unknown) {
          downstreamError = err;
        } finally {
          handlerFinished.resolve();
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
        createConsumeMessage({
          eventId: 'evt-lifecycle-in',
          eventType: 'test.lifecycle.in',
          occurredAt: new Date().toISOString(),
          payload: { step: 1 },
        }),
      );
      await handlerEntered.promise;

      const closePromise = moduleRef.close();
      await Promise.race([
        cancellationBarrier.promise,
        closePromise.then(() => {
          throw new Error(
            'Shutdown completed before consumer cancellation barrier',
          );
        }),
      ]);

      allowDownstreamPublish.resolve();
      await handlerFinished.promise;
      await closePromise;
      modulesToClose.pop();

      expect(downstreamError).toBeNull();
      expect(downstreamSucceeded).toBe(true);
    } finally {
      cancellationBarrier.resolve();
      allowDownstreamPublish.resolve();
      handlerFinished.resolve();
    }
  });

  it('[Expected baseline failure -> Phase 03] dependent service handle.cancel() during app.close() waits for active handler ACK before closing channel', async () => {
    const fakeAmqpManager = new FakeAmqpConnectionManager();
    jest
      .spyOn(amqp, 'connect')
      .mockReturnValue(fakeAmqpManager as unknown as AmqpConnectionManager);

    const handlerEntered = createDeferred<void>();
    const releaseHandler = createDeferred<void>();
    const dependentDestroyFinished = createDeferred<void>();
    const lifecycleOrder: string[] = [];
    let handlerReleased = false;
    let dependentDestroySettledEarly = false;

    @Injectable()
    class LifecycleConsumerService implements OnModuleDestroy {
      public handle: ConsumerHandle | null = null;
      private readonly messagingService: MessagingService;

      constructor(messagingService: MessagingService) {
        this.messagingService = messagingService;
      }

      async start(): Promise<void> {
        this.handle = await this.messagingService.consume(
          {
            queue: 'test.lifecycle.cancel.q',
            routingKeys: ['test.lifecycle.cancel'],
          },
          async () => {
            handlerEntered.resolve();
            await releaseHandler.promise;
            lifecycleOrder.push('handler:resolved');
          },
        );
      }

      async onModuleDestroy(): Promise<void> {
        await this.handle?.cancel();
        lifecycleOrder.push('dependent:onModuleDestroy:resolved');
        if (!handlerReleased) {
          dependentDestroySettledEarly = true;
        }
        dependentDestroyFinished.resolve();
      }
    }

    @Module({
      imports: [MessagingModule],
      providers: [LifecycleConsumerService],
      exports: [LifecycleConsumerService],
    })
    class LifecycleConsumerModule {}

    const config = loadMessagingConfig({
      RABBITMQ_URL: 'amqp://test:test@localhost:5672/%2F',
    });

    const moduleRef = await Test.createTestingModule({
      imports: [LifecycleConsumerModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();
    modulesToClose.push(moduleRef);

    await moduleRef.init();
    await fakeAmqpManager.simulateConnect();

    const consumerService = moduleRef.get(LifecycleConsumerService);
    await consumerService.start();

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
        createConsumeMessage({
          eventId: 'evt-lifecycle-cancel',
          eventType: 'test.lifecycle.cancel',
          occurredAt: new Date().toISOString(),
          payload: { ok: true },
        }),
      );
      await handlerEntered.promise;

      const closePromise = moduleRef.close();
      await Promise.race([
        dependentDestroyFinished.promise,
        new Promise<void>((resolve) => setImmediate(resolve)),
      ]);
      const channelClosedBeforeAck = consumerChannel.closed;

      handlerReleased = true;
      releaseHandler.resolve();
      await closePromise;
      modulesToClose.pop();

      expect(dependentDestroySettledEarly).toBe(false);
      expect(channelClosedBeforeAck).toBe(false);
      expect(ackThrewOnClosedChannel).toBe(false);
      expect(lifecycleOrder).toEqual([
        'handler:resolved',
        'channel:ack',
        'channel:close',
        'dependent:onModuleDestroy:resolved',
      ]);
    } finally {
      handlerReleased = true;
      releaseHandler.resolve();
      dependentDestroyFinished.resolve();
    }
  });

  it('starts messaging drain through configureGracefulShutdown before Nest destroys dependent modules on app.close() and SIGTERM idempotently', async () => {
    const fakeAmqpManager = new FakeAmqpConnectionManager();
    jest
      .spyOn(amqp, 'connect')
      .mockReturnValue(fakeAmqpManager as unknown as AmqpConnectionManager);

    const events: string[] = [];
    const handlerEntered = createDeferred<void>();
    const releaseHandler = createDeferred<void>();

    @Injectable()
    class DependentFeatureService implements OnModuleInit, OnModuleDestroy {
      constructor(private readonly messagingService: MessagingService) {}

      async onModuleInit(): Promise<void> {
        await this.messagingService.consume(
          {
            queue: 'test.prod.shutdown.queue',
            routingKeys: ['test.prod.shutdown'],
            registrationMode: 'background',
          },
          async () => {
            events.push('handler:started');
            handlerEntered.resolve();
            await releaseHandler.promise;
            // Admitted handler must still be allowed to publish during drain.
            await this.messagingService.publish('test.prod.downstream', {
              eventId: 'evt-prod-downstream',
              eventType: 'test.prod.downstream',
              occurredAt: new Date().toISOString(),
              payload: { ok: true },
            });
            events.push('handler:published');
          },
        );
      }

      onModuleDestroy(): void {
        events.push('dependent:onModuleDestroy');
      }
    }

    @Module({
      imports: [MessagingModule],
      providers: [DependentFeatureService],
    })
    class FeatureModule {}

    const config = loadMessagingConfig({
      RABBITMQ_URL: 'amqp://test:test@localhost:5672/%2F',
    });

    // Case 1: programmatic app.close() via configureGracefulShutdown(app)
    const moduleRef1 = await Test.createTestingModule({
      imports: [FeatureModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();

    const app1 = moduleRef1.createNestApplication();
    configureGracefulShutdown(app1);
    // Calling twice must be idempotent.
    configureGracefulShutdown(app1);

    await app1.init();
    await fakeAmqpManager.simulateConnect();

    const consumerCh1 = fakeAmqpManager.wrappers[1].rawChannel!;
    consumerCh1.deliver(
      createConsumeMessage({
        eventId: 'evt-prod-shutdown-1',
        eventType: 'test.prod.shutdown',
        occurredAt: new Date().toISOString(),
        payload: { ok: true },
      }),
    );
    await handlerEntered.promise;

    const close1Promise = app1.close();
    const close1DuplicatePromise = app1.close();
    await Promise.resolve();

    // External callers are rejected as soon as drain begins.
    const svc1 = app1.get(MessagingService);
    await expect(
      svc1.publish('test.external.during.drain', {
        eventId: 'evt-external-blocked',
        eventType: 'test.external.blocked',
        occurredAt: new Date().toISOString(),
        payload: {},
      }),
    ).rejects.toThrow(MessagingConnectionError);

    // Dependent service must NOT have been destroyed yet while handler is active.
    expect(events).not.toContain('dependent:onModuleDestroy');

    releaseHandler.resolve();
    await Promise.all([close1Promise, close1DuplicatePromise]);

    expect(events.indexOf('handler:published')).toBeLessThan(
      events.indexOf('dependent:onModuleDestroy'),
    );

    // Case 2: SIGTERM triggers the same ordered drain before dependent destroy.
    const fakeAmqpManager2 = new FakeAmqpConnectionManager();
    jest
      .spyOn(amqp, 'connect')
      .mockReturnValue(fakeAmqpManager2 as unknown as AmqpConnectionManager);

    const events2: string[] = [];
    const handlerEntered2 = createDeferred<void>();
    const releaseHandler2 = createDeferred<void>();

    @Injectable()
    class DependentSignalService implements OnModuleInit, OnModuleDestroy {
      constructor(private readonly messagingService: MessagingService) {}

      async onModuleInit(): Promise<void> {
        await this.messagingService.consume(
          {
            queue: 'test.sigterm.shutdown.queue',
            routingKeys: ['test.sigterm.shutdown'],
            registrationMode: 'background',
          },
          async () => {
            events2.push('signal-handler:started');
            handlerEntered2.resolve();
            await releaseHandler2.promise;
            await this.messagingService.publish('test.sigterm.downstream', {
              eventId: 'evt-sigterm-downstream',
              eventType: 'test.sigterm.downstream',
              occurredAt: new Date().toISOString(),
              payload: { ok: true },
            });
            events2.push('signal-handler:published');
          },
        );
      }

      onModuleDestroy(): void {
        events2.push('signal-dependent:onModuleDestroy');
      }
    }

    @Module({
      imports: [MessagingModule],
      providers: [DependentSignalService],
    })
    class SignalModule {}

    const moduleRef2 = await Test.createTestingModule({
      imports: [SignalModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();

    const app2 = moduleRef2.createNestApplication();
    const signalDestroyCompleted = createDeferred<void>();
    const origClose2: (sig?: string) => Promise<void> = app2.close.bind(
      app2,
    ) as (sig?: string) => Promise<void>;
    app2.close = (sig?: string): Promise<void> =>
      origClose2(sig).finally(() => {
        signalDestroyCompleted.resolve();
      });

    configureGracefulShutdown(app2, { signals: ['SIGTERM'] });
    await app2.init();
    await fakeAmqpManager2.simulateConnect();

    const consumerCh2 = fakeAmqpManager2.wrappers[1].rawChannel!;
    consumerCh2.deliver(
      createConsumeMessage({
        eventId: 'evt-sigterm-1',
        eventType: 'test.sigterm.shutdown',
        occurredAt: new Date().toISOString(),
        payload: { ok: true },
      }),
    );
    await handlerEntered2.promise;

    process.emit('SIGTERM', 'SIGTERM');
    await Promise.resolve();
    expect(events2).not.toContain('signal-dependent:onModuleDestroy');

    releaseHandler2.resolve();
    await signalDestroyCompleted.promise;

    expect(events2.indexOf('signal-handler:published')).toBeLessThan(
      events2.indexOf('signal-dependent:onModuleDestroy'),
    );
  });

  it('keeps SIGTERM handlers installed through active drain and Nest teardown on repeated signals in a child process', async () => {
    const serviceRoot = path.resolve(__dirname, '..');
    const childScript = `
      const { Injectable, Module } = require('@nestjs/common');
      const { Test } = require('@nestjs/testing');
      const {
        enableMessagingGracefulShutdown,
        MESSAGING_CONFIG_TOKEN,
        MessagingModule,
        MessagingService,
      } = require('./src/messaging');
      const { loadMessagingConfig } = require('./src/messaging/messaging.config');

      (async () => {
        const order = [];
        class DependentService {
          onModuleDestroy() {
            order.push('dependent:destroy');
          }
        }
        Injectable()(DependentService);
        class ChildModule {}
        Module({
          imports: [MessagingModule],
          providers: [DependentService],
        })(ChildModule);

        const moduleRef = await Test.createTestingModule({
          imports: [ChildModule],
        })
          .overrideProvider(MESSAGING_CONFIG_TOKEN)
          .useValue(loadMessagingConfig({}))
          .compile();

        const app = moduleRef.createNestApplication();
        const messagingService = app.get(MessagingService);
        let drainCount = 0;
        messagingService.beginShutdownDrain = async () => {
          drainCount += 1;
          console.log('DRAIN_STARTED:' + drainCount);
          await new Promise((resolve) => setTimeout(resolve, 250));
          order.push('messaging:drained');
          console.log('DRAIN_DONE');
        };

        const origClose = app.close.bind(app);
        app.close = async (sig) => {
          await new Promise((resolve) => setTimeout(resolve, 100));
          return origClose(sig);
        };

        enableMessagingGracefulShutdown(app, { signals: ['SIGTERM'] });
        await app.init();
        console.log('READY');

        // Stay alive until graceful shutdown completes.
        const keepAlive = setInterval(() => {}, 1000);
        const origDestroy = DependentService.prototype.onModuleDestroy;
        DependentService.prototype.onModuleDestroy = function () {
          origDestroy.call(this);
          clearInterval(keepAlive);
          console.log('ORDER:' + order.join(','));
        };
      })().catch((err) => {
        console.error(err);
        process.exitCode = 1;
      });
    `;

    const child = spawn(
      process.execPath,
      ['-r', 'ts-node/register', '-e', childScript],
      {
        cwd: serviceRoot,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    let stdout = '';
    let stderr = '';
    let sentFirst = false;
    let sentSecond = false;

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (!sentFirst && stdout.includes('READY')) {
        sentFirst = true;
        child.kill('SIGTERM');
      }
      if (!sentSecond && stdout.includes('DRAIN_STARTED:1')) {
        sentSecond = true;
        setTimeout(() => {
          try {
            child.kill('SIGTERM');
          } catch {
            // Child already exited.
          }
        }, 30);
      }
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    const result = await new Promise<{
      code: number | null;
      signal: NodeJS.Signals | null;
    }>((resolve) => {
      child.once('exit', (code, signal) => resolve({ code, signal }));
    });

    expect(stderr).toBe('');
    expect(result.signal).toBeNull();
    expect(result.code).toBe(0);
    expect(stdout).toContain('DRAIN_STARTED:1');
    expect(stdout).not.toContain('DRAIN_STARTED:2');
    expect(stdout).toContain('DRAIN_DONE');
    expect(stdout).toContain('ORDER:messaging:drained,dependent:destroy');
  }, 15000);

  it('logs sanitized diagnostics without leaking credentials on shutdown drain or signal catch paths', async () => {
    const errorSpy = jest.spyOn(Logger.prototype, 'error');
    const safeConfig = loadMessagingConfig({
      RABBITMQ_URL: 'amqp://appuser:apppass@broker.internal:5672/%2Fprod',
    });

    // Path 1: beginShutdownDrain() rejects with a synthetic credential-bearing Error.
    const appDrainErr = {
      get: (token: unknown) => {
        if (token === MessagingService) {
          return {
            beginShutdownDrain: () =>
              Promise.reject(
                new Error(
                  'Drain crash on amqp://shutuser:shutpass@broker.internal:5672/secret-vhost?token=abc',
                ),
              ),
          };
        }
        if (token === MESSAGING_CONFIG_TOKEN) {
          return safeConfig;
        }
        return undefined;
      },
      close: () => Promise.resolve(),
    };

    configureGracefulShutdown(
      appDrainErr as unknown as Parameters<typeof configureGracefulShutdown>[0],
      { signals: ['SIGTERM'] },
    );
    await (appDrainErr as { close: () => Promise<void> }).close();

    // Path 2: signal-triggered close rejects with a synthetic credential-bearing non-Error string.
    const appSignalErr = {
      get: (token: unknown) => {
        if (token === MessagingService) {
          return {
            beginShutdownDrain: () => Promise.resolve(),
          };
        }
        if (token === MESSAGING_CONFIG_TOKEN) {
          return safeConfig;
        }
        return undefined;
      },
      close: () =>
        Promise.resolve().then(() => {
          // Intentionally reject with a raw non-Error credential string to test shutdown log redaction.
          // eslint-disable-next-line @typescript-eslint/only-throw-error
          throw 'raw failure string amqps://rawuser:rawpass@broker.internal:5671/rawvhost';
        }),
    };

    configureGracefulShutdown(
      appSignalErr as unknown as Parameters<
        typeof configureGracefulShutdown
      >[0],
      { signals: ['SIGINT'] },
    );
    process.emit('SIGINT', 'SIGINT');
    await new Promise((resolve) => setTimeout(resolve, 25));

    const logged = errorSpy.mock.calls
      .map((call) => call.map((arg) => String(arg)).join(' '))
      .join('\n');

    expect(logged).toContain('category=unexpected_error');
    expect(logged).toContain('category=non_error_thrown');
    expect(logged).not.toContain('shutuser');
    expect(logged).not.toContain('shutpass');
    expect(logged).not.toContain('secret-vhost');
    expect(logged).not.toContain('token=abc');
    expect(logged).not.toContain('rawuser');
    expect(logged).not.toContain('rawpass');
    expect(logged).not.toContain('rawvhost');
  });
});
