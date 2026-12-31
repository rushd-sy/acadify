import { ReminderRepository } from '../data/reminder.repository';
import type { ReminderHandler } from '../domain/reminder-handler.interface';
import { ReminderDomain } from '../domain/reminder.domain';
import {
  ReminderHandlerNotFoundError,
  ReminderNotFoundError,
} from '../domain/reminder.errors';
import { ReminderDispatcherService } from './reminder-dispatcher.service';
import { ReminderHandlerRegistry } from './reminder-handler.registry';

describe('ReminderDispatcherService', () => {
  const scheduledAt = new Date('2026-12-30T09:00:00.000Z');
  const dispatchedAt = new Date('2026-12-30T09:00:05.000Z');

  function createHarness() {
    const repositoryMock = {
      findById: jest.fn(),
    };
    const registry = new ReminderHandlerRegistry();
    const dispatcher = new ReminderDispatcherService(
      repositoryMock as unknown as ReminderRepository,
      registry,
    );

    return { repositoryMock, registry, dispatcher };
  }

  it('dispatches a reminder to the handler matching its type', async () => {
    const { registry, dispatcher } = createHarness();
    const sampleHandle = jest.fn().mockResolvedValue(undefined);
    const otherHandle = jest.fn().mockResolvedValue(undefined);

    const sampleHandler: ReminderHandler<{ entityId: number }> = {
      type: 'sample.reminder',
      handle: sampleHandle,
    };
    const otherHandler: ReminderHandler = {
      type: 'other.reminder',
      handle: otherHandle,
    };

    registry.register(sampleHandler);
    registry.register(otherHandler);

    const reminder = ReminderDomain.createOneTime(
      {
        type: 'sample.reminder',
        scheduledAt,
        payload: { entityId: 7 },
      },
      1,
    );

    await dispatcher.dispatch(reminder, { dispatchedAt });

    expect(sampleHandle).toHaveBeenCalledWith(
      reminder,
      { entityId: 7 },
      { dispatchedAt },
    );
    expect(otherHandle).not.toHaveBeenCalled();
  });

  it('throws ReminderHandlerNotFoundError when no handler is registered', async () => {
    const { dispatcher } = createHarness();
    const reminder = ReminderDomain.createOneTime(
      { type: 'unregistered.type', scheduledAt },
      1,
    );

    await expect(dispatcher.dispatch(reminder)).rejects.toBeInstanceOf(
      ReminderHandlerNotFoundError,
    );
  });

  it('propagates handler execution errors', async () => {
    const { registry, dispatcher } = createHarness();
    registry.register({
      type: 'failing.type',
      handle: async () => {
        await Promise.resolve();
        throw new Error('boom');
      },
    });

    const reminder = ReminderDomain.createOneTime(
      { type: 'failing.type', scheduledAt },
      1,
    );

    await expect(dispatcher.dispatch(reminder)).rejects.toThrow('boom');
  });

  it('dispatchById loads the active reminder and dispatches it', async () => {
    const { repositoryMock, registry, dispatcher } = createHarness();
    const handle = jest.fn().mockResolvedValue(undefined);
    registry.register({ type: 'sample.reminder', handle });

    const reminder = ReminderDomain.createOneTime(
      {
        type: 'sample.reminder',
        scheduledAt,
        payload: { entityId: 9 },
      },
      2,
    );
    repositoryMock.findById.mockResolvedValue(reminder);

    await dispatcher.dispatchById(42, { dispatchedAt });

    expect(repositoryMock.findById).toHaveBeenCalledWith(42);
    expect(handle).toHaveBeenCalledWith(
      reminder,
      { entityId: 9 },
      { dispatchedAt },
    );
  });

  it('dispatchById throws ReminderNotFoundError when reminder is missing or archived', async () => {
    const { repositoryMock, dispatcher } = createHarness();
    repositoryMock.findById.mockResolvedValue(null);

    await expect(dispatcher.dispatchById(99)).rejects.toBeInstanceOf(
      ReminderNotFoundError,
    );
  });
});
