import { Injectable, Logger } from '@nestjs/common';
import { TelegramDeliveryStatus } from 'dtos';
import { NotificationRepository } from '../data/notification.repository';
import { TelegramConnectionRepository } from '../data/telegram-connection.repository';
import { NotificationDomain } from '../domain/notification.domain';
import { NotificationRecipientNotFoundError } from '../domain/notification.errors';
import type { NotificationDomainEvent } from '../events';
import { NotificationRecipientResolver } from './notification-recipient.resolver';
import { NotificationTemplateBuilder } from './notification-template.builder';
import {
  buildNotificationEventKey,
  type NotificationEventProcessingResult,
  type OutstandingTelegramDeliveryJob,
} from './notification-processing.types';

@Injectable()
export class NotificationEventProcessor {
  private readonly logger = new Logger(NotificationEventProcessor.name);

  constructor(
    private readonly recipientResolver: NotificationRecipientResolver,
    private readonly templateBuilder: NotificationTemplateBuilder,
    private readonly notificationRepository: NotificationRepository,
    private readonly telegramConnectionRepository: TelegramConnectionRepository,
  ) {}

  async process(
    event: NotificationDomainEvent,
  ): Promise<NotificationEventProcessingResult> {
    const eventKey = buildNotificationEventKey(event);
    const recipientUserIds =
      await this.recipientResolver.resolveRecipientUserIds(event);

    if (recipientUserIds.length === 0) {
      return {
        eventId: event.eventId,
        eventType: event.eventType,
        eventKey,
        recipientCount: 0,
        createdCount: 0,
        duplicateCount: 0,
        outstandingTelegramJobs: [],
      };
    }

    const [template, enabledConnections] = await Promise.all([
      this.templateBuilder.build(event),
      this.telegramConnectionRepository.findEnabledByUserIds(recipientUserIds),
    ]);

    const telegramChatByUserId = new Map<number, string>(
      enabledConnections.map((connection) => [
        connection.userId,
        connection.telegramChatId,
      ]),
    );

    let createdCount = 0;
    let duplicateCount = 0;
    const outstandingTelegramJobs: OutstandingTelegramDeliveryJob[] = [];

    for (const userId of recipientUserIds) {
      const telegramChatId = telegramChatByUserId.get(userId);
      const initialTelegramStatus = telegramChatId
        ? TelegramDeliveryStatus.PENDING
        : TelegramDeliveryStatus.SKIPPED;

      const notificationDomain = NotificationDomain.create(
        {
          userId,
          type: template.type,
          title: template.title,
          message: template.message,
          eventKey,
          metadata: template.metadata,
          telegramStatus: initialTelegramStatus,
        },
        event.payload.actorUserId,
      );

      let savedResult: { notification: NotificationDomain; created: boolean };
      try {
        savedResult =
          await this.notificationRepository.createOrFindByUserIdAndEventKey(
            notificationDomain,
          );
      } catch (error) {
        if (error instanceof NotificationRecipientNotFoundError) {
          this.logger.warn(
            `Skipping notification for unavailable recipient userId=${userId} (eventType=${event.eventType}, eventId=${event.eventId})`,
          );
          continue;
        }
        throw error;
      }

      if (savedResult.created) {
        createdCount += 1;
      } else {
        duplicateCount += 1;
      }

      const saved = savedResult.notification;
      if (
        saved.archivedAt === undefined &&
        saved.telegramStatus === TelegramDeliveryStatus.PENDING
      ) {
        if (telegramChatId) {
          outstandingTelegramJobs.push({
            notificationId: saved.id,
            userId: saved.userId,
            telegramChatId,
            type: saved.type,
            title: saved.title,
            message: saved.message,
            eventId: event.eventId,
            eventType: event.eventType,
            eventKey: saved.eventKey,
          });
        } else {
          await this.notificationRepository.updateTelegramDeliveryStatus(
            saved.id,
            TelegramDeliveryStatus.SKIPPED,
            event.payload.actorUserId,
            { error: 'Telegram delivery disabled or disconnected' },
          );
        }
      }
    }

    return {
      eventId: event.eventId,
      eventType: event.eventType,
      eventKey,
      recipientCount: recipientUserIds.length,
      createdCount,
      duplicateCount,
      outstandingTelegramJobs,
    };
  }
}
