import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationRecipientNotFoundError } from '../domain/notification.errors';
import { TelegramConnectionDomain } from '../domain/telegram-connection.domain';
import { TelegramConnectionMapper } from '../mappers/telegram-connection.mapper';

export interface CreateTelegramLinkTokenInput {
  userId: number;
  tokenHash: string;
  expiresAt: Date;
  now?: Date;
}

export interface ConsumeTelegramLinkTokenInput {
  tokenHash: string;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  now?: Date;
}

export type TelegramLinkConsumptionResult =
  | {
      status: 'LINKED';
      connection: TelegramConnectionDomain;
    }
  | {
      status: 'INVALID_OR_EXPIRED';
    }
  | {
      status: 'TELEGRAM_ALREADY_LINKED';
    }
  | {
      status: 'CONCURRENT_LINK_CONFLICT';
    };

@Injectable()
export class TelegramConnectionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: TelegramConnectionMapper,
  ) {}

  async createLinkTokenReplacingPending(
    input: CreateTelegramLinkTokenInput,
  ): Promise<void> {
    const now = input.now ?? new Date();

    await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findFirst({
        where: {
          id: input.userId,
          archivedAt: null,
        },
        select: { id: true },
      });

      if (!user) {
        throw new NotificationRecipientNotFoundError(input.userId);
      }

      await tx.telegramLinkToken.updateMany({
        where: {
          userId: input.userId,
          consumedAt: null,
          archivedAt: null,
        },
        data: {
          archivedAt: now,
          updatedBy: input.userId,
        },
      });

      await tx.telegramLinkToken.create({
        data: {
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          createdBy: input.userId,
        },
      });
    });
  }

  async consumeTokenAndLinkAccount(
    input: ConsumeTelegramLinkTokenInput,
  ): Promise<TelegramLinkConsumptionResult> {
    const now = input.now ?? new Date();
    let attemptedUserId: number | null = null;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.telegramLinkToken.updateMany({
          where: {
            tokenHash: input.tokenHash,
            consumedAt: null,
            archivedAt: null,
            expiresAt: {
              gt: now,
            },
          },
          data: {
            consumedAt: now,
          },
        });

        if (claimed.count === 0) {
          return { status: 'INVALID_OR_EXPIRED' } as const;
        }

        const tokenRecord = await tx.telegramLinkToken.findUnique({
          where: {
            tokenHash: input.tokenHash,
          },
          select: {
            userId: true,
            user: {
              select: {
                id: true,
                archivedAt: true,
              },
            },
          },
        });

        if (!tokenRecord || tokenRecord.user.archivedAt !== null) {
          return { status: 'INVALID_OR_EXPIRED' } as const;
        }

        attemptedUserId = tokenRecord.userId;

        const conflictingConnection = await tx.telegramConnection.findFirst({
          where: {
            telegramUserId: input.telegramUserId,
            archivedAt: null,
            userId: {
              not: tokenRecord.userId,
            },
          },
          select: { id: true },
        });

        if (conflictingConnection) {
          return { status: 'TELEGRAM_ALREADY_LINKED' } as const;
        }

        await tx.telegramConnection.updateMany({
          where: {
            userId: tokenRecord.userId,
            archivedAt: null,
          },
          data: {
            archivedAt: now,
            updatedBy: tokenRecord.userId,
          },
        });

        await tx.telegramLinkToken.updateMany({
          where: {
            userId: tokenRecord.userId,
            consumedAt: null,
            archivedAt: null,
          },
          data: {
            archivedAt: now,
            updatedBy: tokenRecord.userId,
          },
        });

        const created = await tx.telegramConnection.create({
          data: {
            userId: tokenRecord.userId,
            telegramUserId: input.telegramUserId.trim(),
            telegramChatId: input.telegramChatId.trim(),
            telegramUsername: input.telegramUsername?.trim() || null,
            telegramFirstName: input.telegramFirstName?.trim() || null,
            isEnabled: true,
            createdBy: tokenRecord.userId,
          },
        });

        return {
          status: 'LINKED',
          connection: this.mapper.toDomain(created),
        } as const;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // Ensure the single-use token stays consumed after the transaction rolls back.
        await this.prisma.telegramLinkToken.updateMany({
          where: {
            tokenHash: input.tokenHash,
            consumedAt: null,
          },
          data: {
            consumedAt: now,
          },
        });

        return this.classifyUniqueConstraintRace(
          error,
          input.telegramUserId,
          attemptedUserId,
        );
      }

      throw error;
    }
  }

  private async classifyUniqueConstraintRace(
    error: Prisma.PrismaClientKnownRequestError,
    telegramUserId: string,
    attemptedUserId: number | null,
  ): Promise<TelegramLinkConsumptionResult> {
    const rawTarget = error.meta?.target;
    const targetText = Array.isArray(rawTarget)
      ? rawTarget.join(',')
      : typeof rawTarget === 'string'
        ? rawTarget
        : '';

    if (targetText.includes('TelegramConnection_userId_active_key')) {
      return { status: 'CONCURRENT_LINK_CONFLICT' };
    }

    if (targetText.includes('TelegramConnection_telegramUserId_active_key')) {
      return { status: 'TELEGRAM_ALREADY_LINKED' };
    }

    const activeByTelegram = await this.prisma.telegramConnection.findFirst({
      where: {
        telegramUserId: telegramUserId.trim(),
        archivedAt: null,
      },
      select: { userId: true },
    });

    if (
      activeByTelegram &&
      (attemptedUserId === null || activeByTelegram.userId !== attemptedUserId)
    ) {
      return { status: 'TELEGRAM_ALREADY_LINKED' };
    }

    return { status: 'CONCURRENT_LINK_CONFLICT' };
  }

  async findActiveByUserId(
    userId: number,
  ): Promise<TelegramConnectionDomain | null> {
    const record = await this.prisma.telegramConnection.findFirst({
      where: {
        userId,
        archivedAt: null,
      },
    });

    return record ? this.mapper.toDomain(record) : null;
  }

  async findEnabledByUserIds(
    userIds: number[],
  ): Promise<TelegramConnectionDomain[]> {
    const uniqueUserIds = Array.from(new Set(userIds));
    if (uniqueUserIds.length === 0) {
      return [];
    }

    const records = await this.prisma.telegramConnection.findMany({
      where: {
        userId: { in: uniqueUserIds },
        archivedAt: null,
        isEnabled: true,
        user: { archivedAt: null },
      },
    });

    return records.map((record) => this.mapper.toDomain(record));
  }

  async updateEnabledPreference(
    userId: number,
    isEnabled: boolean,
    updatedBy: number,
  ): Promise<TelegramConnectionDomain | null> {
    const updated = await this.prisma.telegramConnection.updateMany({
      where: {
        userId,
        archivedAt: null,
      },
      data: {
        isEnabled,
        updatedBy,
      },
    });

    if (updated.count === 0) {
      return null;
    }

    return this.findActiveByUserId(userId);
  }

  async disconnectByUserId(
    userId: number,
    updatedBy: number,
    now: Date = new Date(),
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const archivedConnections = await tx.telegramConnection.updateMany({
        where: {
          userId,
          archivedAt: null,
        },
        data: {
          archivedAt: now,
          updatedBy,
        },
      });

      await tx.telegramLinkToken.updateMany({
        where: {
          userId,
          consumedAt: null,
          archivedAt: null,
        },
        data: {
          archivedAt: now,
          updatedBy,
        },
      });

      return archivedConnections.count > 0;
    });
  }
}
