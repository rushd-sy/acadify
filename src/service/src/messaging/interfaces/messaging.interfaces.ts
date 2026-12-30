export interface MessagingEvent<TPayload = unknown> {
  eventId: string;
  eventType: string;
  occurredAt: string;
  payload: TPayload;
}

export interface PublishOptions {
  exchange?: string;
  mandatory?: boolean;
  persistent?: boolean;
  expirationMs?: number;
  timeoutMs?: number;
  maxAttempts?: number;
  retryDelayMs?: number;
  correlationId?: string;
  headers?: Record<string, string | number | boolean>;
}

export interface MessageContext {
  routingKey: string;
  exchange: string;
  queue: string;
  redelivered: boolean;
  consumerTag: string;
  messageId?: string;
  correlationId?: string;
  headers?: Record<string, unknown>;
}

export type MessageHandler<TPayload = unknown> = (
  event: MessagingEvent<TPayload>,
  context: MessageContext,
) => Promise<void> | void;

export type ConsumerRegistrationMode = 'bounded' | 'background';
export type ConsumerRegistrationState =
  | 'pending'
  | 'active'
  | 'recovering'
  | 'cancelled'
  | 'failed';
export type QueueType = 'quorum' | 'classic';

export interface ConsumeOptions {
  queue: string;
  routingKeys: string[];
  prefetch?: number;
  durable?: boolean;
  /**
   * Queue type used when asserting the consumer queue.
   * Defaults to 'quorum' when durable is true, and 'classic' when durable is false.
   */
  queueType?: QueueType;
  /**
   * Whether to provision and wire the shared DLX and dedicated per-source DLQ
   * (`<queue>.dlq`). Defaults to true for durable quorum queues.
   */
  deadLetter?: boolean;
  /**
   * Broker delivery limit (`x-delivery-limit`) for durable quorum queues with
   * dead-lettering enabled. Defaults to 3.
   */
  deliveryLimit?: number;
  /**
   * When false (default), failed handler executions send NACK with requeue=false.
   * When true, retries up to the quorum broker delivery limit (or once when
   * `x-delivery-count` is unavailable) before dead-lettering.
   */
  requeueOnError?: boolean;
  registrationTimeoutMs?: number;
  /**
   * When 'background', consume() returns a handle immediately without waiting
   * for broker readiness and keeps recovering across outages until cancelled.
   * Defaults to 'bounded'.
   */
  registrationMode?: ConsumerRegistrationMode;
  /**
   * Optional maximum number of registration attempts before transitioning to
   * terminal `'failed'` state.
   */
  maxRegistrationAttempts?: number;
  validatePayload?: (payload: unknown) => boolean;
}

export interface QueueBindingOptions {
  queue: string;
  routingKeys: string[];
  durable?: boolean;
  queueType?: QueueType;
  deadLetter?: boolean;
  deliveryLimit?: number;
  arguments?: Record<string, string | number>;
}

export interface ConsumerHandle {
  queue: string;
  cancel: () => Promise<void>;
  whenReady: () => Promise<void>;
  getState: () => ConsumerRegistrationState;
}

export interface MessagingConfig {
  url: string | null;
  sanitizedUrl: string | null;
  exchange: string;
  defaultPrefetch: number;
  publishTimeoutMs: number;
  publishAttempts: number;
  publishRetryDelayMs: number;
  reconnectIntervalMs: number;
  heartbeatIntervalSeconds: number;
  maxInFlightPublishes: number;
  shutdownGracePeriodMs: number;
}
