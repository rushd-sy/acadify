# Backend - Acadify

## Overview

This is the backend service for the Acadify platform.

It is responsible for handling:

- Business logic
- Data management
- APIs used by the frontend

## Technology

The backend is built using **NestJS**, a scalable Node.js framework.

## Responsibilities

- Manage students, teachers, and administrators
- Handle academic data (reports, tests, results)
- Provide APIs for frontend consumption

## Running the Backend

```bash
pnpm --filter service dev
```

## Technologies Used

-Seeds: faker library.

seed dataBase:

```bash
 pnpm db:seed
```

clear dataBase:

```bash
pnpm db:clear
```

Clear and seed dataBase:

```bash
 pnpm db:reset
```

---

## RabbitMQ Messaging Infrastructure

The backend provides a reusable `MessagingModule` (`src/messaging`) backed by RabbitMQ (`amqplib` + `amqp-connection-manager`) using a durable Topic Exchange (`acadify.events` by default).

### Environment Variables

Configure these variables in `src/service/.env` (see `src/service/.env.example`):

| Variable                          | Required                  | Default          | Accepted Range / Format                                                                                                   |
| --------------------------------- | ------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `RABBITMQ_URL`                    | Yes (to enable messaging) | `—`              | Valid `amqp://` or `amqps://` URL with hostname. When unset, the backend starts and messaging operations fail explicitly. |
| `RABBITMQ_EXCHANGE`               | No                        | `acadify.events` | Non-empty AMQP short string (`1–255` UTF-8 bytes).                                                                        |
| `RABBITMQ_PREFETCH`               | No                        | `10`             | Safe integer `1–65535` (AMQP unsigned 16-bit prefetch count).                                                             |
| `RABBITMQ_PUBLISH_TIMEOUT_MS`     | No                        | `5000`           | Safe integer `1–2147483647` ms (Node.js 32-bit timer range).                                                              |
| `RABBITMQ_PUBLISH_ATTEMPTS`       | No                        | `3`              | Safe integer `1–20` total attempts.                                                                                       |
| `RABBITMQ_PUBLISH_RETRY_DELAY_MS` | No                        | `250`            | Safe integer `0–2147483647` ms between publish retries.                                                                   |
| `RABBITMQ_RECONNECT_INTERVAL_MS`  | No                        | `5000`           | Safe integer `100–2147483647` ms between connection recovery attempts.                                                    |

Per-call options (`publish()` / `consume()`) enforce the same integer ranges (`maxAttempts`: `1–20`, `prefetch`: `1–65535`, timer options up to `2147483647` ms) and `1–255` UTF-8 byte limits for AMQP short-string fields (`routingKey`, `queue`, `routingKeys[]`, `correlationId`, header keys are trimmed before length validation; `event.eventId` is validated untrimmed to preserve exact identity).

### Local RabbitMQ Startup & Management UI

From the repository root, start RabbitMQ with Docker Compose:

```bash
docker compose up -d rabbitmq
```

- **AMQP endpoint**: `127.0.0.1:5672` (loopback-only by default; override host interface explicitly with `RABBITMQ_BIND_HOST` only if required)
- **Management UI**: `http://127.0.0.1:15672`
- **Default local credentials**: `acadify` / `acadify_local_dev` (override via `RABBITMQ_DEFAULT_USER` and `RABBITMQ_DEFAULT_PASS`; keep bound to loopback and never use local defaults in production)
- **Stable node identity & persistent volume**: Compose sets `hostname: acadify-rabbitmq` and `RABBITMQ_NODENAME=rabbit@acadify-rabbitmq` with the `rabbitmq_data` volume so queues, exchanges, and persistent messages survive container recreation (`docker compose down && docker compose up -d`).
  - **Existing volume compatibility**: If a local `rabbitmq_data` volume was previously created before a stable hostname/`RABBITMQ_NODENAME` was configured, its Mnesia directory will be named `rabbit@<previous-container-id>`. To preserve and keep reading that existing local data, set `RABBITMQ_NODENAME` to the previous node name in your shell/Compose env; otherwise RabbitMQ initializes a fresh `rabbit@acadify-rabbitmq` directory alongside the old one without deleting it.

To stop RabbitMQ while preserving data:

```bash
docker compose stop rabbitmq
```

### Usage in NestJS Modules

Import `MessagingModule` in your feature module and inject `MessagingService`:

```ts
import { Module } from '@nestjs/common';
import { MessagingModule } from 'src/messaging';

@Module({
  imports: [MessagingModule],
})
export class ExampleModule {}
```

#### Publishing Events

```ts
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { MessagingEvent, MessagingService } from 'src/messaging';

interface ExampleCreatedPayload {
  entityId: string;
}

@Injectable()
export class ExamplePublisher {
  constructor(private readonly messagingService: MessagingService) {}

  async emitCreated(entityId: string): Promise<void> {
    const event: MessagingEvent<ExampleCreatedPayload> = {
      eventId: randomUUID(),
      eventType: 'example.created',
      occurredAt: new Date().toISOString(),
      payload: { entityId },
    };

    await this.messagingService.publish('example.created', event);
  }
}
```

