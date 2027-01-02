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
import { Test, TestingModule } from '@nestjs/testing';
import {
  ConsumerHandle,
  MESSAGING_CONFIG_TOKEN,
  MessagingConfig,
  MessagingEvent,
  MessagingModule,
  MessagingService,
} from '../src/messaging';
import { loadMessagingConfig } from '../src/messaging/messaging.config';
import { NotificationEventFailureHandler } from '../src/notification/consumer/notification-event-failure.handler';
import {
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_QUEUES,
  NOTIFICATION_RETRY_HEADERS,
} from '../src/notification/events/notification-event.constants';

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
  timeoutMs = 10000,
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

async function getOneMessageFromQueue(
  brokerUrl: string,
  queue: string,
  timeoutMs = 10000,
): Promise<amqplib.GetMessage> {
  const conn = await amqplib.connect(brokerUrl, { timeout: 2000 });
  try {
    const ch = await conn.createChannel();
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const msg = await ch.get(queue, { noAck: true });
      if (msg !== false) {
        await ch.close();
        return msg;
      }
      await waitMs(50);
    }
    await ch.close();
    throw new Error(
      `Timed out waiting ${timeoutMs}ms for a message in queue "${queue}"`,
    );
  } finally {
    await conn.close().catch(() => undefined);
  }
}

async function cleanupBrokerResources(
  brokerUrl: string,
  queues: string[],
  exchanges: string[],
): Promise<void> {
  const conn = await amqplib.connect(brokerUrl, { timeout: 2000 });
  try {
    const ch = await conn.createChannel();
    for (const queue of queues) {
      await ch.deleteQueue(queue).catch(() => undefined);
    }
    for (const exchange of exchanges) {
      await ch.deleteExchange(exchange).catch(() => undefined);
    }
    await ch.close();
  } finally {
    await conn.close().catch(() => undefined);
  }
}

