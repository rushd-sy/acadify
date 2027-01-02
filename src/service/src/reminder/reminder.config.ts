import {
  REMINDER_SCHEDULER_DEFAULTS,
  REMINDER_SCHEDULER_LIMITS,
} from './domain/reminder.constants';
import { ReminderConfigurationError } from './domain/reminder.errors';

export interface ReminderSchedulerConfig {
  enabled: boolean;
  pollIntervalMs: number;
  batchSize: number;
  processingTimeoutMs: number;
  maxAttempts: number;
}

function parseBooleanEnv(
  env: NodeJS.ProcessEnv,
  name: string,
  defaultValue: boolean,
): boolean {
  const raw = env[name];
  if (raw === undefined) {
    return defaultValue;
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === '') {
    return defaultValue;
  }
  if (normalized === 'true') {
    return true;
  }
  if (normalized === 'false') {
    return false;
  }

  throw new ReminderConfigurationError(
    `Environment variable ${name} must be "true" or "false".`,
  );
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
  if (trimmed === '') {
    return defaultValue;
  }

  if (!/^-?\d+$/.test(trimmed)) {
    throw new ReminderConfigurationError(
      `Environment variable ${name} must be an integer between ${minValue} and ${maxValue}.`,
    );
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < minValue || parsed > maxValue) {
    throw new ReminderConfigurationError(
      `Environment variable ${name} must be an integer between ${minValue} and ${maxValue}.`,
    );
  }

  return parsed;
}

export function loadReminderSchedulerConfig(
  env: NodeJS.ProcessEnv = process.env,
): ReminderSchedulerConfig {
  return {
    enabled: parseBooleanEnv(
      env,
      'REMINDER_SCHEDULER_ENABLED',
      REMINDER_SCHEDULER_DEFAULTS.ENABLED,
    ),
    pollIntervalMs: parseIntegerEnv(
      env,
      'REMINDER_POLL_INTERVAL_MS',
      REMINDER_SCHEDULER_DEFAULTS.POLL_INTERVAL_MS,
      REMINDER_SCHEDULER_LIMITS.POLL_INTERVAL_MIN_MS,
      REMINDER_SCHEDULER_LIMITS.MAX_NODE_TIMER_MS,
    ),
    batchSize: parseIntegerEnv(
      env,
      'REMINDER_BATCH_SIZE',
      REMINDER_SCHEDULER_DEFAULTS.BATCH_SIZE,
      REMINDER_SCHEDULER_LIMITS.BATCH_SIZE_MIN,
      REMINDER_SCHEDULER_LIMITS.BATCH_SIZE_MAX,
    ),
    processingTimeoutMs: parseIntegerEnv(
      env,
      'REMINDER_PROCESSING_TIMEOUT_MS',
      REMINDER_SCHEDULER_DEFAULTS.PROCESSING_TIMEOUT_MS,
      REMINDER_SCHEDULER_LIMITS.PROCESSING_TIMEOUT_MIN_MS,
      REMINDER_SCHEDULER_LIMITS.MAX_NODE_TIMER_MS,
    ),
    maxAttempts: parseIntegerEnv(
      env,
      'REMINDER_MAX_ATTEMPTS',
      REMINDER_SCHEDULER_DEFAULTS.MAX_ATTEMPTS,
      REMINDER_SCHEDULER_LIMITS.MAX_ATTEMPTS_MIN,
      REMINDER_SCHEDULER_LIMITS.MAX_ATTEMPTS_MAX,
    ),
  };
}