#### Consuming Events (Outage-Tolerant Initialization)

Do **not** block NestJS startup by unconditionally `await`-ing `consume()` inside `onModuleInit()` unless messaging is strictly required for the process to start. Instead, register in the background with single-flight protection and clean shutdown cancellation so the HTTP backend stays operational if RabbitMQ is temporarily unavailable:

```ts
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  ConsumerHandle,
  MessagingEvent,
  MessagingService,
} from 'src/messaging';

interface ExampleCreatedPayload {
  entityId: string;
}

@Injectable()
export class ExampleConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ExampleConsumer.name);
  private consumerHandle: ConsumerHandle | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private isRegistering = false;
  private isShuttingDown = false;

  constructor(private readonly messagingService: MessagingService) {}

  onModuleInit(): void {
    void this.registerWithRetry();
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    await this.consumerHandle?.cancel();
    this.consumerHandle = null;
  }

  private async registerWithRetry(): Promise<void> {
    if (this.isShuttingDown || this.isRegistering || this.consumerHandle) {
      return;
    }

    this.isRegistering = true;
    try {
      const handle = await this.messagingService.consume<ExampleCreatedPayload>(
        {
          queue: 'example.created.worker',
          routingKeys: ['example.*', 'example.created'],
          prefetch: 10,
        },
        async (event: MessagingEvent<ExampleCreatedPayload>, context) => {
          // Process event.payload using context.routingKey / context.redelivered
        },
      );

      if (this.isShuttingDown) {
        await handle.cancel();
        return;
      }

      this.consumerHandle = handle;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Consumer registration failed (${reason}); retrying in 5000ms`,
      );
      if (!this.isShuttingDown && !this.retryTimer) {
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          void this.registerWithRetry();
        }, 5000);
      }
    } finally {
      this.isRegistering = false;
    }
  }
}
```

- **Optional messaging availability** (recommended for the HTTP API server): start consumer registration asynchronously as shown above so HTTP endpoints remain available while RabbitMQ recovers; once `consume()` succeeds, `MessagingModule` automatically restores the consumer across subsequent reconnects and broker cancellations.
- **Startup-critical messaging** (e.g., a standalone worker process that has no purpose without RabbitMQ): `await this.messagingService.consume(...)` directly in `onModuleInit()` so startup fails fast if RabbitMQ is unreachable.

### Retry and Acknowledgement Behavior

- **Publisher confirmations & mandatory routing**: Events are serialized once per `publish()` call and the serialized JSON envelope (including after any custom `toJSON()`) is validated before any broker write. Events are published as persistent JSON messages (`deliveryMode=2`) with `mandatory: true` on a confirm channel. A broker `basic.ack` alone is not treated as success if RabbitMQ returns the message via `basic.return`; returned messages are correlated per attempt and fail explicitly with `MessagingUnroutableError`.
- **Bounded retries, capacity, & backpressure**: Transient publish failures (connection loss, channel closure, channel write backpressure, broker NACK, or per-attempt timeout) retry up to `RABBITMQ_PUBLISH_ATTEMPTS` (default `3`) with `RABBITMQ_PUBLISH_RETRY_DELAY_MS` delay, preserving the exact same `eventId`. Non-transient errors (`MessagingUnroutableError`, `MessagingConfigurationError`, `MessagingValidationError`, `MessagingSerializationError`) fail immediately without retrying.
- **Ambiguous timeouts & no silent offline buffering**: Publish calls do not queue messages into an unbounded in-memory buffer when RabbitMQ is down or backpressured. If a caller times out after message handoff, the outcome is ambiguous (the broker may still deliver the message), and the outstanding operation continues occupying transport capacity until broker confirmation or channel closure.
- **Manual consumer acknowledgements**: Consumers use `noAck: false`. `ACK` is sent only after the async handler resolves cleanly.
- **NACK and rejected messages without DLX/DLQ**:
  - Malformed JSON or invalid `MessagingEvent` envelopes are immediately rejected with `nack(requeue=false)`.
  - Handler errors send `nack(requeue=false)` by default (`requeueOnError: false`). If `requeueOnError: true` is opted into, only first-time deliveries (`!redelivered`) are requeued once to prevent infinite requeue loops.
  - **Important**: Because no Dead Letter Exchange (DLX) or Dead Letter Queue (DLQ) is configured yet, any message rejected with `nack(requeue=false)` is **permanently discarded by RabbitMQ**.

### Known Reliability Limitations

- **At-least-once delivery (duplicate deliveries possible)**: Exactly-once delivery is not guaranteed. Duplicate deliveries can occur if a consumer processes a message but crashes or loses its channel before the `ACK` reaches RabbitMQ, or if a publisher retry succeeds after an ambiguous timeout. Consumers should be idempotent.
- **No Transactional Outbox**: Publishing directly inside a database transaction does not provide atomic DB + broker commits.
- **No Dead Letter Exchange / DLQ**: Rejected or malformed messages are dropped by RabbitMQ rather than routed to a DLQ for inspection/replay.
- **No built-in consumer idempotency storage**: Duplicate event deduplication must be implemented by downstream consumers if required.

---

## Notes

This service is part of a monorepo managed with pnpm workspaces.
