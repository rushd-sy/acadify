import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../prisma/prisma.service';
import { ReminderRepository } from '../data/reminder.repository';
import {
  REMINDER_SCHEDULER_CONFIG_TOKEN,
  REMINDER_SYSTEM_ACTOR_ID,
  ReminderKind,
  ReminderStatus,
} from '../domain/reminder.constants';
import { ReminderDomain } from '../domain/reminder.domain';
import { ReminderHandlerNotFoundError } from '../domain/reminder.errors';
import { ReminderModule } from '../reminder.module';
import type { ReminderSchedulerConfig } from '../reminder.config';
import type { ReminderHandlerContext } from '../domain/reminder-handler.interface';
import { ReminderDispatcherService } from './reminder-dispatcher.service';
import { ReminderHandlerRegistry } from './reminder-handler.registry';
import { ReminderSchedulerService } from './reminder-scheduler.service';

describe('ReminderSchedulerService', () => {
  const scheduledAt = new Date('2026-12-30T09:00:00.000Z');
  const dueAt = new Date('2026-12-30T09:01:00.000Z');

  function makePersistedReminder(
    overrides: Partial<{
      id: number;
      type: string;
      status: ReminderStatus;
      scheduledAt: Date;
      payload: Record<string, unknown> | null;
      attemptCount: number;
      processingStartedAt: Date | null;
      executedAt: Date | null;
      error: string | null;
      createdBy: number;
    }> = {},
  ): ReminderDomain {
    return ReminderDomain.fromPersistence({
      id: overrides.id ?? 10,
      type: overrides.type ?? 'sample.reminder',
      kind: ReminderKind.ONE_TIME,
      status: overrides.status ?? ReminderStatus.PENDING,
      scheduledAt: overrides.scheduledAt ?? scheduledAt,
      payload:
        overrides.payload !== undefined ? overrides.payload : { examId: 1 },
      attemptCount: overrides.attemptCount ?? 0,
      processingStartedAt: overrides.processingStartedAt ?? null,
      executedAt: overrides.executedAt ?? null,
      error: overrides.error ?? null,
      createdBy: overrides.createdBy ?? 7,
      createdAt: new Date('2026-12-30T08:00:00.000Z'),
    });
  }

  function createHarness(
    configOverrides: Partial<ReminderSchedulerConfig> = {},
  ) {
    const config: ReminderSchedulerConfig = {
      enabled: true,
      pollIntervalMs: 1000,
      batchSize: 50,
      processingTimeoutMs: 300_000,
      maxAttempts: 3,
      ...configOverrides,
    };

    const repositoryMock = {
      create: jest.fn<Promise<ReminderDomain>, [ReminderDomain]>(),
      claimDueOneTimeReminders: jest.fn<
        Promise<ReminderDomain[]>,
        [Date, number, number, number?, number?]
      >(),
      markCompleted: jest.fn<
        Promise<ReminderDomain | null>,
        [number, number, Date?]
      >(),
      markForRetry: jest.fn<
        Promise<ReminderDomain | null>,
        [number, string, number]
      >(),
      markFailed: jest.fn<
        Promise<ReminderDomain | null>,
        [number, string, number, Date?]
      >(),
    };

    const registry = new ReminderHandlerRegistry();
    const dispatcher = new ReminderDispatcherService(
      repositoryMock as unknown as ReminderRepository,
      registry,
    );

    const scheduler = new ReminderSchedulerService(
      config,
      repositoryMock as unknown as ReminderRepository,
      dispatcher,
    );

    return { config, repositoryMock, registry, dispatcher, scheduler };
  }

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('schedules a one-time reminder and logs scheduling', async () => {
    const { repositoryMock, scheduler } = createHarness();
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const saved = makePersistedReminder({ id: 25 });
    repositoryMock.create.mockResolvedValue(saved);

    const result = await scheduler.scheduleOneTime(
      {
        type: '  sample.reminder  ',
        scheduledAt,
        payload: { examId: 1 },
      },
      7,
    );

    expect(repositoryMock.create).toHaveBeenCalledTimes(1);
    const createdArg = repositoryMock.create.mock.calls[0][0];
    expect(createdArg.type).toBe('sample.reminder');
    expect(createdArg.kind).toBe(ReminderKind.ONE_TIME);
    expect(createdArg.status).toBe(ReminderStatus.PENDING);
    expect(createdArg.scheduledAt).toEqual(scheduledAt);
    expect(createdArg.createdBy).toBe(7);
    expect(result).toBe(saved);
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Scheduled one-time reminder id=25'),
    );
  });

  it('triggers due reminders, executes matching handlers, marks COMPLETED, and logs executions', async () => {
    const { repositoryMock, registry, scheduler } = createHarness({
      batchSize: 25,
    });
    const logSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);

    const handlerMock = jest
      .fn<
        Promise<void>,
        [ReminderDomain, { examId: number }, ReminderHandlerContext]
      >()
      .mockResolvedValue(undefined);
    registry.register({
      type: 'sample.reminder',
      handle: handlerMock,
    });

    const claimed = makePersistedReminder({
      id: 10,
      status: ReminderStatus.PROCESSING,
      attemptCount: 1,
      processingStartedAt: dueAt,
    });
    repositoryMock.claimDueOneTimeReminders.mockResolvedValue([claimed]);
    repositoryMock.markCompleted.mockResolvedValue(
      makePersistedReminder({
        id: 10,
        status: ReminderStatus.COMPLETED,
        attemptCount: 1,
        processingStartedAt: dueAt,
        executedAt: dueAt,
      }),
    );

    const summary = await scheduler.triggerDueReminders(dueAt);

    expect(repositoryMock.claimDueOneTimeReminders).toHaveBeenCalledWith(
      dueAt,
      25,
      REMINDER_SYSTEM_ACTOR_ID,
      300_000,
      3,
    );
    expect(handlerMock).toHaveBeenCalledTimes(1);
    expect(handlerMock.mock.calls[0][0]).toBe(claimed);
    expect(handlerMock.mock.calls[0][1]).toEqual({ examId: 1 });
    expect(handlerMock.mock.calls[0][2].dispatchedAt).toBeInstanceOf(Date);
    expect(repositoryMock.markCompleted).toHaveBeenCalledWith(
      10,
      REMINDER_SYSTEM_ACTOR_ID,
      expect.any(Date),
    );
    expect(repositoryMock.markForRetry).not.toHaveBeenCalled();
    expect(repositoryMock.markFailed).not.toHaveBeenCalled();
    expect(summary).toEqual({
      claimedCount: 1,
      completedCount: 1,
      retriedCount: 0,
      failedCount: 0,
    });
    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('Executed one-time reminder id=10'),
    );
  });

  it('retries failed reminders below maxAttempts, marks exhausted reminders FAILED, and continues processing remaining due reminders', async () => {
    const { repositoryMock, registry, scheduler } = createHarness({
      maxAttempts: 3,
    });
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    const succeedingHandle = jest.fn().mockResolvedValue(undefined);
    registry.register({
      type: 'failing.reminder',
      handle: async () => {
        await Promise.resolve();
        throw new Error('downstream handler crash');
      },
    });
    registry.register({
      type: 'working.reminder',
      handle: succeedingHandle,
    });

    const missingHandlerReminder = makePersistedReminder({
      id: 1,
      type: 'unregistered.reminder',
      status: ReminderStatus.PROCESSING,
      attemptCount: 3,
    });
    const retryableReminder = makePersistedReminder({
      id: 2,
      type: 'failing.reminder',
      status: ReminderStatus.PROCESSING,
      attemptCount: 1,
    });
    const exhaustedReminder = makePersistedReminder({
      id: 4,
      type: 'failing.reminder',
      status: ReminderStatus.PROCESSING,
      attemptCount: 3,
    });
    const workingReminder = makePersistedReminder({
      id: 3,
      type: 'working.reminder',
      status: ReminderStatus.PROCESSING,
      attemptCount: 1,
    });

    repositoryMock.claimDueOneTimeReminders.mockResolvedValue([
      missingHandlerReminder,
      retryableReminder,
      exhaustedReminder,
      workingReminder,
    ]);
    repositoryMock.markForRetry.mockResolvedValue(
      makePersistedReminder({ status: ReminderStatus.PENDING }),
    );
    repositoryMock.markFailed.mockResolvedValue(
      makePersistedReminder({ status: ReminderStatus.FAILED }),
    );
    repositoryMock.markCompleted.mockResolvedValue(
      makePersistedReminder({ status: ReminderStatus.COMPLETED }),
    );

    const summary = await scheduler.triggerDueReminders(dueAt);

    expect(summary).toEqual({
      claimedCount: 4,
      completedCount: 1,
      retriedCount: 1,
      failedCount: 2,
    });
    expect(repositoryMock.markForRetry).toHaveBeenCalledTimes(1);
    expect(repositoryMock.markForRetry).toHaveBeenCalledWith(
      2,
      'downstream handler crash',
      REMINDER_SYSTEM_ACTOR_ID,
    );
    expect(repositoryMock.markFailed).toHaveBeenNthCalledWith(
      1,
      1,
      new ReminderHandlerNotFoundError('unregistered.reminder').message,
      REMINDER_SYSTEM_ACTOR_ID,
      expect.any(Date),
    );
    expect(repositoryMock.markFailed).toHaveBeenNthCalledWith(
      2,
      4,
      'downstream handler crash',
      REMINDER_SYSTEM_ACTOR_ID,
      expect.any(Date),
    );
    expect(succeedingHandle).toHaveBeenCalledTimes(1);
    expect(repositoryMock.markCompleted).toHaveBeenCalledWith(
      3,
      REMINDER_SYSTEM_ACTOR_ID,
      expect.any(Date),
    );
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(2);
  });

  it('does not fail the batch if persisting completion/failure status errors or returns null', async () => {
    const { repositoryMock, registry, scheduler } = createHarness({
      maxAttempts: 1,
    });
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    registry.register({
      type: 'ok.reminder',
      handle: async () => Promise.resolve(),
    });
    registry.register({
      type: 'bad.reminder',
      handle: async () => {
        await Promise.resolve();
        throw new Error('handler error');
      },
    });

    repositoryMock.claimDueOneTimeReminders.mockResolvedValue([
      makePersistedReminder({
        id: 1,
        type: 'ok.reminder',
        status: ReminderStatus.PROCESSING,
        attemptCount: 1,
      }),
      makePersistedReminder({
        id: 2,
        type: 'bad.reminder',
        status: ReminderStatus.PROCESSING,
        attemptCount: 1,
      }),
    ]);
    repositoryMock.markCompleted.mockResolvedValue(null);
    repositoryMock.markFailed.mockRejectedValue(new Error('db write failed'));

    const summary = await scheduler.triggerDueReminders(dueAt);

    expect(summary).toEqual({
      claimedCount: 2,
      completedCount: 1,
      retriedCount: 0,
      failedCount: 1,
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Could not mark reminder id=1 as COMPLETED'),
    );
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Failed to persist FAILED status for reminder id=2',
      ),
      expect.any(String),
    );
  });

  it('automatically polls due reminders on bootstrap, recovers from poll errors, and stops cleanly on destroy', async () => {
    jest.useFakeTimers();
    const { repositoryMock, registry, scheduler } = createHarness({
      enabled: true,
      pollIntervalMs: 5000,
    });
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const handle = jest.fn().mockResolvedValue(undefined);
    registry.register({ type: 'sample.reminder', handle });

    repositoryMock.claimDueOneTimeReminders
      .mockRejectedValueOnce(new Error('temporary db error'))
      .mockResolvedValueOnce([
        makePersistedReminder({ id: 50, status: ReminderStatus.PROCESSING }),
      ])
      .mockResolvedValue([]);
    repositoryMock.markCompleted.mockResolvedValue(
      makePersistedReminder({ id: 50, status: ReminderStatus.COMPLETED }),
    );

    scheduler.onApplicationBootstrap();

    // First immediate tick (0ms) fails gracefully and logs error.
    await jest.advanceTimersByTimeAsync(0);
    expect(repositoryMock.claimDueOneTimeReminders).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Failed to poll due reminders: temporary db error',
      ),
      expect.any(String),
    );

    // Next tick runs after pollIntervalMs and triggers the due reminder.
    await jest.advanceTimersByTimeAsync(5000);
    expect(repositoryMock.claimDueOneTimeReminders).toHaveBeenCalledTimes(2);
    expect(handle).toHaveBeenCalledTimes(1);
    expect(repositoryMock.markCompleted).toHaveBeenCalledTimes(1);

    await scheduler.onModuleDestroy();

    // No further ticks fire after destroy.
    await jest.advanceTimersByTimeAsync(20000);
    expect(repositoryMock.claimDueOneTimeReminders).toHaveBeenCalledTimes(2);
  });

  it('does not start polling when disabled in config', async () => {
    jest.useFakeTimers();
    const { repositoryMock, scheduler } = createHarness({ enabled: false });
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    scheduler.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(30000);

    expect(repositoryMock.claimDueOneTimeReminders).not.toHaveBeenCalled();
    await scheduler.onModuleDestroy();
  });

  it('boots cleanly inside NestJS ReminderModule and executes registered handler when due', async () => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);

    const record = {
      id: 77,
      type: 'exam.upcoming',
      kind: ReminderKind.ONE_TIME,
      status: ReminderStatus.PENDING,
      scheduledAt,
      payload: { examId: 9 },
      attemptCount: 0,
      processingStartedAt: null,
      executedAt: null,
      error: null,
      createdBy: 1,
      createdAt: new Date('2026-12-30T08:00:00.000Z'),
      updatedBy: null,
      updatedAt: null,
      archivedAt: null,
    };

    const prismaMock = {
      reminder: {
        create: jest.fn().mockResolvedValue(record),
        findMany: jest.fn().mockResolvedValue([record]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            ...record,
            status: ReminderStatus.PROCESSING,
            attemptCount: 1,
            processingStartedAt: dueAt,
            updatedBy: REMINDER_SYSTEM_ACTOR_ID,
          })
          .mockResolvedValueOnce({
            ...record,
            status: ReminderStatus.COMPLETED,
            attemptCount: 1,
            processingStartedAt: dueAt,
            executedAt: dueAt,
            updatedBy: REMINDER_SYSTEM_ACTOR_ID,
          }),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [ReminderModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(REMINDER_SCHEDULER_CONFIG_TOKEN)
      .useValue({
        enabled: false,
        pollIntervalMs: 1000,
        batchSize: 10,
        processingTimeoutMs: 300_000,
        maxAttempts: 3,
      })
      .compile();

    await moduleRef.init();

    const registry = moduleRef.get(ReminderHandlerRegistry);
    const scheduler = moduleRef.get(ReminderSchedulerService);
    const handle = jest.fn().mockResolvedValue(undefined);
    registry.register({ type: 'exam.upcoming', handle });

    const scheduled = await scheduler.scheduleOneTime(
      {
        type: 'exam.upcoming',
        scheduledAt,
        payload: { examId: 9 },
      },
      1,
    );
    expect(scheduled.status).toBe(ReminderStatus.PENDING);

    const result = await scheduler.triggerDueReminders(dueAt);
    expect(result).toEqual({
      claimedCount: 1,
      completedCount: 1,
      retriedCount: 0,
      failedCount: 0,
    });
    expect(handle).toHaveBeenCalledTimes(1);

    await moduleRef.close();
  });
});
