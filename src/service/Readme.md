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

| Variable                            | Required                  | Default          | Accepted Range / Format                                                                                                   |
| ----------------------------------- | ------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `RABBITMQ_URL`                      | Yes (to enable messaging) | `—`              | Valid `amqp://` or `amqps://` URL with hostname. When unset, the backend starts and messaging operations fail explicitly. |
| `RABBITMQ_EXCHANGE`                 | No                        | `acadify.events` | Non-empty AMQP short string (`1–255` UTF-8 bytes).                                                                        |
| `RABBITMQ_PREFETCH`                 | No                        | `10`             | Safe integer `1–65535` (AMQP unsigned 16-bit prefetch count).                                                             |
| `RABBITMQ_PUBLISH_TIMEOUT_MS`       | No                        | `5000`           | Safe integer `1–2147483647` ms (Node.js 32-bit timer range).                                                              |
| `RABBITMQ_PUBLISH_ATTEMPTS`         | No                        | `3`              | Safe integer `1–20` total attempts.                                                                                       |
| `RABBITMQ_PUBLISH_RETRY_DELAY_MS`   | No                        | `250`            | Safe integer `0–2147483647` ms between publish retries.                                                                   |
| `RABBITMQ_RECONNECT_INTERVAL_MS`    | No                        | `5000`           | Safe integer `100–2147483647` ms between connection recovery attempts.                                                    |
| `RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS` | No                        | `15000`          | Safe integer `1–2147483647` ms grace period for consumer drain during shutdown.                                           |

Per-call options (`publish()` / `consume()`) enforce the same integer ranges (`maxAttempts`: `1–20`, `prefetch`: `1–65535`, timer options up to `2147483647` ms) and `1–255` UTF-8 byte limits for AMQP short-string fields (`routingKey`, `queue`, `routingKeys[]`, `correlationId`, header keys are trimmed before length validation; `event.eventId` is validated untrimmed to preserve exact identity). `consume()` also supports `registrationMode` (`'bounded'` default or `'background'`), `queueType` (`'quorum'` default when `durable: true`, `'classic'` when `durable: false`), and `deadLetter` (default `true` for durable quorum queues, provisioning `<queue>.dlq` within the `255`-byte short-string limit).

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

- **Optional messaging availability** (recommended for the HTTP API server): pass `registrationMode: 'background'` (and optional `maxRegistrationAttempts`) to `consume()` so HTTP endpoints remain available while RabbitMQ recovers; inspect `handle.getState()` or await `handle.whenReady()` to observe readiness, cancellation, or terminal setup failure. `MessagingModule` automatically restores transient connection/channel drops while stopping retries immediately on terminal authentication, permission, or topology-conflict errors (e.g. `403`, `406`).
- **Startup-critical messaging** (e.g., a standalone worker process that has no purpose without RabbitMQ): `await this.messagingService.consume(...)` with default `registrationMode: 'bounded'` in `onModuleInit()` so startup fails fast if RabbitMQ is unreachable.

### Retry, Dead-Letter, and Shutdown Behavior

