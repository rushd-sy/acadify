import type { ReminderHandler } from '../domain/reminder-handler.interface';
import { ReminderDomain } from '../domain/reminder.domain';
import {
  DuplicateReminderHandlerError,
  InvalidReminderDataError,
} from '../domain/reminder.errors';
import { ReminderHandlerRegistry } from './reminder-handler.registry';

describe('ReminderHandlerRegistry', () => {
  it('registers and retrieves handlers by normalized type', async () => {
    const registry = new ReminderHandlerRegistry();
    const handle = jest.fn<
      Promise<void>,
      [ReminderDomain, { entityId: number }]
    >(async () => Promise.resolve());

    const handler: ReminderHandler<{ entityId: number }> = {
      type: '  sample.reminder  ',
      handle: (reminder, payload) => handle(reminder, payload),
    };

    registry.register(handler);

    const registered = registry.get(' sample.reminder ');
    expect(registered).toBeDefined();

    const reminder = ReminderDomain.createOneTime(
      {
        type: 'sample.reminder',
        scheduledAt: new Date('2026-12-30T09:00:00.000Z'),
        payload: { entityId: 12 },
      },
      1,
    );

    await registered!.handle(reminder, {
      dispatchedAt: new Date('2026-12-30T09:00:01.000Z'),
    });

    expect(handle).toHaveBeenCalledWith(reminder, { entityId: 12 });
  });

  it('rejects duplicate registrations for the same type', () => {
    const registry = new ReminderHandlerRegistry();
    const handler: ReminderHandler = {
      type: 'custom.reminder',
      handle: async () => Promise.resolve(),
    };

    registry.register(handler);

    expect(() =>
      registry.register({
        type: ' custom.reminder ',
        handle: async () => Promise.resolve(),
      }),
    ).toThrow(DuplicateReminderHandlerError);
  });

  it('rejects invalid handler definitions', () => {
    const registry = new ReminderHandlerRegistry();

    expect(() =>
      registry.register({
        type: '   ',
        handle: async () => Promise.resolve(),
      }),
    ).toThrow(InvalidReminderDataError);

    expect(() =>
      registry.register({
        type: 'valid.type',
      } as unknown as ReminderHandler),
    ).toThrow(InvalidReminderDataError);
  });
});
