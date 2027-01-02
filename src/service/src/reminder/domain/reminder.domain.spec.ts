import {
  REMINDER_SCHEDULER_LIMITS,
  ReminderKind,
  ReminderStatus,
} from './reminder.constants';
import { ReminderDomain } from './reminder.domain';
import { InvalidReminderDataError } from './reminder.errors';

describe('ReminderDomain', () => {
  const scheduledAt = new Date('2026-12-30T09:00:00.000Z');

  it('creates a valid one-time reminder with normalized type and PENDING status', () => {
    const reminder = ReminderDomain.createOneTime(
      {
        type: '  sample.reminder  ',
        scheduledAt,
        payload: { entityId: 42 },
      },
      7,
    );

    expect(reminder.id).toBe(-1);
    expect(reminder.type).toBe('sample.reminder');
    expect(reminder.kind).toBe(ReminderKind.ONE_TIME);
    expect(reminder.status).toBe(ReminderStatus.PENDING);
    expect(reminder.scheduledAt).toEqual(scheduledAt);
    expect(reminder.scheduledAt).not.toBe(scheduledAt);
    expect(reminder.payload).toEqual({ entityId: 42 });
    expect(reminder.attemptCount).toBe(0);
    expect(reminder.processingStartedAt).toBeNull();
    expect(reminder.executedAt).toBeNull();
    expect(reminder.error).toBeNull();
    expect(reminder.createdBy).toBe(7);
    expect(reminder.isOneTime()).toBe(true);
    expect(reminder.isPending()).toBe(true);
  });

  it('evaluates isDue based on status, archivedAt, and scheduledAt', () => {
    const reminder = ReminderDomain.createOneTime(
      { type: 'sample.reminder', scheduledAt },
      1,
    );

    expect(reminder.isDue(new Date('2026-12-30T08:59:59.000Z'))).toBe(false);
    expect(reminder.isDue(new Date('2026-12-30T09:00:00.000Z'))).toBe(true);
    expect(reminder.isDue(new Date('2026-12-30T09:01:00.000Z'))).toBe(true);

    const completed = ReminderDomain.fromPersistence({
      id: 2,
      type: 'sample.reminder',
      kind: ReminderKind.ONE_TIME,
      status: ReminderStatus.COMPLETED,
      scheduledAt,
      payload: null,
      attemptCount: 1,
      processingStartedAt: scheduledAt,
      executedAt: scheduledAt,
      error: null,
      createdBy: 1,
      createdAt: scheduledAt,
    });
    expect(completed.isDue(new Date('2026-12-30T09:01:00.000Z'))).toBe(false);
  });

  it('rejects negative or non-integer attemptCount in fromPersistence', () => {
    expect(() =>
      ReminderDomain.fromPersistence({
        id: 2,
        type: 'sample.reminder',
        kind: ReminderKind.ONE_TIME,
        status: ReminderStatus.PENDING,
        scheduledAt,
        payload: null,
        attemptCount: -1,
        processingStartedAt: null,
        executedAt: null,
        error: null,
        createdBy: 1,
        createdAt: scheduledAt,
      }),
    ).toThrow(InvalidReminderDataError);

    expect(() =>
      ReminderDomain.fromPersistence({
        id: 2,
        type: 'sample.reminder',
        kind: ReminderKind.ONE_TIME,
        status: ReminderStatus.PENDING,
        scheduledAt,
        payload: null,
        attemptCount: 1.5,
        processingStartedAt: null,
        executedAt: null,
        error: null,
        createdBy: 1,
        createdAt: scheduledAt,
      }),
    ).toThrow(InvalidReminderDataError);
  });

  it('normalizes and truncates error messages safely', () => {
    expect(ReminderDomain.normalizeError('   ')).toBe(
      'Unknown reminder execution error.',
    );
    expect(ReminderDomain.normalizeError('  handler failed  ')).toBe(
      'handler failed',
    );
    const longMessage = 'x'.repeat(
      REMINDER_SCHEDULER_LIMITS.MAX_ERROR_LENGTH + 50,
    );
    expect(ReminderDomain.normalizeError(longMessage)).toHaveLength(
      REMINDER_SCHEDULER_LIMITS.MAX_ERROR_LENGTH,
    );
  });

  it('normalizes omitted payload to null', () => {
    const reminder = ReminderDomain.createOneTime(
      {
        type: 'generic.reminder',
        scheduledAt,
      },
      1,
    );

    expect(reminder.payload).toBeNull();
  });

  it('rejects empty type, invalid scheduledAt, non-object payload, and invalid createdBy', () => {
    expect(() =>
      ReminderDomain.createOneTime({ type: '   ', scheduledAt }, 1),
    ).toThrow(InvalidReminderDataError);

    expect(() =>
      ReminderDomain.createOneTime(
        { type: 'test', scheduledAt: new Date('invalid') },
        1,
      ),
    ).toThrow(InvalidReminderDataError);

    expect(() =>
      ReminderDomain.createOneTime(
        {
          type: 'test',
          scheduledAt,
          payload: ['not-an-object'] as unknown as Record<string, unknown>,
        },
        1,
      ),
    ).toThrow(InvalidReminderDataError);

    expect(() =>
      ReminderDomain.createOneTime({ type: 'test', scheduledAt }, 0),
    ).toThrow(InvalidReminderDataError);
  });

  it('rejects unknown kind values', () => {
    expect(() =>
      ReminderDomain.create(
        {
          type: 'test',
          kind: 'INVALID_KIND' as ReminderKind,
          scheduledAt,
        },
        1,
      ),
    ).toThrow(InvalidReminderDataError);
  });
});
