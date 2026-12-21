import { NotificationType, TelegramDeliveryStatus } from 'dtos';
import { TraceableDomain } from '../../utils/traceable.domain';
import { InvalidNotificationDataError } from './notification.errors';

export interface NotificationProps {
  id: number;
  userId: number;
  type: NotificationType;
  title: string;
  message: string;
  eventKey: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: Date | null;
  telegramStatus: TelegramDeliveryStatus;
  telegramSentAt: Date | null;
  telegramError: string | null;
  createdBy: number;
  createdAt: Date;
  updatedBy?: number;
  updatedAt?: Date;
  archivedAt?: Date;
}

export interface CreateNotificationProps {
  userId: number;
  type: NotificationType;
  title: string;
  message: string;
  eventKey: string;
  metadata?: Record<string, unknown> | null;
  telegramStatus?: TelegramDeliveryStatus;
}

/**
 * Domain entity representing a persisted user notification and its Telegram delivery state.
 */
export class NotificationDomain extends TraceableDomain {
  id: number;
  userId: number;
  type: NotificationType;
  title: string;
  message: string;
  eventKey: string;
  metadata: Record<string, unknown> | null;
  isRead: boolean;
  readAt: Date | null;
  telegramStatus: TelegramDeliveryStatus;
  telegramSentAt: Date | null;
  telegramError: string | null;

  private constructor(input: NotificationProps) {
    super(input);
    this.id = input.id;
    this.userId = input.userId;
    this.type = input.type;
    this.title = input.title;
    this.message = input.message;
    this.eventKey = input.eventKey;
    this.metadata = input.metadata;
    this.isRead = input.isRead;
    this.readAt = input.readAt;
    this.telegramStatus = input.telegramStatus;
    this.telegramSentAt = input.telegramSentAt;
    this.telegramError = input.telegramError;
  }

  static create(
    input: CreateNotificationProps,
    createdBy: number,
  ): NotificationDomain {
    if (!Number.isInteger(input.userId) || input.userId <= 0) {
      throw new InvalidNotificationDataError(
        'Recipient userId must be a positive integer.',
      );
    }

    if (!Object.values(NotificationType).includes(input.type)) {
      throw new InvalidNotificationDataError(
        `Invalid notification type: ${String(input.type)}.`,
      );
    }

    const telegramStatus =
      input.telegramStatus ?? TelegramDeliveryStatus.PENDING;

    if (!Object.values(TelegramDeliveryStatus).includes(telegramStatus)) {
      throw new InvalidNotificationDataError(
        `Invalid Telegram delivery status: ${String(telegramStatus)}.`,
      );
    }

    const title = NotificationDomain.normalizeRequired(input.title, 'Title');
    const message = NotificationDomain.normalizeRequired(
      input.message,
      'Message',
    );
    const eventKey = NotificationDomain.normalizeRequired(
      input.eventKey,
      'Event key',
    );

    return new NotificationDomain({
      id: -1,
      userId: input.userId,
      type: input.type,
      title,
      message,
      eventKey,
      metadata: input.metadata ?? null,
      isRead: false,
      readAt: null,
      telegramStatus,
      telegramSentAt: null,
      telegramError: null,
      createdBy,
      createdAt: new Date(),
    });
  }

  static fromPersistence(input: NotificationProps): NotificationDomain {
    return new NotificationDomain(input);
  }

  markAsRead(updatedBy: number, readAt: Date = new Date()): void {
    if (this.isRead) {
      return;
    }

    this.isRead = true;
    this.readAt = readAt;
    this.updatedBy = updatedBy;
    this.updatedAt = new Date();
  }

  markTelegramSent(updatedBy: number, sentAt: Date = new Date()): void {
    this.telegramStatus = TelegramDeliveryStatus.SENT;
    this.telegramSentAt = sentAt;
    this.telegramError = null;
    this.updatedBy = updatedBy;
    this.updatedAt = new Date();
  }

  markTelegramFailed(errorMessage: string, updatedBy: number): void {
    this.telegramStatus = TelegramDeliveryStatus.FAILED;
    this.telegramError = NotificationDomain.normalizeRequired(
      errorMessage,
      'Telegram error',
    );
    this.updatedBy = updatedBy;
    this.updatedAt = new Date();
  }

  markTelegramSkipped(updatedBy: number, reason?: string): void {
    this.telegramStatus = TelegramDeliveryStatus.SKIPPED;
    this.telegramError = reason?.trim() || null;
    this.updatedBy = updatedBy;
    this.updatedAt = new Date();
  }

  private static normalizeRequired(value: string, fieldName: string): string {
    const trimmed = value.trim();
    if (!trimmed) {
      throw new InvalidNotificationDataError(
        `${fieldName} cannot be empty or whitespace.`,
      );
    }
    return trimmed;
  }
}
