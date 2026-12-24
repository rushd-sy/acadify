import { TelegramConfigurationError } from './errors/telegram.errors';
import type { TelegramConfig } from './interfaces/telegram.interfaces';
import { TELEGRAM_DEFAULTS, TELEGRAM_LIMITS } from './telegram.constants';

const BOT_TOKEN_PATTERN = /^\d+:[A-Za-z0-9_-]{20,}$/;
const BOT_TOKEN_IN_URL_PATTERN = /bot\d+:[A-Za-z0-9_-]+/g;
const BOT_USERNAME_PATTERN = /^[A-Za-z0-9_]{5,32}$/;
const WEBHOOK_SECRET_PATTERN = new RegExp(
  `^[A-Za-z0-9_-]{${TELEGRAM_LIMITS.WEBHOOK_SECRET_MIN_LENGTH},${TELEGRAM_LIMITS.WEBHOOK_SECRET_MAX_LENGTH}}$`,
);

export function redactTelegramSecrets(
  input: string,
  secrets: readonly (string | null | undefined)[] = [],
): string {
  let sanitized = input.replace(BOT_TOKEN_IN_URL_PATTERN, 'bot[REDACTED]');

  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      sanitized = sanitized.split(secret).join('[REDACTED]');
    }
  }

  return sanitized;
}

function parseOptionalString(
  env: NodeJS.ProcessEnv,
  name: string,
): string | null {
  const raw = env[name];
  if (raw === undefined) {
    return null;
  }

  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseIntegerEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  defaultValue: number,
  minValue: number,
  maxValue: number,
): number {
  const raw = parseOptionalString(env, name);
  if (raw === null) {
    return defaultValue;
  }

  if (!/^-?\d+$/.test(raw)) {
    throw new TelegramConfigurationError(
      `Environment variable ${name} must be an integer between ${minValue} and ${maxValue}.`,
    );
  }

  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < minValue || parsed > maxValue) {
    throw new TelegramConfigurationError(
      `Environment variable ${name} must be an integer between ${minValue} and ${maxValue}.`,
    );
  }

  return parsed;
}

function parseBotToken(env: NodeJS.ProcessEnv): string | null {
  const token = parseOptionalString(env, 'TELEGRAM_BOT_TOKEN');
  if (token === null) {
    return null;
  }

  if (!BOT_TOKEN_PATTERN.test(token)) {
    throw new TelegramConfigurationError(
      'Environment variable TELEGRAM_BOT_TOKEN has an invalid format.',
    );
  }

  return token;
}

function parseBotUsername(env: NodeJS.ProcessEnv): string | null {
  const raw = parseOptionalString(env, 'TELEGRAM_BOT_USERNAME');
  if (raw === null) {
    return null;
  }

  const normalized = raw.startsWith('@') ? raw.slice(1) : raw;
  if (!BOT_USERNAME_PATTERN.test(normalized)) {
    throw new TelegramConfigurationError(
      'Environment variable TELEGRAM_BOT_USERNAME must be 5-32 alphanumeric or underscore characters.',
    );
  }

  return normalized;
}

function parseWebhookSecret(env: NodeJS.ProcessEnv): string | null {
  const secret = parseOptionalString(env, 'TELEGRAM_WEBHOOK_SECRET');
  if (secret === null) {
    return null;
  }

  if (!WEBHOOK_SECRET_PATTERN.test(secret)) {
    throw new TelegramConfigurationError(
      `Environment variable TELEGRAM_WEBHOOK_SECRET must be ${TELEGRAM_LIMITS.WEBHOOK_SECRET_MIN_LENGTH}-${TELEGRAM_LIMITS.WEBHOOK_SECRET_MAX_LENGTH} characters using only letters, digits, "_" or "-".`,
    );
  }

  return secret;
}

function parseWebhookUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = parseOptionalString(env, 'TELEGRAM_WEBHOOK_URL');
  if (raw === null) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new TelegramConfigurationError(
      'Environment variable TELEGRAM_WEBHOOK_URL must be a valid https:// URL.',
    );
  }

  if (parsed.protocol !== 'https:' || !parsed.hostname) {
    throw new TelegramConfigurationError(
      'Environment variable TELEGRAM_WEBHOOK_URL must use https:// and include a hostname.',
    );
  }

  return parsed.toString();
}

function parseApiBaseUrl(env: NodeJS.ProcessEnv): string {
  const raw = parseOptionalString(env, 'TELEGRAM_API_BASE_URL');
  if (raw === null) {
    return TELEGRAM_DEFAULTS.API_BASE_URL;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new TelegramConfigurationError(
      'Environment variable TELEGRAM_API_BASE_URL must be a valid http:// or https:// URL.',
    );
  }

  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    !parsed.hostname
  ) {
    throw new TelegramConfigurationError(
      'Environment variable TELEGRAM_API_BASE_URL must use http:// or https:// and include a hostname.',
    );
  }

  return raw.replace(/\/+$/, '');
}

export function loadTelegramConfig(
  env: NodeJS.ProcessEnv = process.env,
): TelegramConfig {
  const botToken = parseBotToken(env);
  const botUsername = parseBotUsername(env);
  const webhookSecret = parseWebhookSecret(env);
  const webhookUrl = parseWebhookUrl(env);

  if (webhookUrl !== null) {
    if (botToken === null) {
      throw new TelegramConfigurationError(
        'TELEGRAM_BOT_TOKEN is required when TELEGRAM_WEBHOOK_URL is configured.',
      );
    }
    if (webhookSecret === null) {
      throw new TelegramConfigurationError(
        'TELEGRAM_WEBHOOK_SECRET is required when TELEGRAM_WEBHOOK_URL is configured.',
      );
    }
  }

  return {
    botToken,
    botUsername,
    webhookSecret,
    webhookUrl,
    apiBaseUrl: parseApiBaseUrl(env),
    linkTokenTtlMinutes: parseIntegerEnv(
      env,
      'TELEGRAM_LINK_TOKEN_TTL_MINUTES',
      TELEGRAM_DEFAULTS.LINK_TOKEN_TTL_MINUTES,
      TELEGRAM_LIMITS.LINK_TOKEN_TTL_MIN_MINUTES,
      TELEGRAM_LIMITS.LINK_TOKEN_TTL_MAX_MINUTES,
    ),
    httpTimeoutMs: parseIntegerEnv(
      env,
      'TELEGRAM_HTTP_TIMEOUT_MS',
      TELEGRAM_DEFAULTS.HTTP_TIMEOUT_MS,
      TELEGRAM_LIMITS.HTTP_TIMEOUT_MIN_MS,
      TELEGRAM_LIMITS.HTTP_TIMEOUT_MAX_MS,
    ),
  };
}
