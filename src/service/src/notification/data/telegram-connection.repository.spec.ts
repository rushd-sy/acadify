import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationRecipientNotFoundError } from '../domain/notification.errors';
import { TelegramConnectionMapper } from '../mappers/telegram-connection.mapper';
import { TelegramConnectionRepository } from './telegram-connection.repository';

describe('TelegramConnectionRepository', () => {
  const now = new Date('2026-12-23T22:00:00.000Z');

  function createHarness() {
    const tx = {
      user: {
        findFirst: jest.fn(),
      },
      telegramLinkToken: {
        updateMany: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
      },
      telegramConnection: {
        findFirst: jest.fn(),
        updateMany: jest.fn(),
        create: jest.fn(),
      },
    };

    const prismaMocks = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) =>
        cb(tx),
      ),
      telegramConnection: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
      },
      telegramLinkToken: {
        updateMany: jest.fn(),
      },
    };

    const mapper = new TelegramConnectionMapper();
    const repository = new TelegramConnectionRepository(
      prismaMocks as unknown as PrismaService,
      mapper,
    );

    return { tx, prismaMocks, repository };
  }

  describe('createLinkTokenReplacingPending', () => {
    it('invalidates previous pending tokens and creates the new hashed token atomically', async () => {
      const { tx, repository } = createHarness();
      tx.user.findFirst.mockResolvedValue({ id: 7 });
      tx.telegramLinkToken.updateMany.mockResolvedValue({ count: 1 });
      tx.telegramLinkToken.create.mockResolvedValue({ id: 10 });

      const expiresAt = new Date('2026-12-23T22:10:00.000Z');
      await repository.createLinkTokenReplacingPending({
        userId: 7,
        tokenHash: 'sha256_hash_value',
        expiresAt,
        now,
      });

      expect(tx.telegramLinkToken.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 7,
          consumedAt: null,
          archivedAt: null,
        },
        data: {
          archivedAt: now,
          updatedBy: 7,
        },
      });
      expect(tx.telegramLinkToken.create).toHaveBeenCalledWith({
        data: {
          userId: 7,
          tokenHash: 'sha256_hash_value',
          expiresAt,
          createdBy: 7,
        },
      });
    });

    it('throws NotificationRecipientNotFoundError when user does not exist or is archived', async () => {
      const { tx, repository } = createHarness();
      tx.user.findFirst.mockResolvedValue(null);

      await expect(
        repository.createLinkTokenReplacingPending({
          userId: 999,
          tokenHash: 'hash',
          expiresAt: new Date('2026-12-23T22:10:00.000Z'),
          now,
        }),
      ).rejects.toBeInstanceOf(NotificationRecipientNotFoundError);
    });
  });

  describe('consumeTokenAndLinkAccount', () => {
    it('returns INVALID_OR_EXPIRED when atomic token claim matches 0 rows', async () => {
      const { tx, repository } = createHarness();
      tx.telegramLinkToken.updateMany.mockResolvedValue({ count: 0 });

      const result = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'expired_or_used_hash',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: 'ali_student',
        telegramFirstName: 'Ali',
        now,
      });

      expect(result).toEqual({ status: 'INVALID_OR_EXPIRED' });
      expect(tx.telegramConnection.create).not.toHaveBeenCalled();
    });

    it('blocks linking when Telegram account is already linked to another active Acadify user', async () => {
      const { tx, repository } = createHarness();
      tx.telegramLinkToken.updateMany.mockResolvedValue({ count: 1 });
      tx.telegramLinkToken.findUnique.mockResolvedValue({
        userId: 7,
        user: { id: 7, archivedAt: null },
      });
      tx.telegramConnection.findFirst.mockResolvedValue({ id: 99 });

      const result = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'valid_hash',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: 'ali_student',
        telegramFirstName: 'Ali',
        now,
      });

      expect(result).toEqual({ status: 'TELEGRAM_ALREADY_LINKED' });
      expect(tx.telegramConnection.create).not.toHaveBeenCalled();
    });

    it('archives prior user connection and creates a new active enabled connection atomically', async () => {
      const { tx, repository } = createHarness();
      tx.telegramLinkToken.updateMany.mockResolvedValue({ count: 1 });
      tx.telegramLinkToken.findUnique.mockResolvedValue({
        userId: 7,
        user: { id: 7, archivedAt: null },
      });
      tx.telegramConnection.findFirst.mockResolvedValue(null);
      tx.telegramConnection.updateMany.mockResolvedValue({ count: 1 });
      tx.telegramConnection.create.mockResolvedValue({
        id: 15,
        userId: 7,
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: 'ali_student',
        telegramFirstName: 'Ali',
        isEnabled: true,
        createdBy: 7,
        createdAt: now,
        updatedBy: null,
        updatedAt: null,
        archivedAt: null,
      });

      const result = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'valid_hash',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: 'ali_student',
        telegramFirstName: 'Ali',
        now,
      });

      expect(result.status).toBe('LINKED');
      if (result.status === 'LINKED') {
        expect(result.connection.userId).toBe(7);
        expect(result.connection.telegramUserId).toBe('5500112233');
        expect(result.connection.isEnabled).toBe(true);
        expect(result.connection.createdAt).toEqual(now);
      }
    });

    it('classifies P2002 race on telegramUserId as TELEGRAM_ALREADY_LINKED and consumes token', async () => {
      const { prismaMocks, repository } = createHarness();
      const uniqueError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
          meta: { target: ['TelegramConnection_telegramUserId_active_key'] },
        },
      );
      prismaMocks.$transaction.mockRejectedValue(uniqueError);
      prismaMocks.telegramLinkToken.updateMany.mockResolvedValue({
        count: 1,
      });

      const result = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'raced_hash',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: null,
        telegramFirstName: 'Ali',
        now,
      });

      expect(result).toEqual({ status: 'TELEGRAM_ALREADY_LINKED' });
      expect(prismaMocks.telegramLinkToken.updateMany).toHaveBeenCalledWith({
        where: {
          tokenHash: 'raced_hash',
          consumedAt: null,
        },
        data: {
          consumedAt: now,
        },
      });
    });

    it('classifies P2002 race on same userId as CONCURRENT_LINK_CONFLICT (not linked to another account)', async () => {
      const { prismaMocks, repository } = createHarness();
      const uniqueError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
          meta: { target: ['TelegramConnection_userId_active_key'] },
        },
      );
      prismaMocks.$transaction.mockRejectedValue(uniqueError);
      prismaMocks.telegramLinkToken.updateMany.mockResolvedValue({
        count: 1,
      });

      const result = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'same_user_race_hash',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: null,
        telegramFirstName: 'Ali',
        now,
      });

      expect(result).toEqual({ status: 'CONCURRENT_LINK_CONFLICT' });
    });

    it('falls back to DB lookup when P2002 meta.target is absent', async () => {
      const { tx, prismaMocks, repository } = createHarness();
      const uniqueError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        {
          code: 'P2002',
          clientVersion: '6.19.3',
        },
      );

      prismaMocks.$transaction.mockImplementation(
        async (cb: (client: typeof tx) => Promise<unknown>) => {
          tx.telegramLinkToken.updateMany.mockResolvedValue({ count: 1 });
          tx.telegramLinkToken.findUnique.mockResolvedValue({
            userId: 7,
            user: { id: 7, archivedAt: null },
          });
          tx.telegramConnection.findFirst.mockResolvedValue(null);
          tx.telegramConnection.updateMany.mockResolvedValue({ count: 0 });
          tx.telegramConnection.create.mockRejectedValue(uniqueError);
          return cb(tx);
        },
      );
      prismaMocks.telegramLinkToken.updateMany.mockResolvedValue({ count: 1 });
      prismaMocks.telegramConnection.findFirst.mockResolvedValue({ userId: 7 });

      const sameUserResult = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'fallback_same_user',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: null,
        telegramFirstName: 'Ali',
        now,
      });
      expect(sameUserResult).toEqual({ status: 'CONCURRENT_LINK_CONFLICT' });

      prismaMocks.telegramConnection.findFirst.mockResolvedValue({
        userId: 99,
      });
      const otherUserResult = await repository.consumeTokenAndLinkAccount({
        tokenHash: 'fallback_other_user',
        telegramUserId: '5500112233',
        telegramChatId: '5500112233',
        telegramUsername: null,
        telegramFirstName: 'Ali',
        now,
      });
      expect(otherUserResult).toEqual({ status: 'TELEGRAM_ALREADY_LINKED' });
    });
  });

  describe('disconnectByUserId', () => {
    it('archives active connection and invalidates pending tokens without touching notifications', async () => {
      const { tx, repository } = createHarness();
      tx.telegramConnection.updateMany.mockResolvedValue({ count: 1 });
      tx.telegramLinkToken.updateMany.mockResolvedValue({ count: 1 });

      const disconnected = await repository.disconnectByUserId(7, 7, now);

      expect(disconnected).toBe(true);
      expect(tx.telegramConnection.updateMany).toHaveBeenCalledWith({
        where: { userId: 7, archivedAt: null },
        data: { archivedAt: now, updatedBy: 7 },
      });
      expect(tx.telegramLinkToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 7, consumedAt: null, archivedAt: null },
        data: { archivedAt: now, updatedBy: 7 },
      });
    });
  });

  describe('findEnabledByUserIds', () => {
    it('returns an empty array without querying Prisma when userIds is empty', async () => {
      const { prismaMocks, repository } = createHarness();

      const result = await repository.findEnabledByUserIds([]);

      expect(result).toEqual([]);
      expect(prismaMocks.telegramConnection.findMany).not.toHaveBeenCalled();
    });

    it('queries active enabled connections for deduplicated active users', async () => {
      const { prismaMocks, repository } = createHarness();
      prismaMocks.telegramConnection.findMany.mockResolvedValue([
        {
          id: 1,
          userId: 7,
          telegramUserId: 'tg-7',
          telegramChatId: 'chat-7',
          telegramUsername: 'ali',
          telegramFirstName: 'Ali',
          isEnabled: true,
          createdBy: 7,
          createdAt: now,
          updatedBy: null,
          updatedAt: null,
          archivedAt: null,
        },
      ]);

      const result = await repository.findEnabledByUserIds([7, 9, 7]);

      expect(prismaMocks.telegramConnection.findMany).toHaveBeenCalledWith({
        where: {
          userId: { in: [7, 9] },
          archivedAt: null,
          isEnabled: true,
          user: { archivedAt: null },
        },
      });
      expect(result).toHaveLength(1);
      expect(result[0].userId).toBe(7);
      expect(result[0].telegramChatId).toBe('chat-7');
    });
  });
});
