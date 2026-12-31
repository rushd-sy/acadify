import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ReminderKind, ReminderStatus } from '../domain/reminder.constants';
import { ReminderDomain } from '../domain/reminder.domain';
import { InvalidReminderDataError } from '../domain/reminder.errors';
import { ReminderMapper } from '../mappers/reminder.mapper';
import { ReminderRepository } from './reminder.repository';

describe('ReminderRepository', () => {
  const scheduledAt = new Date('2026-12-30T09:00:00.000Z');
  const now = new Date('2026-12-27T12:00:00.000Z');

  function makeRecord(overrides: Partial<Record<string, unknown>> = {}) {
    return {
      id: 11,
      type: 'sample.reminder',
      kind: ReminderKind.ONE_TIME,
      status: ReminderStatus.PENDING,
      scheduledAt,
      payload: { entityId: 5 },
      processingStartedAt: null,
      executedAt: null,
      error: null,
      createdBy: 3,
      createdAt: now,
      updatedBy: null,
      updatedAt: null,
      archivedAt: null,
      ...overrides,
    };
  }

  function createHarness() {
    const prismaMocks = {
      reminder: {
        create: jest.fn(),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
    };

    const mapper = new ReminderMapper();
    const repository = new ReminderRepository(
      prismaMocks as unknown as PrismaService,
      mapper,
    );

    return { prismaMocks, repository };
  }

  describe('create', () => {
    it('persists a reminder with PENDING status and maps null payload to Prisma.DbNull', async () => {
      const { prismaMocks, repository } = createHarness();
      const reminder = ReminderDomain.createOneTime(
        {
          type: 'generic.ping',
          scheduledAt,
          payload: null,
        },
        3,
      );
      prismaMocks.reminder.create.mockResolvedValue(
        makeRecord({
          type: 'generic.ping',
          payload: null,
        }),
      );

      const created = await repository.create(reminder);

      expect(prismaMocks.reminder.create).toHaveBeenCalledWith({
        data: {
          type: 'generic.ping',
          kind: ReminderKind.ONE_TIME,
          status: ReminderStatus.PENDING,
          scheduledAt,
          payload: Prisma.DbNull,
          processingStartedAt: null,
          executedAt: null,
          error: null,
          createdBy: 3,
        },
      });
      expect(created.id).toBe(11);
      expect(created.status).toBe(ReminderStatus.PENDING);
      expect(created.payload).toBeNull();
    });
  });

  describe('payload and status mapping', () => {
    it('throws InvalidReminderDataError when persisted payload is an array or scalar', async () => {
      const { prismaMocks, repository } = createHarness();

      prismaMocks.reminder.findFirst.mockResolvedValue(
        makeRecord({ payload: ['bad'] }),
      );
      await expect(repository.findById(11)).rejects.toBeInstanceOf(
        InvalidReminderDataError,
      );

      prismaMocks.reminder.findFirst.mockResolvedValue(
        makeRecord({ payload: 'bad-scalar' }),
      );
      await expect(repository.findById(11)).rejects.toBeInstanceOf(
        InvalidReminderDataError,
      );
    });

    it('throws InvalidReminderDataError when persisted status or kind is invalid', async () => {
      const { prismaMocks, repository } = createHarness();

      prismaMocks.reminder.findFirst.mockResolvedValue(
        makeRecord({ status: 'UNKNOWN' }),
      );
      await expect(repository.findById(11)).rejects.toBeInstanceOf(
        InvalidReminderDataError,
      );

      prismaMocks.reminder.findFirst.mockResolvedValue(
        makeRecord({ kind: 'RECURRING' }),
      );
      await expect(repository.findById(11)).rejects.toBeInstanceOf(
        InvalidReminderDataError,
      );
    });
  });

  describe('queries', () => {
    it('findById filters out archived reminders', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.reminder.findFirst.mockResolvedValue(null);

      const found = await repository.findById(11);

      expect(prismaMocks.reminder.findFirst).toHaveBeenCalledWith({
        where: { id: 11, archivedAt: null },
      });
      expect(found).toBeNull();
    });

    it('findMany filters by type, kind, and status, excludes archived records, and orders deterministically', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.reminder.findMany.mockResolvedValue([makeRecord()]);

      const results = await repository.findMany({
        type: '  sample.reminder  ',
        kind: ReminderKind.ONE_TIME,
        status: ReminderStatus.PENDING,
      });

      expect(prismaMocks.reminder.findMany).toHaveBeenCalledWith({
        where: {
          archivedAt: null,
          type: 'sample.reminder',
          kind: ReminderKind.ONE_TIME,
          status: ReminderStatus.PENDING,
        },
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      });
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(11);
    });
  });

  describe('claimDueOneTimeReminders', () => {
    it('claims due PENDING one-time reminders atomically and skips already-claimed candidates', async () => {
      const { prismaMocks, repository } = createHarness();
      const asOf = new Date('2026-12-30T09:05:00.000Z');
      const first = makeRecord({ id: 11 });
      const second = makeRecord({ id: 12 });

      prismaMocks.reminder.findMany.mockResolvedValue([first, second]);
      prismaMocks.reminder.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });
      prismaMocks.reminder.findFirst.mockResolvedValueOnce(
        makeRecord({
          id: 11,
          status: ReminderStatus.PROCESSING,
          processingStartedAt: asOf,
          updatedBy: 0,
        }),
      );

      const claimed = await repository.claimDueOneTimeReminders(asOf, 25, 0);

      expect(prismaMocks.reminder.findMany).toHaveBeenCalledWith({
        where: {
          archivedAt: null,
          kind: ReminderKind.ONE_TIME,
          status: ReminderStatus.PENDING,
          scheduledAt: { lte: asOf },
        },
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
        take: 25,
      });
      expect(prismaMocks.reminder.updateMany).toHaveBeenNthCalledWith(1, {
        where: {
          id: 11,
          archivedAt: null,
          kind: ReminderKind.ONE_TIME,
          status: ReminderStatus.PENDING,
          scheduledAt: { lte: asOf },
        },
        data: {
          status: ReminderStatus.PROCESSING,
          processingStartedAt: asOf,
          updatedBy: 0,
        },
      });
      expect(claimed).toHaveLength(1);
      expect(claimed[0].id).toBe(11);
      expect(claimed[0].status).toBe(ReminderStatus.PROCESSING);
      expect(claimed[0].processingStartedAt).toEqual(asOf);
    });

    it('rejects invalid asOf or non-positive limit', async () => {
      const { repository } = createHarness();

      await expect(
        repository.claimDueOneTimeReminders(new Date('invalid'), 10, 0),
      ).rejects.toBeInstanceOf(InvalidReminderDataError);

      await expect(
        repository.claimDueOneTimeReminders(now, 0, 0),
      ).rejects.toBeInstanceOf(InvalidReminderDataError);
    });
  });

  describe('execution status updates', () => {
    it('marks a PROCESSING reminder as COMPLETED with executedAt', async () => {
      const { prismaMocks, repository } = createHarness();
      const executedAt = new Date('2026-12-30T09:05:02.000Z');
      prismaMocks.reminder.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.reminder.findFirst.mockResolvedValue(
        makeRecord({
          status: ReminderStatus.COMPLETED,
          executedAt,
          error: null,
          updatedBy: 0,
        }),
      );

      const updated = await repository.markCompleted(11, 0, executedAt);

      expect(prismaMocks.reminder.updateMany).toHaveBeenCalledWith({
        where: {
          id: 11,
          archivedAt: null,
          status: ReminderStatus.PROCESSING,
        },
        data: {
          status: ReminderStatus.COMPLETED,
          executedAt,
          error: null,
          updatedBy: 0,
        },
      });
      expect(updated?.status).toBe(ReminderStatus.COMPLETED);
      expect(updated?.executedAt).toEqual(executedAt);
      expect(updated?.error).toBeNull();
    });

    it('marks a PROCESSING reminder as FAILED with normalized error message', async () => {
      const { prismaMocks, repository } = createHarness();
      const executedAt = new Date('2026-12-30T09:05:03.000Z');
      prismaMocks.reminder.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.reminder.findFirst.mockResolvedValue(
        makeRecord({
          status: ReminderStatus.FAILED,
          executedAt,
          error: 'Handler exploded',
          updatedBy: 0,
        }),
      );

      const updated = await repository.markFailed(
        11,
        '  Handler exploded  ',
        0,
        executedAt,
      );

      expect(prismaMocks.reminder.updateMany).toHaveBeenCalledWith({
        where: {
          id: 11,
          archivedAt: null,
          status: ReminderStatus.PROCESSING,
        },
        data: {
          status: ReminderStatus.FAILED,
          executedAt,
          error: 'Handler exploded',
          updatedBy: 0,
        },
      });
      expect(updated?.status).toBe(ReminderStatus.FAILED);
      expect(updated?.error).toBe('Handler exploded');
    });

    it('returns null when completing or failing a reminder not in PROCESSING state', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.reminder.updateMany.mockResolvedValue({ count: 0 });

      expect(await repository.markCompleted(11, 0, now)).toBeNull();
      expect(await repository.markFailed(11, 'boom', 0, now)).toBeNull();
      expect(prismaMocks.reminder.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('archive', () => {
    it('soft-deletes an active reminder with audit fields', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.reminder.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.reminder.findUnique.mockResolvedValue(
        makeRecord({ archivedAt: now, updatedBy: 4 }),
      );

      const archived = await repository.archive(11, 4, now);

      expect(prismaMocks.reminder.updateMany).toHaveBeenCalledWith({
        where: { id: 11, archivedAt: null },
        data: { archivedAt: now, updatedBy: 4 },
      });
      expect(archived?.archivedAt).toEqual(now);
      expect(archived?.updatedBy).toBe(4);
    });

    it('returns null when archiving a missing or already archived reminder', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.reminder.updateMany.mockResolvedValue({ count: 0 });

      const archived = await repository.archive(11, 4, now);

      expect(archived).toBeNull();
      expect(prismaMocks.reminder.findUnique).not.toHaveBeenCalled();
    });
  });
});
