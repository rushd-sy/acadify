import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TelegramDeliveryStatus } from 'dtos';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationDomain } from '../domain/notification.domain';
import {
  DuplicateNotificationError,
  NotificationRecipientNotFoundError,
} from '../domain/notification.errors';
import { NotificationMapper } from '../mappers/notification.mapper';

export interface NotificationPaginationOptions {
  page: number;
  limit: number;
  isRead?: boolean;
}

export interface PaginatedNotificationEntities {
  items: NotificationDomain[];
  total: number;
}

export interface TelegramStatusUpdateDetails {
  sentAt?: Date;
  error?: string | null;
}

export interface CreateOrFindNotificationResult {
  notification: NotificationDomain;
  created: boolean;
}

@Injectable()
export class NotificationRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: NotificationMapper,
  ) {}

  async create(notification: NotificationDomain): Promise<NotificationDomain> {
    const recipient = await this.prisma.user.findFirst({
      where: {
        id: notification.userId,
        archivedAt: null,
      },
      select: { id: true },
    });

    if (!recipient) {
      throw new NotificationRecipientNotFoundError(notification.userId);
    }

    try {
      const created = await this.prisma.notification.create({
        data: {
          userId: notification.userId,
          type: notification.type,
          title: notification.title,
          message: notification.message,
          eventKey: notification.eventKey,
          metadata: this.mapper.toPrismaMetadata(notification.metadata),
          isRead: notification.isRead,
          readAt: notification.readAt,
          telegramStatus: notification.telegramStatus,
          telegramSentAt: notification.telegramSentAt,
          telegramError: notification.telegramError,
          createdBy: notification.createdBy,
        },
      });

      return this.mapper.toDomain(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new DuplicateNotificationError(
            notification.userId,
            notification.eventKey,
          );
        }
        if (error.code === 'P2003') {
          throw new NotificationRecipientNotFoundError(notification.userId);
        }
      }
      throw error;
    }
  }

  async createOrFindByUserIdAndEventKey(
    notification: NotificationDomain,
  ): Promise<CreateOrFindNotificationResult> {
    try {
      const created = await this.create(notification);
      return {
        notification: created,
        created: true,
      };
    } catch (error) {
      if (error instanceof DuplicateNotificationError) {
        const existing = await this.prisma.notification.findUnique({
          where: {
            userId_eventKey: {
              userId: notification.userId,
              eventKey: notification.eventKey,
            },
          },
        });

        if (existing) {
          return {
            notification: this.mapper.toDomain(existing),
            created: false,
          };
        }
      }

      throw error;
    }
  }

  async findPaginatedByUserId(
    userId: number,
    options: NotificationPaginationOptions,
  ): Promise<PaginatedNotificationEntities> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      archivedAt: null,
      ...(options.isRead !== undefined ? { isRead: options.isRead } : {}),
    };

    const [records, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (options.page - 1) * options.limit,
        take: options.limit,
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      items: records.map((record) => this.mapper.toDomain(record)),
      total,
    };
  }

  async countUnreadByUserId(userId: number): Promise<number> {
    return this.prisma.notification.count({
      where: {
        userId,
        isRead: false,
        archivedAt: null,
      },
    });
  }

  async findByIdAndUserId(
    id: number,
    userId: number,
  ): Promise<NotificationDomain | null> {
    const record = await this.prisma.notification.findFirst({
      where: {
        id,
        userId,
        archivedAt: null,
      },
    });

    return record ? this.mapper.toDomain(record) : null;
  }

  async markAsRead(
    id: number,
    userId: number,
    updatedBy: number,
  ): Promise<NotificationDomain | null> {
    // Only stamp readAt when transitioning from unread -> read so repeated reads stay idempotent.
    await this.prisma.notification.updateMany({
      where: {
        id,
        userId,
        isRead: false,
        archivedAt: null,
      },
      data: {
        isRead: true,
        readAt: new Date(),
        updatedBy,
      },
    });

    return this.findByIdAndUserId(id, userId);
  }

  async markAllAsRead(userId: number, updatedBy: number): Promise<number> {
    const result = await this.prisma.notification.updateMany({
      where: {
        userId,
        isRead: false,
        archivedAt: null,
      },
      data: {
        isRead: true,
        readAt: new Date(),
        updatedBy,
      },
    });

    return result.count;
  }

  async updateTelegramDeliveryStatus(
    id: number,
    status: TelegramDeliveryStatus,
    updatedBy: number,
    details?: TelegramStatusUpdateDetails,
  ): Promise<NotificationDomain | null> {
    const data: Prisma.NotificationUpdateManyMutationInput = {
      telegramStatus: status,
      updatedBy,
    };

    if (status === TelegramDeliveryStatus.SENT) {
      data.telegramSentAt = details?.sentAt ?? new Date();
      data.telegramError = null;
    } else if (status === TelegramDeliveryStatus.FAILED) {
      data.telegramError = details?.error ?? null;
    } else if (status === TelegramDeliveryStatus.PENDING) {
      data.telegramSentAt = null;
      data.telegramError = null;
    } else if (status === TelegramDeliveryStatus.SKIPPED) {
      data.telegramError = details?.error ?? null;
    }

    const result = await this.prisma.notification.updateMany({
      where: {
        id,
        archivedAt: null,
      },
      data,
    });

    if (result.count === 0) {
      return null;
    }

    const updated = await this.prisma.notification.findFirst({
      where: {
        id,
        archivedAt: null,
      },
    });

    return updated ? this.mapper.toDomain(updated) : null;
  }
}
