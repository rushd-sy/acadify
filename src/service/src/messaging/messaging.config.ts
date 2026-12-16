import { MessagingConfigurationError } from './errors/messaging.errors';
import type { MessagingConfig } from './interfaces/messaging.interfaces';
import { MESSAGING_DEFAULTS, MESSAGING_LIMITS } from './messaging.constants';

export type MessagingErrorConstructor = new (message: string) => Error;

export function sanitizeAmqpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.username || parsed.password) {
      parsed.username = '***';
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return sanitizeErrorMessage(rawUrl);
  }
}

export function sanitizeErrorMessage(message: string): string {
  return message.replace(
    /(amqps?:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi,
    '$1***:***@',
  );
}

export function assertIntegerRange(
  value: unknown,
  label: string,
  minValue: number,
  maxValue: number,
  ErrorClass: MessagingErrorConstructor,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isSafeInteger(value) ||
    value < minValue ||
    value > maxValue
  ) {
    throw new ErrorClass(
      `${label} must be a safe integer between ${minValue} and ${maxValue} (received ${String(value)})`,
    );
  }

  return value;
}

export function assertAmqpShortString(
  value: unknown,
  label: string,
  ErrorClass: MessagingErrorConstructor,
  options?: { trim?: boolean },
): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ErrorClass(`${label} must be a non-empty string`);
  }

  const trim = options?.trim ?? true;
  const normalized = trim ? value.trim() : value;
  const byteLength = Buffer.byteLength(normalized, 'utf8');
  if (byteLength > MESSAGING_LIMITS.AMQP_SHORTSTR_MAX_BYTES) {
    throw new ErrorClass(
      `${label} exceeds AMQP short-string limit of ${MESSAGING_LIMITS.AMQP_SHORTSTR_MAX_BYTES} UTF-8 bytes (received ${byteLength} bytes)`,
    );
  }

  return normalized;
}

function parseIntegerEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  defaultValue: number,
  minValue: number,
  maxValue: number,
): number {
  const raw = env[name];
  if (raw === undefined) {
    return defaultValue;
  }

  const trimmed = raw.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new MessagingConfigurationError(
      `Environment variable ${name} must be a safe integer between ${minValue} and ${maxValue} (received "${trimmed}")`,
    );
  }

  const parsed = Number(trimmed);
  return assertIntegerRange(
    parsed,
    `Environment variable ${name}`,
    minValue,
    maxValue,
    MessagingConfigurationError,
  );
}

function parseExchangeEnv(env: NodeJS.ProcessEnv): string {
  const raw = env.RABBITMQ_EXCHANGE;
  if (raw === undefined) {
    return MESSAGING_DEFAULTS.EXCHANGE_NAME;
  }

  return assertAmqpShortString(
    raw,
    'Environment variable RABBITMQ_EXCHANGE',
    MessagingConfigurationError,
    { trim: true },
  );
}

function parseRabbitMqUrl(env: NodeJS.ProcessEnv): {
  url: string | null;
  sanitizedUrl: string | null;
} {
  const raw = env.RABBITMQ_URL;
  if (raw === undefined) {
    return { url: null, sanitizedUrl: null };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    throw new MessagingConfigurationError(
      'Environment variable RABBITMQ_URL cannot be empty when set',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new MessagingConfigurationError(
      'Environment variable RABBITMQ_URL must be a valid amqp:// or amqps:// URL',
    );
  }

  if (parsed.protocol !== 'amqp:' && parsed.protocol !== 'amqps:') {
    throw new MessagingConfigurationError(
      `Environment variable RABBITMQ_URL must use amqp:// or amqps:// protocol (received "${parsed.protocol}")`,
    );
  }

  if (!parsed.hostname) {
    throw new MessagingConfigurationError(
      'Environment variable RABBITMQ_URL must include a hostname',
    );
  }

  return {
    url: trimmed,
    sanitizedUrl: sanitizeAmqpUrl(trimmed),
  };
}

export function loadMessagingConfig(
  env: NodeJS.ProcessEnv = process.env,
): MessagingConfig {
  const { url, sanitizedUrl } = parseRabbitMqUrl(env);

  return {
    url,
    sanitizedUrl,
    exchange: parseExchangeEnv(env),
    defaultPrefetch: parseIntegerEnv(
      env,
      'RABBITMQ_PREFETCH',
      MESSAGING_DEFAULTS.PREFETCH,
      MESSAGING_LIMITS.PREFETCH_MIN,
      MESSAGING_LIMITS.PREFETCH_MAX,
    ),
    publishTimeoutMs: parseIntegerEnv(
      env,
      'RABBITMQ_PUBLISH_TIMEOUT_MS',
      MESSAGING_DEFAULTS.PUBLISH_TIMEOUT_MS,
      MESSAGING_LIMITS.PUBLISH_TIMEOUT_MIN_MS,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
    ),
    publishAttempts: parseIntegerEnv(
      env,
      'RABBITMQ_PUBLISH_ATTEMPTS',
      MESSAGING_DEFAULTS.PUBLISH_ATTEMPTS,
      MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MIN,
      MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MAX,
    ),
    publishRetryDelayMs: parseIntegerEnv(
      env,
      'RABBITMQ_PUBLISH_RETRY_DELAY_MS',
      MESSAGING_DEFAULTS.PUBLISH_RETRY_DELAY_MS,
      MESSAGING_LIMITS.PUBLISH_RETRY_DELAY_MIN_MS,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
    ),
    reconnectIntervalMs: parseIntegerEnv(
      env,
      'RABBITMQ_RECONNECT_INTERVAL_MS',
      MESSAGING_DEFAULTS.RECONNECT_INTERVAL_MS,
      MESSAGING_LIMITS.RECONNECT_INTERVAL_MIN_MS,
      MESSAGING_LIMITS.MAX_NODE_TIMER_MS,
    ),
    heartbeatIntervalSeconds: MESSAGING_DEFAULTS.HEARTBEAT_INTERVAL_SECONDS,
    maxInFlightPublishes: MESSAGING_DEFAULTS.MAX_IN_FLIGHT_PUBLISHES,
    shutdownGracePeriodMs: MESSAGING_DEFAULTS.SHUTDOWN_GRACE_PERIOD_MS,
  };
}