- **Publisher confirmations & mandatory routing**: Events are serialized once per `publish()` call and the serialized JSON envelope (including after any custom `toJSON()`) is validated before any broker write. Events are published as persistent JSON messages (`deliveryMode=2`) with `mandatory: true` on a confirm channel. A broker `basic.ack` alone is not treated as success if RabbitMQ returns the message via `basic.return`; returned messages are correlated per attempt and fail explicitly with `MessagingUnroutableError` without retrying.
- **Bounded retries, capacity, & backpressure**: Transient publish failures (connection loss, broker `blocked` alarm gate, channel closure, channel write backpressure, broker NACK, or per-attempt timeout) retry up to `RABBITMQ_PUBLISH_ATTEMPTS` (default `3`) with `RABBITMQ_PUBLISH_RETRY_DELAY_MS` delay, preserving the exact same `eventId`. Non-transient errors (`MessagingUnroutableError`, `MessagingConfigurationError`, `MessagingValidationError`, `MessagingSerializationError`) fail immediately without retrying.
- **Ambiguous publish outcomes & no silent offline buffering**: Publish calls do not queue messages into an unbounded in-memory buffer when RabbitMQ is down or backpressured. If any attempt timed out or lost its channel after broker handoff while awaiting confirmation (even if `amqplib` runs its confirm callback prior to external close listeners, or if a later mandatory return or shutdown interrupts retries), `publish()` throws `MessagingPublishOutcomeUnknownError` (subclass of `MessagingPublishError`) carrying the stable `eventId` for caller reconciliation.
- **Manual consumer acknowledgements**: Consumers use `noAck: false`. `ACK` is sent only after the async handler resolves cleanly.
- **Dead-letter infrastructure (shared DLX + collision-safe per-source quorum DLQ)**:
  - By default for durable quorum consumers (`durable: true`, `queueType: 'quorum'`), `MessagingModule` reserves collision-safe ownership across `<queue>` and `<queue>.dlq`, provisions a shared durable direct DLX (`<exchange>.dlx`, default `acadify.events.dlx`) and a dedicated durable quorum DLQ (`<queue>.dlq`) with no application-imposed DLQ expiry, and configures source queues with `x-dead-letter-strategy: 'at-least-once'`, `x-overflow: 'reject-publish'`, and `x-delivery-limit` (default `3`, configurable via `deliveryLimit`).
  - Malformed JSON or invalid `MessagingEvent` envelopes are rejected with `nack(requeue=false)` and routed to `<queue>.dlq`.
  - Handler errors send `nack(requeue=false)` by default (`requeueOnError: false`). When `requeueOnError: true` is opted into on quorum queues, genuine handler failures use `basic.reject(requeue=true)` so RabbitMQ 4.4.2 tracks `x-delivery-count` against `x-delivery-limit` (falling back to finite `!redelivered` tracking when `x-delivery-count` is unavailable, such as on classic queues) before routing exhausted failures with `nack(requeue=false)` to `<queue>.dlq`.
- **Graceful shutdown**: `enableMessagingGracefulShutdown(app)` (wired through `configureGracefulShutdown(app)` in `main.ts`) wraps `app.close()` and OS termination signals idempotently to run `messagingService.beginShutdownDrain()` **before** NestJS destroys dependent feature modules. Drain cancels active consumers, finishes admitted handlers while keeping publishing available to those handlers, then closes publish admission and drains outstanding broker confirms within the shared `RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS` deadline (default `15000ms`), leaving unfinished messages unacknowledged for broker redelivery if the deadline expires. Explicit `handle.cancel()` waits for active handlers on that consumer to finish and settle (`ACK`/`NACK`) before closing the consumer channel.

### Known Reliability Limitations

- **At-least-once delivery (duplicate deliveries possible)**: Exactly-once delivery is not guaranteed. Duplicate deliveries can occur if a consumer processes a message but crashes or loses its channel before the `ACK` reaches RabbitMQ, or if a publisher retry succeeds after an ambiguous timeout. Consumers should be idempotent.
- **No Transactional Outbox**: Publishing directly inside a database transaction does not provide atomic DB + broker commits.
- **No built-in consumer idempotency storage or automatic DLQ replay**: Duplicate event deduplication and DLQ inspection/replay policies must be handled by downstream services or operations.

### Delivered Contract & Deployment Prerequisites (PR #255)

#### Original Acceptance Criteria (AC1–AC5)

1. **AC1**: Connect to RabbitMQ using environment variables.
2. **AC2**: Provide reusable publishing and consumption through the shared `MessagingModule`.
3. **AC3**: Route by key through the default topic exchange `acadify.events`.
4. **AC4**: Support durable queues, persistent publishes, publisher confirms, and manual ACKs.
5. **AC5**: Limit publish retries and log failures safely.

#### Delivered Hardening (Phases 02–08)

