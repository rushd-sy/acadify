import { ReminderKind } from './reminder.constants';
import { ReminderDomain } from './reminder.domain';
import { InvalidReminderDataError } from './reminder.errors';

describe('ReminderDomain', () => {
  const scheduledAt = new Date('2026-12-30T09:00:00.000Z');

  it('creates a valid one-time reminder with normalized type', () => {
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
    expect(reminder.scheduledAt).toEqual(scheduledAt);
    expect(reminder.scheduledAt).not.toBe(scheduledAt);
    expect(reminder.payload).toEqual({ entityId: 42 });
    expect(reminder.createdBy).toBe(7);
    expect(reminder.isOneTime()).toBe(true);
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
