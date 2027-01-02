import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging';
import { PrismaModule } from '../prisma/prisma.module';
import { TelegramModule } from '../telegram';
import { NotificationController } from './api/notification.controller';
import { TelegramWebhookController } from './api/telegram-webhook.controller';
import {
  NotificationEventConsumer,
  NotificationEventFailureHandler,
  TelegramDeliveryJobPublisher,
} from './consumer';
import { NotificationRepository } from './data/notification.repository';
import { SectionRecipientQueryService } from './data/section-recipient-query.service';
import { TelegramConnectionRepository } from './data/telegram-connection.repository';
import { NotificationEventPublisher } from './events';
import { NotificationMapper } from './mappers/notification.mapper';
import { TelegramConnectionMapper } from './mappers/telegram-connection.mapper';
import {
  NotificationEventProcessor,
  NotificationRecipientResolver,
  NotificationTemplateBuilder,
} from './processing';
import { NotificationService } from './services/notification.service';
import { TelegramLinkingService } from './services/telegram-linking.service';

@Module({
  imports: [PrismaModule, MessagingModule, TelegramModule],
  controllers: [NotificationController, TelegramWebhookController],
  providers: [
    NotificationService,
    NotificationRepository,
    SectionRecipientQueryService,
    NotificationMapper,
    NotificationEventPublisher,
    NotificationRecipientResolver,
    NotificationTemplateBuilder,
    NotificationEventProcessor,
    TelegramDeliveryJobPublisher,
    NotificationEventFailureHandler,
    NotificationEventConsumer,
    TelegramLinkingService,
    TelegramConnectionRepository,
    TelegramConnectionMapper,
  ],
  exports: [
    NotificationService,
    NotificationEventPublisher,
    NotificationEventProcessor,
    SectionRecipientQueryService,
  ],
})
export class NotificationModule {}
