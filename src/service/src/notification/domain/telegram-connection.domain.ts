import { TraceableDomain } from '../../utils/traceable.domain';

export interface TelegramConnectionProps {
  id: number;
  userId: number;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  isEnabled: boolean;
  createdBy: number;
  createdAt: Date;
  updatedBy?: number;
  updatedAt?: Date;
  archivedAt?: Date;
}

export class TelegramConnectionDomain extends TraceableDomain {
  id: number;
  userId: number;
  telegramUserId: string;
  telegramChatId: string;
  telegramUsername: string | null;
  telegramFirstName: string | null;
  isEnabled: boolean;

  private constructor(input: TelegramConnectionProps) {
    super(input);
    this.id = input.id;
    this.userId = input.userId;
    this.telegramUserId = input.telegramUserId;
    this.telegramChatId = input.telegramChatId;
    this.telegramUsername = input.telegramUsername;
    this.telegramFirstName = input.telegramFirstName;
    this.isEnabled = input.isEnabled;
  }

  static fromPersistence(
    input: TelegramConnectionProps,
  ): TelegramConnectionDomain {
    return new TelegramConnectionDomain(input);
  }
}
