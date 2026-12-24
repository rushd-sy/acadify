import { TraceableDomain } from '../../utils/traceable.domain';
import { InvalidNotificationDataError } from './notification.errors';

export interface TelegramConnectionProps {
  id: number;
  userId: number;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  isEnabled: boolean;
  connectedAt: Date;
  createdBy: number;
  createdAt: Date;
  updatedBy?: number;
  updatedAt?: Date;
  archivedAt?: Date;
}

export interface CreateTelegramConnectionProps {
  userId: number;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername?: string | null;
  telegramFirstName?: string | null;
  isEnabled?: boolean;
  connectedAt?: Date;
}

const TELEGRAM_ID_PATTERN = /^-?\d+$/;

export class TelegramConnectionDomain extends TraceableDomain {
  id: number;
  userId: number;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  isEnabled: boolean;
  connectedAt: Date;

  private constructor(input: TelegramConnectionProps) {
    super(input);
    this.id = input.id;
    this.userId = input.userId;
    this.telegramUserId = input.telegramUserId;
    this.telegramChatId = input.telegramChatId;
    this.telegramUsername = input.telegramUsername;
    this.telegramFirstName = input.telegramFirstName;
    this.isEnabled = input.isEnabled;
    this.connectedAt = input.connectedAt;
  }

  static create(
    input: CreateTelegramConnectionProps,
    createdBy: number,
  ): TelegramConnectionDomain {
    if (!Number.isInteger(input.userId) || input.userId <= 0) {
      throw new InvalidNotificationDataError(
        'Telegram connection userId must be a positive integer.',
      );
    }

    const telegramUserId = input.telegramUserId.trim();
    if (!TELEGRAM_ID_PATTERN.test(telegramUserId)) {
      throw new InvalidNotificationDataError(
        'telegramUserId must be a numeric Telegram identifier.',
      );
    }

    const telegramChatId = input.telegramChatId.trim();
    if (!TELEGRAM_ID_PATTERN.test(telegramChatId)) {
      throw new InvalidNotificationDataError(
        'telegramChatId must be a numeric Telegram identifier.',
      );
    }

    const now = input.connectedAt ?? new Date();

    return new TelegramConnectionDomain({
      id: -1,
      userId: input.userId,
      telegramUserId,
      telegramChatId,
      telegramUsername: input.telegramUsername?.trim() || null,
      telegramFirstName: input.telegramFirstName?.trim() || null,
      isEnabled: input.isEnabled ?? true,
      connectedAt: now,
      createdBy,
      createdAt: now,
    });
  }

  static fromPersistence(
    input: TelegramConnectionProps,
  ): TelegramConnectionDomain {
    return new TelegramConnectionDomain(input);
  }
}
