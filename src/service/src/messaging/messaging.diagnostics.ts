import type { Logger } from '@nestjs/common';
import type { MessagingConfig } from './interfaces/messaging.interfaces';
import { MESSAGING_DEFAULTS } from './messaging.constants';

export type MessagingErrorCategory =
  | 'aborted'
  | 'auth_failed'
  | 'broker_error'
  | 'channel_closed'
  | 'connection_closed'
  | 'connection_refused'
  | 'connection_reset'
  | 'disconnected'
  | 'dns_lookup_failed'
  | 'network_unreachable'
  | 'non_error_thrown'
  | 'not_found'
  | 'precondition_failed'
  | 'publish_nack'
  | 'publish_outcome_unknown'
  | 'resource_locked'
  | 'serialization_error'
  | 'timeout'
  | 'tls_error'
  | 'unexpected_error'
  | 'unroutable';

export interface SafeErrorDiagnostic {
  category: MessagingErrorCategory;
  code?: string;
}

const DEFAULT_AMQP_PORTS: Record<string, string> = {
  'amqp:': '5672',
  'amqps:': '5671',
};

const RECOGNIZED_STRING_ERROR_CODES = new Set<string>([
  'ABORT_ERR',
  'CERT_HAS_EXPIRED',
  'CERT_NOT_YET_VALID',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'EACCES',
  'EADDRINUSE',
  'EAI_AGAIN',
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'ERR_TLS_HANDSHAKE_TIMEOUT',
  'ESOCKETTIMEDOUT',
  'ETIMEDOUT',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
]);

const AMQP_REPLY_TEXT_BY_CODE: Readonly<Record<number, string>> = {
  311: 'CONTENT_TOO_LARGE',
  312: 'NO_ROUTE',
  313: 'NO_CONSUMERS',
  320: 'CONNECTION_FORCED',
  402: 'INVALID_PATH',
  403: 'ACCESS_REFUSED',
  404: 'NOT_FOUND',
  405: 'RESOURCE_LOCKED',
  406: 'PRECONDITION_FAILED',
  501: 'FRAME_ERROR',
  502: 'SYNTAX_ERROR',
  503: 'COMMAND_INVALID',
  504: 'CHANNEL_ERROR',
  505: 'UNEXPECTED_FRAME',
  506: 'RESOURCE_ERROR',
  530: 'NOT_ALLOWED',
  540: 'NOT_IMPLEMENTED',
  541: 'INTERNAL_ERROR',
};

const RECOGNIZED_MESSAGING_ERROR_NAMES = new Set<string>([
  'MessagingError',
  'MessagingConfigurationError',
  'MessagingValidationError',
  'MessagingConnectionError',
  'MessagingSerializationError',
  'MessagingTimeoutError',
  'MessagingUnroutableError',
  'MessagingPublishError',
  'MessagingPublishOutcomeUnknownError',
  'MessagingConsumerRegistrationError',
]);

export function normalizeAmqpReplyCode(replyCode: unknown): number {
  if (
    typeof replyCode === 'number' &&
    Number.isInteger(replyCode) &&
    replyCode >= 100 &&
    replyCode <= 999
  ) {
    return replyCode;
  }
  return 312;
}

export function isRecognizedAmqpReplyCode(replyCode: number): boolean {
  return Object.hasOwn(AMQP_REPLY_TEXT_BY_CODE, replyCode);
}

export function getSafeAmqpReplyText(replyCode: number): string {
  return AMQP_REPLY_TEXT_BY_CODE[replyCode] ?? 'BROKER_RETURNED';
}

export function formatAmqpReplyMetadata(replyCode: number): string {
  const safeReplyText = getSafeAmqpReplyText(replyCode);
  if (isRecognizedAmqpReplyCode(replyCode)) {
    return `replyCode=${replyCode}, replyText="${safeReplyText}"`;
  }
  return `category=broker_returned, replyText="${safeReplyText}"`;
}

export function formatConfiguredEndpoint(
  source:
    | Pick<MessagingConfig, 'url' | 'sanitizedUrl'>
    | string
    | null
    | undefined,
): string {
  const rawUrl =
    typeof source === 'object' && source !== null
      ? (source.sanitizedUrl ?? source.url)
      : source;
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    return 'unconfigured';
  }

  try {
    const parsed = new URL(rawUrl.trim());
    if (!parsed.hostname) {
      return 'endpoint=unavailable';
    }
    const protocol =
      parsed.protocol === 'amqp:' || parsed.protocol === 'amqps:'
        ? parsed.protocol.slice(0, -1)
        : 'unknown';
    const port = parsed.port || DEFAULT_AMQP_PORTS[parsed.protocol] || '';
    return port
      ? `protocol=${protocol} host=${parsed.hostname} port=${port}`
      : `protocol=${protocol} host=${parsed.hostname}`;
  } catch {
    return 'endpoint=unavailable';
  }
}