- **Credential-safe diagnostics**: Centralized diagnostics (`messaging.diagnostics.ts`) across configuration, connection management, messaging service, and `MessagingError` classes report only configured protocol, host, and port plus static safe error categories and allowlisted error codes.
- **Data minimization and error serialization**: Uses fixed diagnostic messages without echoing invalid environment variable values, caller-supplied identifiers, or raw broker reply text; derives safe reply text from recognized AMQP reply codes; prefers trusted original publish metadata over broker-supplied return fields; redacts URLs/userinfo/non-`Error` strings in sanitization helpers; and omits stacks, raw causes, and `exchange`/`routingKey`/`eventId`/unknown reply codes from emitted logs, `util.inspect()`, enumerable keys, and serialized public messaging errors (`toJSON()`), while keeping direct in-process property access intact.
- **Graceful shutdown**: Configurable `RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS` (default `15000ms`), ordered NestJS drain before dependent module destruction, confirm draining, and `handle.cancel()` coordination with active handler settlement.
- **Startup & channel recovery**: Non-blocking `registrationMode: 'background'` with observable readiness (`whenReady`/`getState`), bounded retries, terminal failure detection, and automatic channel-only recovery for unexpected raw publisher and consumer channel closures.
- **Dead-letter topology & target broker**: Shared `<exchange>.dlx` with collision-safe durable quorum DLQs (`<queue>.dlq`), `at-least-once` dead-lettering, quorum `x-delivery-limit`, and no application-imposed DLQ expiry, verified against `rabbitmq:4.4.2-management-alpine`.
- **Ambiguous publish classification**: Distinct `MessagingPublishOutcomeUnknownError` classification preserving stable `eventId` when any retry incurs post-handoff ambiguity (including `amqplib` close-callback ordering and later mandatory return or shutdown interruptions) before final failure.

#### Deployment Prerequisites & Responsibility Boundary

- **Owned outside PR #255**: Notification persistence and services, Telegram integration and delivery, domain event schemas, business handlers, provider retry policy, scheduling and reminders, idempotency storage, transactional outbox, automatic DLQ replay, and production operations.
- **Owned by first business producers & consumers**: Event identity (`eventId` generation and propagation), business side-effect safety, and reconciliation.
- **Owned by deployment/ops (unverified in local/CI test sandbox)**:
  - Live `amqps://` TLS handshake and certificate verification against the production TLS RabbitMQ broker (local/CI tests verify `amqp://` against `rabbitmq:4.4.2-management-alpine` and TCP/AbortSignal teardown).
  - Queue-type compatibility on pre-existing live brokers: existing classic queues are not auto-migrated (`queueType: 'classic'` is available if consuming pre-existing classic queues).
  - Container/orchestrator termination grace periods (`terminationGracePeriodSeconds` must exceed `RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS`).
  - CI pins Node `22` against `rabbitmq:4.4.2-management-alpine`; local verification ran on Node `v26.15.0`.

---

## One-Time Reminder Scheduler

The backend includes `ReminderModule` (`src/reminder`) to schedule, poll, dispatch, and track one-time reminders (`PENDING` -> `PROCESSING` -> `COMPLETED` / `FAILED`).

### Environment Variables

Configure these variables in `src/service/.env` (see `src/service/.env.example`):

| Variable                         | Required | Default  | Accepted Range / Format                                                                           |
| -------------------------------- | -------- | -------- | ------------------------------------------------------------------------------------------------- |
| `REMINDER_SCHEDULER_ENABLED`     | No       | `true`   | `"true"` or `"false"`. Disables automatic background polling when set to `"false"`.               |
| `REMINDER_POLL_INTERVAL_MS`      | No       | `10000`  | Safe integer `100–2147483647` ms between polling cycles.                                          |
| `REMINDER_BATCH_SIZE`            | No       | `50`     | Safe integer `1–500` reminders claimed per polling cycle.                                         |
| `REMINDER_PROCESSING_TIMEOUT_MS` | No       | `300000` | Safe integer `1000–2147483647` ms before a stuck `PROCESSING` reminder becomes reclaimable again. |
| `REMINDER_MAX_ATTEMPTS`          | No       | `3`      | Safe integer `1–20` total execution attempts before marking a reminder `FAILED` permanently.      |

> **At-least-once execution:** Reminders stuck in `PROCESSING` longer than `REMINDER_PROCESSING_TIMEOUT_MS` can be reclaimed and executed again (up to `REMINDER_MAX_ATTEMPTS`), and handler errors retry until `REMINDER_MAX_ATTEMPTS` is reached. Reminder handlers should therefore be idempotent.

---

## Notes

This service is part of a monorepo managed with pnpm workspaces.
