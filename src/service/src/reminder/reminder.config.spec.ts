import { REMINDER_SCHEDULER_DEFAULTS } from './domain/reminder.constants';
import { ReminderConfigurationError } from './domain/reminder.errors';
import { loadReminderSchedulerConfig } from './reminder.config';

describe('loadReminderSchedulerConfig', () => {
  it('loads default values when environment variables are omitted or blank', () => {
    expect(loadReminderSchedulerConfig({})).toEqual({
      enabled: REMINDER_SCHEDULER_DEFAULTS.ENABLED,
      pollIntervalMs: REMINDER_SCHEDULER_DEFAULTS.POLL_INTERVAL_MS,
      batchSize: REMINDER_SCHEDULER_DEFAULTS.BATCH_SIZE,
      processingTimeoutMs: REMINDER_SCHEDULER_DEFAULTS.PROCESSING_TIMEOUT_MS,
      maxAttempts: REMINDER_SCHEDULER_DEFAULTS.MAX_ATTEMPTS,
    });

    expect(
      loadReminderSchedulerConfig({
        REMINDER_SCHEDULER_ENABLED: '   ',
        REMINDER_POLL_INTERVAL_MS: '',
        REMINDER_BATCH_SIZE: '  ',
        REMINDER_PROCESSING_TIMEOUT_MS: '',
        REMINDER_MAX_ATTEMPTS: '  ',
      }),
    ).toEqual({
      enabled: REMINDER_SCHEDULER_DEFAULTS.ENABLED,
      pollIntervalMs: REMINDER_SCHEDULER_DEFAULTS.POLL_INTERVAL_MS,
      batchSize: REMINDER_SCHEDULER_DEFAULTS.BATCH_SIZE,
      processingTimeoutMs: REMINDER_SCHEDULER_DEFAULTS.PROCESSING_TIMEOUT_MS,
      maxAttempts: REMINDER_SCHEDULER_DEFAULTS.MAX_ATTEMPTS,
    });
  });

  it('parses valid explicit configuration values', () => {
    expect(
      loadReminderSchedulerConfig({
        REMINDER_SCHEDULER_ENABLED: 'FALSE',
        REMINDER_POLL_INTERVAL_MS: '2500',
        REMINDER_BATCH_SIZE: '20',
        REMINDER_PROCESSING_TIMEOUT_MS: '60000',
        REMINDER_MAX_ATTEMPTS: '5',
      }),
    ).toEqual({
      enabled: false,
      pollIntervalMs: 2500,
      batchSize: 20,
      processingTimeoutMs: 60000,
      maxAttempts: 5,
    });
  });

  it('throws ReminderConfigurationError on invalid values', () => {
    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_SCHEDULER_ENABLED: 'yes' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_POLL_INTERVAL_MS: '50' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_POLL_INTERVAL_MS: 'abc' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_BATCH_SIZE: '0' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_BATCH_SIZE: '501' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_PROCESSING_TIMEOUT_MS: '500' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_PROCESSING_TIMEOUT_MS: 'abc' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_MAX_ATTEMPTS: '0' }),
    ).toThrow(ReminderConfigurationError);

    expect(() =>
      loadReminderSchedulerConfig({ REMINDER_MAX_ATTEMPTS: '21' }),
    ).toThrow(ReminderConfigurationError);
  });
});