export function sanitizeAmqpUrl(rawUrl: string): string {
  if (typeof rawUrl !== 'string') {
    return '[redacted-url]';
  }

  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname) {
      return sanitizeErrorMessage(rawUrl);
    }
    const port = parsed.port || DEFAULT_AMQP_PORTS[parsed.protocol] || '';
    return `${parsed.protocol}//${parsed.hostname}${port ? `:${port}` : ''}`;
  } catch {
    return sanitizeErrorMessage(rawUrl);
  }
}

export function sanitizeErrorMessage(message: string): string {
  if (typeof message !== 'string') {
    return '[redacted-value]';
  }

  let sanitized = message.replace(/\r?\n\s+at\s+[\s\S]*$/g, '');
  sanitized = sanitized.replace(/[\r\n]+/g, ' ').trim();

  sanitized = sanitized.replace(
    /[a-z][a-z0-9+.-]*:\/\/\S+/gi,
    '[redacted-url]',
  );
  sanitized = sanitized.replace(/\/\/[^\s]*@\S+/g, '[redacted-url]');
  sanitized = sanitized.replace(
    /[^\s@]*:[^\s@]*@\S+/g,
    '[redacted-credentials]',
  );
  sanitized = sanitized.replace(
    /\S+@[^\s/:]+:\d+(?:\/\S*)?|\S+@[^\s/]+\/\S*/g,
    '[redacted-credentials]',
  );
  sanitized = sanitized.replace(/\?[^\s&=]+=[^\s]*/g, '[redacted-query]');
  sanitized = sanitized.replace(
    /\b(vhost|virtual\s+host)\s+(['"]?)[^\s'",;)]+\2/gi,
    '$1 [redacted]',
  );

  return sanitized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function extractAllowlistedErrorCode(err: unknown): string | undefined {
  if (!isRecord(err)) {
    return undefined;
  }

  const replyCode = err.replyCode;
  if (
    typeof replyCode === 'number' &&
    Number.isInteger(replyCode) &&
    Object.prototype.hasOwnProperty.call(AMQP_REPLY_TEXT_BY_CODE, replyCode)
  ) {
    return String(replyCode);
  }

  const rawCode = err.code;
  if (
    typeof rawCode === 'number' &&
    Number.isInteger(rawCode) &&
    Object.prototype.hasOwnProperty.call(AMQP_REPLY_TEXT_BY_CODE, rawCode)
  ) {
    return String(rawCode);
  }

  if (typeof rawCode === 'string') {
    const normalized = rawCode.trim().toUpperCase();
    if (RECOGNIZED_STRING_ERROR_CODES.has(normalized)) {
      return normalized;
    }
  }

  return undefined;
}

export function classifySafeError(err: unknown): SafeErrorDiagnostic {
  const code = extractAllowlistedErrorCode(err);

  if (!(err instanceof Error)) {
    return code
      ? { category: 'non_error_thrown', code }
      : { category: 'non_error_thrown' };
  }

  const rawMessage = typeof err.message === 'string' ? err.message : '';
  const errName = typeof err.name === 'string' ? err.name : '';

  let category: MessagingErrorCategory = 'unexpected_error';

  if (errName === 'MessagingUnroutableError') {
    category = 'unroutable';
  } else if (errName === 'MessagingPublishOutcomeUnknownError') {
    category = 'publish_outcome_unknown';
  } else if (errName === 'MessagingTimeoutError') {
    category = 'timeout';
  } else if (errName === 'MessagingSerializationError') {
    category = 'serialization_error';
  } else if (
    code === 'ABORT_ERR' ||
    errName === 'AbortError' ||
    /\babort(?:ed)?\b/i.test(rawMessage)
  ) {
    category = 'aborted';
  } else if (
    code === '403' ||
    /\b(?:access[_ -]?refused|login was refused|authentication|unauthorized)\b/i.test(
      rawMessage,
    )
  ) {
    category = 'auth_failed';
  } else if (
    code === '404' ||
    /\b(?:not[_ -]?found|no (?:queue|exchange))\b/i.test(rawMessage)
  ) {
    category = 'not_found';
  } else if (code === '405' || /\bresource[_ -]?locked\b/i.test(rawMessage)) {
    category = 'resource_locked';
  } else if (
    code === '406' ||
    /\bprecondition[_ -]?failed\b/i.test(rawMessage)
  ) {
    category = 'precondition_failed';
  } else if (code === 'ECONNREFUSED' || /\beconnrefused\b/i.test(rawMessage)) {
    category = 'connection_refused';
  } else if (
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    /\b(?:enotfound|eai_again|getaddrinfo)\b/i.test(rawMessage)
  ) {
    category = 'dns_lookup_failed';
  } else if (code === 'EHOSTUNREACH' || code === 'ENETUNREACH') {
    category = 'network_unreachable';
  } else if (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    /\b(?:econnreset|epipe|socket hang up)\b/i.test(rawMessage)
  ) {
    category = 'connection_reset';
  } else if (
    code === 'ETIMEDOUT' ||
    code === 'ESOCKETTIMEDOUT' ||
    errName === 'TimeoutError' ||
    /\btimed?\s*out\b/i.test(rawMessage)
  ) {
    category = 'timeout';
  } else if (
    (code !== undefined &&
      (code.startsWith('ERR_TLS_') ||
        code.startsWith('CERT_') ||
        code.includes('SELF_SIGNED') ||
        code.includes('LEAF_SIGNATURE'))) ||
    /\b(?:tls|ssl|certificate)\b/i.test(rawMessage)
  ) {
    category = 'tls_error';
  } else if (
    errName === 'IllegalOperationError' ||
    /channel\s*(?:is\s*)?closed|illegaloperationerror/i.test(rawMessage)
  ) {
    category = 'channel_closed';
  } else if (
    /connection\s*(?:is\s*)?closed|unexpected close|frame/i.test(rawMessage)
  ) {
    category = 'connection_closed';
  } else if (/\bnack\b|\brejected\b/i.test(rawMessage)) {
    category = 'publish_nack';
  } else if (
    err instanceof SyntaxError ||
    /\b(?:json|circular|serialize)\b/i.test(rawMessage)
  ) {
    category = 'serialization_error';
  } else if (code !== undefined && /^\d{3}$/.test(code)) {
    category = 'broker_error';
  }

  return code ? { category, code } : { category };
}

export function formatSafeErrorSummary(err: unknown): string {
  const { category, code } = classifySafeError(err);
  const parts: string[] = [];

  if (err instanceof Error && RECOGNIZED_MESSAGING_ERROR_NAMES.has(err.name)) {
    parts.push(`error=${err.name}`);
  }

  parts.push(`category=${category}`);
  if (code) {
    parts.push(`code=${code}`);
  }

  return parts.join(', ');
}

const TERMINAL_SETUP_AMQP_CODES = new Set<string>([
  '402',
  '403',
  '406',
  '502',
  '503',
  '530',
  '540',
]);

export function isTerminalConsumerSetupError(err: unknown): boolean {
  if (
    err instanceof Error &&
    (err.name === 'MessagingConfigurationError' ||
      err.name === 'MessagingValidationError')
  ) {
    return true;
  }

  const { category, code } = classifySafeError(err);
  if (code !== undefined && TERMINAL_SETUP_AMQP_CODES.has(code)) {
    return true;
  }

  if (category === 'auth_failed' || category === 'precondition_failed') {
    return true;
  }

  if (
    err instanceof Error &&
    typeof err.message === 'string' &&
    /\b(?:inequivalent arg|not[_ -]?allowed|invalid[_ -]?path|permission|refusing to adopt)\b/i.test(
      err.message,
    )
  ) {
    return true;
  }

  return false;
}

export function isTerminalConnectionAuthError(err: unknown): boolean {
  if (err instanceof Error && err.name === 'MessagingConfigurationError') {
    return true;
  }

  const { category, code } = classifySafeError(err);
  if (
    category === 'auth_failed' ||
    code === '402' ||
    code === '403' ||
    code === '530'
  ) {
    return true;
  }

  if (err instanceof Error && typeof err.message === 'string') {
    if (
      /(?:handshake terminated by server:\s*(?:402|403|530)|\b(?:access[_ -]?refused|not[_ -]?allowed|invalid[_ -]?path|login was refused|authentication|unauthorized)\b)/i.test(
        err.message,
      ) &&
      !/\bECONNREFUSED\b/i.test(err.message)
    ) {
      return true;
    }
  }

  return false;
}

export function isReservedDlqQueueName(queue: string): boolean {
  return queue.toLowerCase().endsWith(MESSAGING_DEFAULTS.DLQ_SUFFIX);
}

export function deriveDlqQueueName(queue: string): string {
  return `${queue}${MESSAGING_DEFAULTS.DLQ_SUFFIX}`;
}

export function logSafeDiagnostic(
  logger: Logger,
  level: 'log' | 'warn' | 'error' | 'debug',
  message: string,
  options?: {
    config?: Pick<MessagingConfig, 'url' | 'sanitizedUrl'>;
    err?: unknown;
  },
): void {
  const details: string[] = [];

  if (options?.config !== undefined) {
    details.push(formatConfiguredEndpoint(options.config));
  }

  if (options?.err !== undefined) {
    details.push(formatSafeErrorSummary(options.err));
  }

  const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
  logger[level](`${message}${suffix}`);
}
