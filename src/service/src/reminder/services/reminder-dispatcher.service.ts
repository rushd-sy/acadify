import { Injectable } from '@nestjs/common';
import { ReminderRepository } from '../data/reminder.repository';
import type { ReminderHandlerContext } from '../domain/reminder-handler.interface';
import { ReminderDomain } from '../domain/reminder.domain';
import {
  ReminderHandlerNotFoundError,
  ReminderNotFoundError,
} from '../domain/reminder.errors';
import { ReminderHandlerRegistry } from './reminder-handler.registry';

/**
 * Resolves and dispatches reminders to their registered type handlers.
 */
@Injectable()
export class ReminderDispatcherService {
  constructor(
    private readonly reminderRepository: ReminderRepository,
    private readonly handlerRegistry: ReminderHandlerRegistry,
  ) {}

  async dispatch(
    reminder: ReminderDomain,
    context?: Partial<ReminderHandlerContext>,
  ): Promise<void> {
    const type = ReminderDomain.normalizeType(reminder.type);
    const handler = this.handlerRegistry.get(type);

    if (!handler) {
      throw new ReminderHandlerNotFoundError(type);
    }

    const resolvedContext: ReminderHandlerContext = {
      dispatchedAt: context?.dispatchedAt ?? new Date(),
    };

    await handler.handle(reminder, resolvedContext);
  }

  async dispatchById(
    id: number,
    context?: Partial<ReminderHandlerContext>,
  ): Promise<void> {
    const reminder = await this.reminderRepository.findById(id);

    if (!reminder) {
      throw new ReminderNotFoundError(id);
    }

    await this.dispatch(reminder, context);
  }
}
