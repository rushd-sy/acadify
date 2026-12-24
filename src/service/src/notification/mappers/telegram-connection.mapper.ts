import { Injectable } from '@nestjs/common';
import { TelegramConnection as PrismaTelegramConnection } from '@prisma/client';
import { NotificationSettingsDto } from 'dtos';
import { TelegramConnectionDomain } from '../domain/telegram-connection.domain';

@Injectable()
export class TelegramConnectionMapper {
  toDomain(record: PrismaTelegramConnection): TelegramConnectionDomain {
    return TelegramConnectionDomain.fromPersistence({
      id: record.id,
      userId: record.userId,
      telegramUserId: record.telegramUserId,
      telegramChatId: record.telegramChatId,
      telegramUsername: record.telegramUsername,
      telegramFirstName: record.telegramFirstName,
      isEnabled: record.isEnabled,
      connectedAt: record.connectedAt,
      createdBy: record.createdBy,
      createdAt: record.createdAt,
      updatedBy: record.updatedBy ?? undefined,
      updatedAt: record.updatedAt ?? undefined,
      archivedAt: record.archivedAt ?? undefined,
    });
  }

  toSettingsDto(
    connection: TelegramConnectionDomain | null,
  ): NotificationSettingsDto {
    if (!connection) {
      return {
        telegramConnected: false,
        telegramEnabled: false,
        telegramUsername: null,
        connectedAt: null,
      };
    }

    return {
      telegramConnected: true,
      telegramEnabled: connection.isEnabled,
      telegramUsername: connection.telegramUsername,
      connectedAt: connection.connectedAt,
    };
  }
}
