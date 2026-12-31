import { REMINDER_SCHEDULER_DEFAULTS } from './domain/reminder.constants';
import { ReminderConfigurationError } from './domain/reminder.errors';
import { loadReminderSchedulerConfig } from './reminder.config';

describe('loadReminderSchedulerConfig', () => {
  it('loads default values when environment variables are omitted or blank', () => {
    expect(loadReminderSchedulerConfig({})).toEqual({
      enabled: REMINDER_SCHEDULER_DEFAULTS.ENABLED,
      pollIntervalMs: REMINDER_SCHEDULER_DEFAULTS.POLL_INTERVAL_MS,
      batchSize: REMINDER_SCHEDULER_DEFAULTS.BATCH_SIZE,
    });

    expect(
      loadReminderSchedulerConfig({
        REMINDER_SCHEDULER_ENABLED: '   ',
        REMINDER_POLL_INTERVAL_MS: '',
        REMINDER_BATCH_SIZE: '  ',
      }),
    ).toEqual({
      enabled: REMINDER_SCHEDULER_DEFAULTS.ENABLED,
      pollIntervalMs: REMINDER_SCHEDULER_DEFAULTS.POLL_INTERVAL_MS,
      batchSize: REMINDER_SCHEDULER_DEFAULTS.BATCH_SIZE,
    });
  });

  it('parses valid explicit configuration values', () => {
    expect(
      loadReminderSchedulerConfig({
        REMINDER_SCHEDULER_ENABLED: 'FALSE',
        REMINDER_POLL_INTERVAL_MS: '2500',
        REMINDER_BATCH_SIZE: '20',
      }),
    ).toEqual({
      enabled: false,
      pollIntervalMs: 2500,
      batchSize: 20,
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
  });
});
