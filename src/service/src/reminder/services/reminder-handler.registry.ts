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

/**
 * Registry mapping reminder type keys to their corresponding handlers.
 */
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

  unregister(type: string): boolean {
    const normalizedType = ReminderDomain.normalizeType(type);
    return this.handlers.delete(normalizedType);
  }

  has(type: string): boolean {
    const normalizedType = ReminderDomain.normalizeType(type);
    return this.handlers.has(normalizedType);
  }

  get(type: string): RegisteredReminderHandler | undefined {
    const normalizedType = ReminderDomain.normalizeType(type);
    return this.handlers.get(normalizedType);
  }

  getRegisteredTypes(): string[] {
    return Array.from(this.handlers.keys());
  }
}