describe('Notification Event Retry & DLQ Topology (RabbitMQ e2e)', () => {
  const brokerUrl = process.env.MESSAGING_TEST_RABBITMQ_URL;
  const activeHandles: ConsumerHandle[] = [];
  const appsToClose: TestingModule[] = [];
  const exchangesToDelete = new Set<string>();

  beforeAll(async () => {
    if (!brokerUrl) {
      throw new Error(
        'MESSAGING_TEST_RABBITMQ_URL must be set to run notification-retry.rabbitmq.e2e-spec.ts',
      );
    }
    await waitForBrokerReady(brokerUrl, 30000);
  }, 35000);

  afterEach(async () => {
    while (activeHandles.length > 0) {
      const handle = activeHandles.pop();
      if (handle) {
        await handle.cancel().catch(() => undefined);
      }
    }

    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close().catch(() => undefined);
      }
    }

    if (brokerUrl) {
      await cleanupBrokerResources(
        brokerUrl,
        [
          NOTIFICATION_QUEUES.EVENTS,
          NOTIFICATION_QUEUES.EVENTS_RETRY,
          NOTIFICATION_QUEUES.EVENTS_DLQ,
        ],
        Array.from(exchangesToDelete),
      );
    }
    exchangesToDelete.clear();
  });

  async function createMessagingApp(): Promise<{
    messagingService: MessagingService;
    exchange: string;
  }> {
    const exchange = `acadify.notif.retry.e2e.${randomUUID().slice(0, 8)}`;
    exchangesToDelete.add(exchange);
    exchangesToDelete.add(`${exchange}.dlx`);

    const config: MessagingConfig = loadMessagingConfig({
      RABBITMQ_URL: brokerUrl,
      RABBITMQ_EXCHANGE: exchange,
    });

    const moduleRef = await Test.createTestingModule({
      imports: [MessagingModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();

    await moduleRef.init();
    appsToClose.push(moduleRef);

    const messagingService = moduleRef.get(MessagingService);
    await waitForCondition(() => messagingService.isConnected(), 10000);

    return { messagingService, exchange };
  }

  it('expires a failed message in notifications.events.retry and returns it to notifications.events with incremented x-retry-count', async () => {
    const { messagingService } = await createMessagingApp();
    const failureHandler = new NotificationEventFailureHandler(
      messagingService,
      {
        maxRetries: 2,
        initialDelayMs: 250,
        backoffMultiplier: 2,
        maxDelayMs: 1000,
      },
    );

    await failureHandler.ensureRetryTopology();
    await waitMs(150);

    const receivedAttempts: Array<{
      eventId: string;
      retryCount: number;
      originalRoutingKey: unknown;
      receivedAt: number;
    }> = [];

    const handle = await messagingService.consume(
      {
        queue: NOTIFICATION_QUEUES.EVENTS,
        routingKeys: [NOTIFICATION_EVENT_TYPES.STUDENT_CREATED],
        deadLetter: true,
        requeueOnError: true,
      },
      async (event, context) => {
        const retryCount = failureHandler.getRetryCount(context);
        receivedAttempts.push({
          eventId: event.eventId,
          retryCount,
          originalRoutingKey:
            context.headers?.[NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY],
          receivedAt: Date.now(),
        });

        if (retryCount === 0) {
          await failureHandler.handleFailure(
            event,
            context,
            new Error('Simulated transient DB outage'),
          );
          return;
        }
      },
    );
    activeHandles.push(handle);
    await handle.whenReady();

    const event: MessagingEvent<{ studentId: number; actorUserId: number }> = {
      eventId: `evt-retry-${randomUUID()}`,
      eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      occurredAt: new Date().toISOString(),
      payload: { studentId: 42, actorUserId: 1 },
    };

    await messagingService.publish(
      NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      event,
    );

    await waitForCondition(() => receivedAttempts.length === 2, 10000);

    expect(receivedAttempts[0].eventId).toBe(event.eventId);
    expect(receivedAttempts[0].retryCount).toBe(0);

    expect(receivedAttempts[1].eventId).toBe(event.eventId);
    expect(receivedAttempts[1].retryCount).toBe(1);
    expect(receivedAttempts[1].originalRoutingKey).toBe(
      NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
    );
    expect(
      receivedAttempts[1].receivedAt - receivedAttempts[0].receivedAt,
    ).toBeGreaterThanOrEqual(200);
  }, 20000);

  it('routes a message to notifications.events.dlq after exhausting retry attempts through notifications.events.retry', async () => {
    const { messagingService } = await createMessagingApp();
    const failureHandler = new NotificationEventFailureHandler(
      messagingService,
      {
        maxRetries: 2,
        initialDelayMs: 100,
        backoffMultiplier: 2,
        maxDelayMs: 1000,
      },
    );

    await failureHandler.ensureRetryTopology();
    await waitMs(150);

    let attemptCount = 0;

    const handle = await messagingService.consume(
      {
        queue: NOTIFICATION_QUEUES.EVENTS,
        routingKeys: [NOTIFICATION_EVENT_TYPES.TEACHER_CREATED],
        deadLetter: true,
        requeueOnError: true,
      },
      async (event, context) => {
        attemptCount += 1;
        await failureHandler.handleFailure(
          event,
          context,
          new Error('Persistent transient failure'),
        );
      },
    );
    activeHandles.push(handle);
    await handle.whenReady();

    const event: MessagingEvent<{ teacherId: number; actorUserId: number }> = {
      eventId: `evt-dlq-${randomUUID()}`,
      eventType: NOTIFICATION_EVENT_TYPES.TEACHER_CREATED,
      occurredAt: new Date().toISOString(),
      payload: { teacherId: 77, actorUserId: 1 },
    };

    await messagingService.publish(
      NOTIFICATION_EVENT_TYPES.TEACHER_CREATED,
      event,
    );

    // 1 initial attempt + 2 retries = 3 total attempts before landing in DLQ
    await waitForCondition(() => attemptCount === 3, 10000);

    const dlqMessage = await getOneMessageFromQueue(
      brokerUrl!,
      NOTIFICATION_QUEUES.EVENTS_DLQ,
      10000,
    );
    const parsed = JSON.parse(
      dlqMessage.content.toString('utf8'),
    ) as MessagingEvent<{ teacherId: number; actorUserId: number }>;

    expect(parsed.eventId).toBe(event.eventId);
    expect(parsed.payload).toEqual(event.payload);
    expect(
      dlqMessage.properties.headers?.[NOTIFICATION_RETRY_HEADERS.RETRY_COUNT],
    ).toBe(2);
    expect(
      dlqMessage.properties.headers?.[
        NOTIFICATION_RETRY_HEADERS.ORIGINAL_ROUTING_KEY
      ],
    ).toBe(NOTIFICATION_EVENT_TYPES.TEACHER_CREATED);
    expect(
      dlqMessage.properties.headers?.[NOTIFICATION_RETRY_HEADERS.LAST_ERROR],
    ).toBe('category=unexpected_error');
  }, 20000);
});
