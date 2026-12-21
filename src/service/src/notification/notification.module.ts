import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { NotificationController } from './api/notification.controller';
import { NotificationRepository } from './data/notification.repository';
import { NotificationMapper } from './mappers/notification.mapper';
import { NotificationService } from './services/notification.service';

@Module({
  imports: [PrismaModule],
  controllers: [NotificationController],
  providers: [NotificationService, NotificationRepository, NotificationMapper],
  exports: [NotificationService],
})
export class NotificationModule {}
