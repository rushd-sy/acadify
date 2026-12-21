import { Injectable } from '@nestjs/common';
import {
  NotificationDto,
  NotificationQueryDto,
  PaginatedNotificationsDto,
  ReadAllNotificationsResultDto,
  TelegramDeliveryStatus,
  UnreadCountDto,
} from 'dtos';
import {
  NotificationRepository,
  TelegramStatusUpdateDetails,
} from '../data/notification.repository';
import {
  CreateNotificationProps,
  NotificationDomain,
} from '../domain/notification.domain';
import {
  InvalidNotificationDataError,
  NotificationNotFoundError,
} from '../domain/notification.errors';
import { NotificationMapper } from '../mappers/notification.mapper';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;

@Injectable()
export class NotificationService {
  constructor(
    private readonly repository: NotificationRepository,
    private readonly mapper: NotificationMapper,
  ) {}

  async createNotification(
    input: CreateNotificationProps,
    createdBy: number,
  ): Promise<NotificationDto> {
    const notification = NotificationDomain.create(input, createdBy);
    const saved = await this.repository.create(notification);
    return this.mapper.toDto(saved);
  }

  async getUserNotifications(
    userId: number,
    query: NotificationQueryDto,
  ): Promise<PaginatedNotificationsDto> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;

    const { items, total } = await this.repository.findPaginatedByUserId(
      userId,
      {
        page,
        limit,
        isRead: query.isRead,
      },
    );

    return {
      items: this.mapper.toDtoList(items),
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  async getUnreadCount(userId: number): Promise<UnreadCountDto> {
    const unreadCount = await this.repository.countUnreadByUserId(userId);
    return { unreadCount };
  }

  async markAsRead(id: number, userId: number): Promise<NotificationDto> {
    const updated = await this.repository.markAsRead(id, userId, userId);

    if (!updated) {
      throw new NotificationNotFoundError(id);
    }

    return this.mapper.toDto(updated);
  }

  async markAllAsRead(userId: number): Promise<ReadAllNotificationsResultDto> {
    const updatedCount = await this.repository.markAllAsRead(userId, userId);
    return { updatedCount };
  }

  async markTelegramSent(
    id: number,
    updatedBy: number,
    sentAt: Date = new Date(),
  ): Promise<NotificationDto> {
    return this.updateTelegramDeliveryStatus(
      id,
      TelegramDeliveryStatus.SENT,
      updatedBy,
      { sentAt },
    );
  }

  async markTelegramFailed(
    id: number,
    errorMessage: string,
    updatedBy: number,
  ): Promise<NotificationDto> {
    const trimmedError = errorMessage.trim();
    if (!trimmedError) {
      throw new InvalidNotificationDataError(
        'Telegram error cannot be empty or whitespace.',
      );
    }

    return this.updateTelegramDeliveryStatus(
      id,
      TelegramDeliveryStatus.FAILED,
      updatedBy,
      { error: trimmedError },
    );
  }

  async markTelegramSkipped(
    id: number,
    updatedBy: number,
    reason?: string,
  ): Promise<NotificationDto> {
    return this.updateTelegramDeliveryStatus(
      id,
      TelegramDeliveryStatus.SKIPPED,
      updatedBy,
      { error: reason?.trim() || null },
    );
  }

  async updateTelegramDeliveryStatus(
    id: number,
    status: TelegramDeliveryStatus,
    updatedBy: number,
    details?: TelegramStatusUpdateDetails,
  ): Promise<NotificationDto> {
    if (!Object.values(TelegramDeliveryStatus).includes(status)) {
      throw new InvalidNotificationDataError(
        `Invalid Telegram delivery status: ${String(status)}.`,
      );
    }

    const updated = await this.repository.updateTelegramDeliveryStatus(
      id,
      status,
      updatedBy,
      details,
    );

    if (!updated) {
      throw new NotificationNotFoundError(id);
    }

    return this.mapper.toDto(updated);
  }
}
