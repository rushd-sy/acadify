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

import { randomUUID } from 'node:crypto';
import * as amqplib from 'amqplib';
import type { AmqpConnectionManager } from 'amqp-connection-manager';
import { Test, TestingModule } from '@nestjs/testing';
import {
  ConsumerHandle,
  MESSAGING_CONFIG_TOKEN,
  MessagingConfig,
  MessagingConsumerRegistrationError,
  MessagingEvent,
  MessagingModule,
  MessagingService,
  MessagingUnroutableError,
  MessagingValidationError,
} from '../src/messaging';
import { loadMessagingConfig } from '../src/messaging/messaging.config';
import { RabbitMqConnectionManager } from '../src/messaging/rabbitmq-connection.manager';

interface SettlementRecord {
  action: 'ack' | 'nack' | 'reject';
  deliveryTag: number;
  requeue?: boolean;
}

interface SettlementObserver {
  records: SettlementRecord[];
  waitForCount: (count: number, timeoutMs?: number) => Promise<void>;
  waitForAllChannelsClosed: (timeoutMs?: number) => Promise<void>;
}

async function waitMs(ms: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function waitForBrokerReady(
  brokerUrl: string,
  maxWaitMs = 30000,
): Promise<void> {
  const deadline = Date.now() + maxWaitMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    let conn: amqplib.ChannelModel | null = null;
    try {
      conn = await amqplib.connect(brokerUrl, { timeout: 1500 });
      const ch = await conn.createConfirmChannel();
      await ch.close();
      await conn.close();
      return;
    } catch (err: unknown) {
      lastError = err;
      if (conn) {
        await conn.close().catch(() => undefined);
      }
      await waitMs(300);
    }
  }

  throw new Error(
    `Disposable RabbitMQ broker did not become AMQP-ready within ${maxWaitMs}ms: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}

async function waitForCondition(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 5000,
  intervalMs = 25,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) {
      return;
    }
    await waitMs(intervalMs);
  }
  throw new Error(`Condition not met within ${timeoutMs}ms`);
}

async function assertBrokerResourceAbsent(
  brokerUrl: string,
  kind: 'exchange' | 'queue',
  name: string,
): Promise<void> {
  const conn = await amqplib.connect(brokerUrl, { timeout: 2000 });
  try {
    const ch = await conn.createChannel();
    ch.on('error', () => undefined);
    let exists = false;
    try {
      if (kind === 'exchange') {
        await ch.checkExchange(name);
      } else {
        await ch.checkQueue(name);
      }
      exists = true;
    } catch (err: unknown) {
      const amqpCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined;
      if (amqpCode !== 404) {
        throw err;
      }
      exists = false;
    }
    if (exists) {
      await ch.close();
      throw new Error(
        `Isolation check failed: ${kind} "${name}" already exists on broker`,
      );
    }
  } finally {
    await conn.close();
  }
}

function attachSettlementObserver(app: TestingModule): SettlementObserver {
  const manager = app.get(RabbitMqConnectionManager);
  const internalAmqpManager = (
    manager as unknown as {
      connectionManager: AmqpConnectionManager | null;
    }
  ).connectionManager;
  const rawConnection = internalAmqpManager?.connection;
  if (!rawConnection) {
    throw new Error('Expected active raw AMQP connection after boot');
  }

  const records: SettlementRecord[] = [];
  const channels: Array<{ closed: boolean; closeError: unknown }> = [];
  const waiters: Array<() => void> = [];
  const closeWaiters: Array<() => void> = [];
  const notifyWaiters = (): void => {
    for (const notify of waiters.splice(0)) {
      notify();
    }
  };
  const notifyCloseWaiters = (): void => {
    for (const notify of closeWaiters.splice(0)) {
      notify();
    }
  };

  const origCreateChannel = Reflect.get(rawConnection, 'createChannel');

  rawConnection.createChannel = async () => {
    const channel = await Reflect.apply<
      amqplib.ChannelModel,
      [],
      Promise<amqplib.Channel>
    >(origCreateChannel, rawConnection, []);
    const channelState = { closed: false, closeError: null as unknown };
    channels.push(channelState);

    channel.once('error', (err: unknown) => {
      if (channelState.closeError === null) {
        channelState.closeError = err;
      }
    });
    channel.once('close', () => {
      channelState.closed = true;
      notifyCloseWaiters();
    });

    const origClose = Reflect.get(channel, 'close');
    channel.close = async () => {
      try {
        await Reflect.apply<amqplib.Channel, [], Promise<void>>(
          origClose,
          channel,
          [],
        );
      } catch (err: unknown) {
        if (channelState.closeError === null) {
          channelState.closeError = err;
        }
        throw err;
      }
    };

    const origAck = Reflect.get(channel, 'ack');
    const origNack = Reflect.get(channel, 'nack');
    const origReject = Reflect.get(channel, 'reject');

    channel.ack = (message, allUpTo) => {
      Reflect.apply<
        amqplib.Channel,
        [amqplib.Message, boolean | undefined],
        void
      >(origAck, channel, [message, allUpTo]);
      records.push({
        action: 'ack',
        deliveryTag: message.fields.deliveryTag,
      });
      notifyWaiters();
    };

    channel.nack = (message, allUpTo, requeue) => {
      Reflect.apply<
        amqplib.Channel,
        [amqplib.Message, boolean | undefined, boolean | undefined],
        void
      >(origNack, channel, [message, allUpTo, requeue]);
      records.push({
        action: 'nack',
        deliveryTag: message.fields.deliveryTag,
        requeue: requeue ?? true,
      });
      notifyWaiters();
    };

    channel.reject = (message, requeue) => {
      Reflect.apply<
        amqplib.Channel,
        [amqplib.Message, boolean | undefined],
        void
      >(origReject, channel, [message, requeue]);
      records.push({
        action: 'reject',
        deliveryTag: message.fields.deliveryTag,
        requeue: requeue ?? true,
      });
      notifyWaiters();
    };

    return channel;
  };

  return {
    records,
    waitForCount: (count: number, timeoutMs = 5000): Promise<void> => {
      if (records.length >= count) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(
            new Error(
              `Timed out waiting for ${count} settlement(s); observed ${records.length}`,
            ),
          );
        }, timeoutMs);
        const check = (): void => {
          if (records.length >= count) {
            clearTimeout(timer);
            resolve();
          } else {
            waiters.push(check);
          }
        };
        waiters.push(check);
      });
    },
    waitForAllChannelsClosed: async (timeoutMs = 5000): Promise<void> => {
      const pending = () => channels.some((entry) => !entry.closed);
      if (pending()) {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(
              new Error(
                `Timed out waiting ${timeoutMs}ms for delivery channel(s) to close`,
              ),
            );
          }, timeoutMs);
          const check = (): void => {
            if (!pending()) {
              clearTimeout(timer);
              resolve();
            } else {
              closeWaiters.push(check);
            }
          };
          closeWaiters.push(check);
        });
      }
      const closeErrorEntry = channels.find(
        (entry) => entry.closeError !== null,
      );
      if (closeErrorEntry) {
        throw closeErrorEntry.closeError instanceof Error
          ? closeErrorEntry.closeError
          : new Error(String(closeErrorEntry.closeError));
      }
    },
  };
}

describe('MessagingModule Disposable RabbitMQ Broker (e2e)', () => {
  const brokerUrl = process.env.MESSAGING_TEST_RABBITMQ_URL;
  const fixtureQueues = new Set<string>();
  const fixtureExchanges = new Set<string>();
  const activeHandles: ConsumerHandle[] = [];
  const appsToClose: TestingModule[] = [];

  beforeAll(async () => {
    if (!brokerUrl) {
      throw new Error(
        'MESSAGING_TEST_RABBITMQ_URL must be set to run messaging.rabbitmq.e2e-spec.ts',
      );
    }
    await waitForBrokerReady(brokerUrl, 30000);
  }, 35000);

  afterEach(async () => {
    const errors: unknown[] = [];
    while (activeHandles.length > 0) {
      const handle = activeHandles.pop();
      if (handle) {
        try {
          await handle.cancel();
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        try {
          await app.close();
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(
        errors,
        'RabbitMQ e2e afterEach teardown encountered cleanup failure(s)',
      );
    }
  });

  afterAll(async () => {
    if (!brokerUrl) {
      return;
    }
    const cleanupErrors: unknown[] = [];
    let conn: amqplib.ChannelModel | null = null;
    try {
      conn = await amqplib.connect(brokerUrl, { timeout: 2000 });
      const ch = await conn.createChannel();
      try {
        for (const queue of fixtureQueues) {
          try {
            await ch.deleteQueue(queue);
          } catch (err: unknown) {
            cleanupErrors.push(err);
          }
        }
        for (const exchange of fixtureExchanges) {
          try {
            await ch.deleteExchange(exchange);
          } catch (err: unknown) {
            cleanupErrors.push(err);
          }
        }
      } finally {
        try {
          await ch.close();
        } catch (err: unknown) {
          cleanupErrors.push(err);
        }
      }
    } catch (err: unknown) {
      cleanupErrors.push(err);
    } finally {
      if (conn) {
        try {
          await conn.close();
        } catch (err: unknown) {
          cleanupErrors.push(err);
        }
      }
    }
    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        cleanupErrors,
        'RabbitMQ fixture cleanup failed in afterAll',
      );
    }
  });

  async function allocateFixtureQueue(name: string): Promise<string> {
    await assertBrokerResourceAbsent(brokerUrl!, 'queue', name);
    fixtureQueues.add(name);
    fixtureQueues.add(`${name}.dlq`);
    return name;
  }

  async function bootIsolatedApp(runId: string): Promise<{
    app: TestingModule;
    service: MessagingService;
    exchangeName: string;
    settlements: SettlementObserver;
  }> {
    const exchangeName = `acadify.test.events.${runId}`;
    await assertBrokerResourceAbsent(brokerUrl!, 'exchange', exchangeName);
    fixtureExchanges.add(exchangeName);
    fixtureExchanges.add(`${exchangeName}.dlx`);

    const config: MessagingConfig = loadMessagingConfig({
      RABBITMQ_URL: brokerUrl,
      RABBITMQ_EXCHANGE: exchangeName,
      RABBITMQ_PUBLISH_TIMEOUT_MS: '5000',
      RABBITMQ_PUBLISH_ATTEMPTS: '3',
      RABBITMQ_PUBLISH_RETRY_DELAY_MS: '100',
      RABBITMQ_RECONNECT_INTERVAL_MS: '500',
    });

    const app = await Test.createTestingModule({
      imports: [MessagingModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();
    appsToClose.push(app);

    await app.init();
    const service = app.get(MessagingService);
    await waitForCondition(() => service.isConnected(), 5000);
    const settlements = attachSettlementObserver(app);
    return { app, service, exchangeName, settlements };
  }

  describe('Group 1 — Passing contract guards (real-broker smoke test)', () => {
    it('routes by topic through isolated exchange, persists messages, confirms publishes, and settles manually', async () => {
      const runId = randomUUID().slice(0, 8);
      const { service, exchangeName, settlements } =
        await bootIsolatedApp(runId);

      const smokeQueue = await allocateFixtureQueue(
        `acadify.test.smoke.${runId}`,
      );
      const otherQueue = await allocateFixtureQueue(
        `acadify.test.other.${runId}`,
      );
      const inspectQueue = await allocateFixtureQueue(
        `acadify.test.persist.${runId}`,
      );

      const smokeEvents: Array<{
        event: MessagingEvent<{ seq: number }>;
        routingKey: string;
      }> = [];
      const otherEvents: Array<{
        event: MessagingEvent<{ seq: number }>;
        routingKey: string;
      }> = [];

      const smokeHandle = await service.consume<{ seq: number }>(
        { queue: smokeQueue, routingKeys: [`acadify.test.${runId}.smoke.*`] },
        (event, ctx) => {
          smokeEvents.push({ event, routingKey: ctx.routingKey });
        },
      );
      activeHandles.push(smokeHandle);

      const otherHandle = await service.consume<{ seq: number }>(
        { queue: otherQueue, routingKeys: [`acadify.test.${runId}.other.#`] },
        (event, ctx) => {
          otherEvents.push({ event, routingKey: ctx.routingKey });
        },
      );
      activeHandles.push(otherHandle);

      // Verify persistent deliveryMode=2 on broker-stored message via raw amqplib check.
      const rawConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const rawCh = await rawConn.createChannel();
        try {
          await rawCh.assertQueue(inspectQueue, { durable: true });
          await rawCh.bindQueue(
            inspectQueue,
            exchangeName,
            `acadify.test.${runId}.persist.check`,
          );

          await service.publish(`acadify.test.${runId}.persist.check`, {
            eventId: `evt-persist-${runId}`,
            eventType: 'test.persist.check',
            occurredAt: new Date().toISOString(),
            payload: { seq: 0 },
          });

          let gotMsg: amqplib.GetMessage | false = false;
          await waitForCondition(async () => {
            gotMsg = await rawCh.get(inspectQueue, { noAck: false });
            return gotMsg !== false;
          }, 5000);

          expect(gotMsg).not.toBe(false);
          if (gotMsg) {
            const msg = gotMsg as amqplib.GetMessage;
            expect(msg.properties.deliveryMode).toBe(2);
            rawCh.ack(msg);
          }
        } finally {
          await rawCh.close();
        }
      } finally {
        await rawConn.close();
      }

      await service.publish(`acadify.test.${runId}.smoke.created`, {
        eventId: `evt-smoke-${runId}`,
        eventType: 'test.smoke.created',
        occurredAt: new Date().toISOString(),
        payload: { seq: 1 },
      });

      await service.publish(`acadify.test.${runId}.other.a.b`, {
        eventId: `evt-other-${runId}`,
        eventType: 'test.other.nested',
        occurredAt: new Date().toISOString(),
        payload: { seq: 2 },
      });

      await expect(
        service.publish(`acadify.test.${runId}.unmatched.route`, {
          eventId: `evt-unroutable-${runId}`,
          eventType: 'test.unroutable',
          occurredAt: new Date().toISOString(),
          payload: { seq: 3 },
        }),
      ).rejects.toThrow(MessagingUnroutableError);

      await settlements.waitForCount(2, 5000);
      expect(settlements.records).toHaveLength(2);
      expect(settlements.records.every((r) => r.action === 'ack')).toBe(true);

      expect(smokeEvents).toHaveLength(1);
      expect(smokeEvents[0].event.eventId).toBe(`evt-smoke-${runId}`);
      expect(smokeEvents[0].routingKey).toBe(
        `acadify.test.${runId}.smoke.created`,
      );
      expect(otherEvents).toHaveLength(1);
      expect(otherEvents[0].event.eventId).toBe(`evt-other-${runId}`);
      expect(otherEvents[0].routingKey).toBe(`acadify.test.${runId}.other.a.b`);

      // Cancel consumers and verify their original delivery channels closed cleanly
      // before inspecting queues, ensuring any unacked delivery would be requeued.
      await smokeHandle.cancel();
      await otherHandle.cancel();
      await settlements.waitForAllChannelsClosed(5000);

      const verifyConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const verifyCh = await verifyConn.createChannel();
        try {
          expect(await verifyCh.get(smokeQueue, { noAck: false })).toBe(false);
          expect(await verifyCh.get(otherQueue, { noAck: false })).toBe(false);
          expect((await verifyCh.checkQueue(smokeQueue)).messageCount).toBe(0);
          expect((await verifyCh.checkQueue(otherQueue)).messageCount).toBe(0);
        } finally {
          await verifyCh.close();
        }
      } finally {
        await verifyConn.close();
      }
    }, 20000);
  });

  describe('Group 5 — Dead-letter baseline (behavior Phase 05 will replace)', () => {
    it('permanently discards a message after default handler failure when no external DLX policy applies (baseline characterization)', async () => {
      const runId = randomUUID().slice(0, 8);
      const { service, settlements } = await bootIsolatedApp(runId);
      const queue = await allocateFixtureQueue(
        `acadify.test.nodlx.fail.${runId}`,
      );

      let handlerInvocations = 0;
      const handle = await service.consume(
        { queue, routingKeys: [`acadify.test.${runId}.nodlx.fail`] },
        () => {
          handlerInvocations += 1;
          return Promise.reject(
            new Error('baseline simulated handler failure'),
          );
        },
      );
      activeHandles.push(handle);

      await service.publish(`acadify.test.${runId}.nodlx.fail`, {
        eventId: `evt-nodlx-fail-${runId}`,
        eventType: 'test.nodlx.fail',
        occurredAt: new Date().toISOString(),
        payload: { reason: 'baseline-discard-check' },
      });

      await settlements.waitForCount(1, 5000);
      expect(handlerInvocations).toBe(1);
      expect(settlements.records).toEqual([
        expect.objectContaining({ action: 'nack', requeue: false }),
      ]);

      await handle.cancel();
      await settlements.waitForAllChannelsClosed(5000);

      // When no application DLX/DLQ and no external broker DLX policy applies,
      // nack(requeue=false) drops the message permanently.
      const inspectConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const inspectCh = await inspectConn.createChannel();
        try {
          expect(await inspectCh.get(queue, { noAck: false })).toBe(false);
          const queueState = await inspectCh.checkQueue(queue);
          expect(queueState.messageCount).toBe(0);
        } finally {
          await inspectCh.close();
        }
      } finally {
        await inspectConn.close();
      }
    }, 15000);

    it('permanently discards malformed JSON deliveries with nack(requeue=false) when no external DLX policy applies (baseline characterization)', async () => {
      const runId = randomUUID().slice(0, 8);
      const { service, exchangeName, settlements } =
        await bootIsolatedApp(runId);
      const queue = await allocateFixtureQueue(
        `acadify.test.nodlx.malformed.${runId}`,
      );

      let handlerInvocations = 0;
      const handle = await service.consume(
        { queue, routingKeys: [`acadify.test.${runId}.nodlx.malformed`] },
        () => {
          handlerInvocations += 1;
        },
      );
      activeHandles.push(handle);

      const rawConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const rawCh = await rawConn.createConfirmChannel();
        try {
          rawCh.publish(
            exchangeName,
            `acadify.test.${runId}.nodlx.malformed`,
            Buffer.from('{not-valid-json', 'utf8'),
            { persistent: true },
          );
          await rawCh.waitForConfirms();

          await settlements.waitForCount(1, 5000);
          expect(handlerInvocations).toBe(0);
          expect(settlements.records).toEqual([
            expect.objectContaining({ action: 'nack', requeue: false }),
          ]);

          await handle.cancel();
          await settlements.waitForAllChannelsClosed(5000);

          expect(await rawCh.get(queue, { noAck: false })).toBe(false);
          const queueState = await rawCh.checkQueue(queue);
          expect(queueState.messageCount).toBe(0);
        } finally {
          await rawCh.close();
        }
      } finally {
        await rawConn.close();
      }
    }, 15000);

    it('routes default handler failures, malformed deliveries, and exhausted requeueOnError deliveries at-least-once to per-source durable quorum DLQ without expiry', async () => {
      const runId = randomUUID().slice(0, 8);
      const { service, exchangeName, settlements } =
        await bootIsolatedApp(runId);
      const queue = await allocateFixtureQueue(`acadify.test.dlq.${runId}`);
      const requeueQueue = await allocateFixtureQueue(
        `acadify.test.dlq.requeue.${runId}`,
      );
      const dlqName = `${queue}.dlq`;
      const requeueDlqName = `${requeueQueue}.dlq`;

      const handle = await service.consume(
        { queue, routingKeys: [`acadify.test.${runId}.dlq.*`] },
        () => Promise.reject(new Error('handler failure routed to dlq')),
      );
      activeHandles.push(handle);

      let requeueAttempts = 0;
      const requeueHandle = await service.consume(
        {
          queue: requeueQueue,
          routingKeys: [`acadify.test.${runId}.requeue`],
          requeueOnError: true,
          deliveryLimit: 1,
        },
        () => {
          requeueAttempts += 1;
          return Promise.reject(new Error('fail twice then dead-letter'));
        },
      );
      activeHandles.push(requeueHandle);

      const failedEventId = `evt-dlq-fail-${runId}`;
      await service.publish(`acadify.test.${runId}.dlq.fail`, {
        eventId: failedEventId,
        eventType: 'test.dlq.fail',
        occurredAt: new Date().toISOString(),
        payload: { kind: 'handler-error' },
      });

      const rawConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const rawCh = await rawConn.createConfirmChannel();
        try {
          rawCh.publish(
            exchangeName,
            `acadify.test.${runId}.dlq.malformed`,
            Buffer.from('{not-valid-json', 'utf8'),
            { persistent: true },
          );
          await rawCh.waitForConfirms();

          await service.publish(`acadify.test.${runId}.requeue`, {
            eventId: `evt-dlq-requeue-${runId}`,
            eventType: 'test.dlq.requeue',
            occurredAt: new Date().toISOString(),
            payload: { kind: 'requeue-exhaust' },
          });

          // 2 settlements on `queue` (handler error + malformed) + 2 on `requeueQueue` (first nack requeue=true, redelivery nack requeue=false).
          await settlements.waitForCount(4, 5000);
          expect(requeueAttempts).toBe(2);

          await handle.cancel();
          await requeueHandle.cancel();
          await settlements.waitForAllChannelsClosed(5000);

          let dlqMsg1: amqplib.GetMessage | null = null;
          let dlqMsg2: amqplib.GetMessage | null = null;
          let requeueDlqMsg: amqplib.GetMessage | null = null;

          await waitForCondition(async () => {
            if (!dlqMsg1) {
              const got = await rawCh.get(dlqName, { noAck: false });
              if (got) {
                dlqMsg1 = got;
              }
            }
            if (!dlqMsg2) {
              const got = await rawCh.get(dlqName, { noAck: false });
              if (got) {
                dlqMsg2 = got;
              }
            }
            if (!requeueDlqMsg) {
              const got = await rawCh.get(requeueDlqName, { noAck: false });
              if (got) {
                requeueDlqMsg = got;
              }
            }
            return Boolean(dlqMsg1 && dlqMsg2 && requeueDlqMsg);
          }, 5000);

          if (!dlqMsg1 || !dlqMsg2 || !requeueDlqMsg) {
            throw new Error('Expected dead-lettered messages in DLQs');
          }

          const msg1: amqplib.GetMessage = dlqMsg1;
          const msg2: amqplib.GetMessage = dlqMsg2;
          const reqMsg: amqplib.GetMessage = requeueDlqMsg;

          const bodies = [
            msg1.content.toString('utf8'),
            msg2.content.toString('utf8'),
          ];
          expect(bodies.some((b) => b.includes(failedEventId))).toBe(true);
          expect(bodies).toContain('{not-valid-json');
          expect(msg1.properties.headers?.['x-death']).toBeDefined();

          expect(reqMsg.content.toString('utf8')).toContain(
            `evt-dlq-requeue-${runId}`,
          );

          rawCh.ack(msg1);
          rawCh.ack(msg2);
          rawCh.ack(reqMsg);
        } finally {
          await rawCh.close();
        }
      } finally {
        await rawConn.close();
      }
    }, 20000);

    it('enforces quorum x-delivery-limit and x-delivery-count broker-count policy on RabbitMQ 4.4.2', async () => {
      const runId = randomUUID().slice(0, 8);
      const { service, settlements } = await bootIsolatedApp(runId);
      const queue = await allocateFixtureQueue(
        `acadify.test.quorum.limit.${runId}`,
      );
      const dlqName = `${queue}.dlq`;

      const seenRedelivered: boolean[] = [];
      const handle = await service.consume(
        {
          queue,
          routingKeys: [`acadify.test.${runId}.quorum.limit`],
          requeueOnError: true,
        },
        (_event, context) => {
          seenRedelivered.push(context.redelivered);
          return Promise.reject(new Error('quorum delivery limit exceeded'));
        },
      );
      activeHandles.push(handle);

      const eventId = `evt-quorum-limit-${runId}`;
      await service.publish(`acadify.test.${runId}.quorum.limit`, {
        eventId,
        eventType: 'test.quorum.limit',
        occurredAt: new Date().toISOString(),
        payload: { check: 'x-delivery-limit' },
      });

      // Default QUORUM_DELIVERY_LIMIT=3 -> initial delivery (redelivered=false) + 3 redeliveries (x-delivery-count=1,2,3) before dead-lettering.
      await settlements.waitForCount(4, 10000);
      expect(seenRedelivered).toEqual([false, true, true, true]);

      await handle.cancel();
      await settlements.waitForAllChannelsClosed(5000);

      const rawConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const rawCh = await rawConn.createConfirmChannel();
        try {
          let dlqMsg: amqplib.GetMessage | null = null;
          await waitForCondition(async () => {
            const got = await rawCh.get(dlqName, { noAck: false });
            if (got) {
              dlqMsg = got;
              return true;
            }
            return false;
          }, 5000);

          if (!dlqMsg) {
            throw new Error(
              'Expected dead-lettered quorum message after delivery limit exhaustion',
            );
          }

          const message: amqplib.GetMessage = dlqMsg;
          expect(message.content.toString('utf8')).toContain(eventId);
          expect(message.properties.headers?.['x-death']).toBeDefined();
          rawCh.ack(message);
        } finally {
          await rawCh.close();
        }
      } finally {
        await rawConn.close();
      }
    }, 20000);

    it('stops retries and fails background registration on invalid RabbitMQ broker credentials', async () => {
      const parsed = new URL(brokerUrl!);
      parsed.username = 'invaliduser';
      parsed.password = 'invalidpass';
      const invalidCredsUrl = parsed.toString();

      const badAuthConfig = loadMessagingConfig({
        RABBITMQ_URL: invalidCredsUrl,
        RABBITMQ_RECONNECT_INTERVAL_MS: '100',
        RABBITMQ_PUBLISH_TIMEOUT_MS: '2000',
      });

      const app = await Test.createTestingModule({
        imports: [MessagingModule],
      })
        .overrideProvider(MESSAGING_CONFIG_TOKEN)
        .useValue(badAuthConfig)
        .compile();
      appsToClose.push(app);

      const manager = app.get(RabbitMqConnectionManager);
      const amqpManagerAccess = manager as unknown as {
        connectionManager: AmqpConnectionManager | null;
      };

      await app.init();
      const rawAmqpManager = amqpManagerAccess.connectionManager!;
      let connectFailedEvents = 0;
      rawAmqpManager.on('connectFailed', () => {
        connectFailedEvents += 1;
      });

      const service = app.get(MessagingService);
      const handle = await service.consume(
        {
          queue: `acadify.test.badauth.${randomUUID().slice(0, 8)}`,
          routingKeys: ['test.badauth'],
          registrationMode: 'background',
        },
        () => undefined,
      );

      await expect(handle.whenReady()).rejects.toThrow(
        MessagingConsumerRegistrationError,
      );
      expect(handle.getState()).toBe('failed');
      expect(manager.hasTerminalAuthError()).toBe(true);

      const countAtFailure = connectFailedEvents;
      await waitMs(300);
      expect(connectFailedEvents).toBe(countAtFailure);
    }, 15000);

    it('enforces cross-instance DLQ namespace isolation across two managers and refuses to adopt or purge incompatible existing queues', async () => {
      const runId = randomUUID().slice(0, 8);
      const { service: serviceA } = await bootIsolatedApp(`${runId}-a`);
      const { service: serviceB } = await bootIsolatedApp(`${runId}-b`);

      const sourceQueue = await allocateFixtureQueue(
        `acadify.test.iso.${runId}`,
      );
      const reservedDlqName = `${sourceQueue}.dlq`;

      // Manager A cannot hijack the reserved `.dlq` name even with deadLetter=false before OR after Manager B registers.
      await expect(
        serviceA.consume(
          {
            queue: reservedDlqName,
            routingKeys: [`acadify.test.${runId}.hijack`],
            deadLetter: false,
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);

      const handleB = await serviceB.consume(
        {
          queue: sourceQueue,
          routingKeys: [`acadify.test.${runId}.iso`],
          deadLetter: true,
        },
        () => undefined,
      );
      activeHandles.push(handleB);

      await expect(
        serviceA.consume(
          {
            queue: reservedDlqName,
            routingKeys: [`acadify.test.${runId}.hijack`],
            deadLetter: false,
          },
          () => undefined,
        ),
      ).rejects.toThrow(MessagingValidationError);

      // Existing incompatible classic queue at `<queue>.dlq` must fail terminally without deleting, purging, or migrating.
      const classicSourceQueue = await allocateFixtureQueue(
        `acadify.test.preclassic.${runId}`,
      );
      const classicDlqName = `${classicSourceQueue}.dlq`;

      const occupiedSourceQueue = await allocateFixtureQueue(
        `acadify.test.preactive.${runId}`,
      );
      const occupiedDlqName = `${occupiedSourceQueue}.dlq`;

      const rawConn = await amqplib.connect(brokerUrl!, { timeout: 2000 });
      try {
        const setupCh = await rawConn.createConfirmChannel();
        try {
          await setupCh.assertQueue(classicDlqName, { durable: true });
          setupCh.sendToQueue(
            classicDlqName,
            Buffer.from('preserve-classic-sentinel', 'utf8'),
            { persistent: true },
          );

          await setupCh.assertQueue(occupiedDlqName, {
            durable: true,
            arguments: { 'x-queue-type': 'quorum' },
          });
          setupCh.sendToQueue(
            occupiedDlqName,
            Buffer.from('preserve-occupied-sentinel', 'utf8'),
            { persistent: true },
          );
          await setupCh.waitForConfirms();

          const consumerReply = await setupCh.consume(
            occupiedDlqName,
            () => {
              // Keep delivery unacked to simulate an active external consumer without losing the sentinel.
            },
            { noAck: false },
          );

          await expect(
            serviceA.consume(
              {
                queue: classicSourceQueue,
                routingKeys: [`acadify.test.${runId}.preclassic`],
                deadLetter: true,
              },
              () => undefined,
            ),
          ).rejects.toThrow(MessagingConsumerRegistrationError);

          await expect(
            serviceA.consume(
              {
                queue: occupiedSourceQueue,
                routingKeys: [`acadify.test.${runId}.preactive`],
                deadLetter: true,
              },
              () => undefined,
            ),
          ).rejects.toThrow(MessagingConsumerRegistrationError);

          await setupCh.cancel(consumerReply.consumerTag);
        } finally {
          await setupCh.close().catch(() => undefined);
        }

        // Verify neither pre-existing queue nor its sentinel message was deleted or purged.
        const classicInspect = await rawConn.createChannel();
        try {
          const classicMsg = await classicInspect.get(classicDlqName, {
            noAck: false,
          });
          expect(classicMsg).not.toBe(false);
          if (classicMsg) {
            expect(classicMsg.content.toString('utf8')).toBe(
              'preserve-classic-sentinel',
            );
            classicInspect.ack(classicMsg);
          }

          let occupiedMsg: amqplib.GetMessage | false = false;
          await waitForCondition(async () => {
            const got = await classicInspect.get(occupiedDlqName, {
              noAck: false,
            });
            if (got) {
              occupiedMsg = got;
              return true;
            }
            return false;
          }, 3000);
          expect(occupiedMsg).not.toBe(false);
          if (occupiedMsg) {
            const verifiedOccupiedMsg: amqplib.GetMessage = occupiedMsg;
            expect(verifiedOccupiedMsg.content.toString('utf8')).toBe(
              'preserve-occupied-sentinel',
            );
            classicInspect.ack(verifiedOccupiedMsg);
          }
        } finally {
          await classicInspect.close();
        }
      } finally {
        await rawConn.close();
      }
    }, 20000);
  });
});
