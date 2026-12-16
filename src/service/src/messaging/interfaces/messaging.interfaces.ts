export interface MessagingEvent<TPayload = unknown> {
  eventId: string;
  eventType: string;
  occurredAt: string;
  payload: TPayload;
}

export interface PublishOptions {
  mandatory?: boolean;
  persistent?: boolean;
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
}

export type MessageHandler<TPayload = unknown> = (
  event: MessagingEvent<TPayload>,
  context: MessageContext,
) => Promise<void> | void;

export interface ConsumeOptions {
  queue: string;
  routingKeys: string[];
  prefetch?: number;
  durable?: boolean;
  /**
   * When false (default), failed handler executions send NACK with requeue=false.
   * When true, only first-delivery messages (!redelivered) are requeued once to
   * prevent infinite requeue loops.
   */
  requeueOnError?: boolean;
  registrationTimeoutMs?: number;
  validatePayload?: (payload: unknown) => boolean;
}

export interface ConsumerHandle {
  queue: string;
  cancel: () => Promise<void>;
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
