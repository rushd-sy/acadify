import { Injectable } from '@nestjs/common';
import { Notification as PrismaNotification, Prisma } from '@prisma/client';
import {
  NotificationDto,
  NotificationType,
  TelegramDeliveryStatus,
} from 'dtos';
import { NotificationDomain } from '../domain/notification.domain';

@Injectable()
export class NotificationMapper {
  toDomain(record: PrismaNotification): NotificationDomain {
    return NotificationDomain.fromPersistence({
      id: record.id,
      userId: record.userId,
      type: record.type as NotificationType,
      title: record.title,
      message: record.message,
      eventKey: record.eventKey,
      metadata: this.toMetadataRecord(record.metadata),
      isRead: record.isRead,
      readAt: record.readAt,
      telegramStatus: record.telegramStatus as TelegramDeliveryStatus,
      telegramSentAt: record.telegramSentAt,
      telegramError: record.telegramError,
      createdBy: record.createdBy,
      createdAt: record.createdAt,
      updatedBy: record.updatedBy ?? undefined,
      updatedAt: record.updatedAt ?? undefined,
      archivedAt: record.archivedAt ?? undefined,
    });
  }

  toDto(domain: NotificationDomain): NotificationDto {
    return {
      id: domain.id,
      userId: domain.userId,
      type: domain.type,
      title: domain.title,
      message: domain.message,
      eventKey: domain.eventKey,
      metadata: domain.metadata,
      isRead: domain.isRead,
      readAt: domain.readAt,
      telegramStatus: domain.telegramStatus,
      telegramSentAt: domain.telegramSentAt,
      telegramError: domain.telegramError,
      createdAt: domain.createdAt,
    };
  }

  toDtoList(domains: NotificationDomain[]): NotificationDto[] {
    return domains.map((domain) => this.toDto(domain));
  }

  toPrismaMetadata(
    metadata: Record<string, unknown> | null,
  ): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
    return metadata === null
      ? Prisma.DbNull
      : (metadata as Prisma.InputJsonValue);
  }

  private toMetadataRecord(
    value: Prisma.JsonValue,
  ): Record<string, unknown> | null {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
    return null;
  }
}
