import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ReminderRepository } from './data/reminder.repository';
import { ReminderMapper } from './mappers/reminder.mapper';
import { ReminderDispatcherService } from './services/reminder-dispatcher.service';
import { ReminderHandlerRegistry } from './services/reminder-handler.registry';

@Module({
  imports: [PrismaModule],
  providers: [
    ReminderRepository,
    ReminderMapper,
    ReminderHandlerRegistry,
    ReminderDispatcherService,
  ],
  exports: [
    ReminderRepository,
    ReminderMapper,
    ReminderHandlerRegistry,
    ReminderDispatcherService,
  ],
})
export class ReminderModule {}
