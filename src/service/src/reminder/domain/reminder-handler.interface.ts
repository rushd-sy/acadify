import type { ReminderDomain } from './reminder.domain';

export interface ReminderHandlerContext {
  readonly dispatchedAt: Date;
}

export interface ReminderHandler<TPayload = Record<string, unknown> | null> {
  readonly type: string;
  handle(
    reminder: ReminderDomain,
    payload: TPayload,
    context: ReminderHandlerContext,
  ): Promise<void>;
}

export interface RegisteredReminderHandler {
  readonly type: string;
  handle(
    reminder: ReminderDomain,
    context: ReminderHandlerContext,
  ): Promise<void>;
}
