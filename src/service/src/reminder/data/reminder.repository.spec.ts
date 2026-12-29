import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ReminderKind } from '../domain/reminder.constants';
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
      scheduledAt,
      payload: { entityId: 5 },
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
    it('persists a reminder and maps null payload to Prisma.DbNull', async () => {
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
          scheduledAt,
          payload: Prisma.DbNull,
          createdBy: 3,
        },
      });
      expect(created.id).toBe(11);
      expect(created.payload).toBeNull();
    });
  });

  describe('payload mapping', () => {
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

    it('findMany filters by type and kind, excludes archived records, and orders deterministically', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.reminder.findMany.mockResolvedValue([makeRecord()]);

      const results = await repository.findMany({
        type: '  sample.reminder  ',
        kind: ReminderKind.ONE_TIME,
      });

      expect(prismaMocks.reminder.findMany).toHaveBeenCalledWith({
        where: {
          archivedAt: null,
          type: 'sample.reminder',
          kind: ReminderKind.ONE_TIME,
        },
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      });
      expect(results).toHaveLength(1);
      expect(results[0].id).toBe(11);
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
