import { Injectable } from '@nestjs/common';
import type {
  RegisteredReminderHandler,
  ReminderHandler,
} from '../domain/reminder-handler.interface';
import { ReminderDomain } from '../domain/reminder.domain';
import {
  DuplicateReminderHandlerError,
  InvalidReminderDataError,
} from '../domain/reminder.errors';

@Injectable()
export class ReminderHandlerRegistry {
  private readonly handlers = new Map<string, RegisteredReminderHandler>();

  register<TPayload = Record<string, unknown> | null>(
    handler: ReminderHandler<TPayload>,
  ): void {
    if (!handler || typeof handler.handle !== 'function') {
      throw new InvalidReminderDataError(
        'Reminder handler must provide a handle() function.',
      );
    }

    const type = ReminderDomain.normalizeType(handler.type);

    if (this.handlers.has(type)) {
      throw new DuplicateReminderHandlerError(type);
    }

    this.handlers.set(type, {
      type,
      handle: (reminder, context) =>
        handler.handle(reminder, reminder.payload as TPayload, context),
    });
  }

  get(type: string): RegisteredReminderHandler | undefined {
    const normalizedType = ReminderDomain.normalizeType(type);
    return this.handlers.get(normalizedType);
  }
}
