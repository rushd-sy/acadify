import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ReminderRepository } from './data/reminder.repository';
import { REMINDER_SCHEDULER_CONFIG_TOKEN } from './domain/reminder.constants';
import { ReminderMapper } from './mappers/reminder.mapper';
import { loadReminderSchedulerConfig } from './reminder.config';
import { ReminderDispatcherService } from './services/reminder-dispatcher.service';
import { ReminderHandlerRegistry } from './services/reminder-handler.registry';
import { ReminderSchedulerService } from './services/reminder-scheduler.service';

@Module({
  imports: [PrismaModule],
  providers: [
    {
      provide: REMINDER_SCHEDULER_CONFIG_TOKEN,
      useFactory: () => loadReminderSchedulerConfig(),
    },
    ReminderRepository,
    ReminderMapper,
    ReminderHandlerRegistry,
    ReminderDispatcherService,
    ReminderSchedulerService,
  ],
  exports: [
    REMINDER_SCHEDULER_CONFIG_TOKEN,
    ReminderRepository,
    ReminderMapper,
    ReminderHandlerRegistry,
    ReminderDispatcherService,
    ReminderSchedulerService,
  ],
})
export class ReminderModule {}
