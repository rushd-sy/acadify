import { Module } from '@nestjs/common';
import { MessagingModule } from '../messaging';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationController } from './api/notification.controller';
import { NotificationRepository } from './data/notification.repository';
import { NotificationEventPublisher } from './events';
import { NotificationMapper } from './mappers/notification.mapper';
import { NotificationService } from './services/notification.service';

@Module({
  imports: [PrismaModule, MessagingModule],
  controllers: [NotificationController],
  providers: [
    NotificationService,
    NotificationRepository,
    NotificationMapper,
    NotificationEventPublisher,
  ],
  exports: [NotificationService, NotificationEventPublisher],
})
export class NotificationModule {}
