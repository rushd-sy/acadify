import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TelegramModule } from '../telegram';
import { NotificationController } from './api/notification.controller';
import { TelegramWebhookController } from './api/telegram-webhook.controller';
import { NotificationRepository } from './data/notification.repository';
import { TelegramConnectionRepository } from './data/telegram-connection.repository';
import { NotificationMapper } from './mappers/notification.mapper';
import { TelegramConnectionMapper } from './mappers/telegram-connection.mapper';
import { NotificationService } from './services/notification.service';
import { TelegramLinkingService } from './services/telegram-linking.service';

@Module({
  imports: [PrismaModule, TelegramModule],
  controllers: [NotificationController, TelegramWebhookController],
  providers: [
    NotificationService,
    NotificationRepository,
    NotificationMapper,
    TelegramLinkingService,
    TelegramConnectionRepository,
    TelegramConnectionMapper,
  ],
  exports: [NotificationService, TelegramLinkingService],
})
export class NotificationModule {}
