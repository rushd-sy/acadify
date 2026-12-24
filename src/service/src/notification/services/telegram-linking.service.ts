import { createHash, randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  NotificationSettingsDto,
  TelegramLinkDto,
  UpdateNotificationSettingsDto,
} from 'dtos';
import {
  TelegramApiClient,
  TelegramConfigurationError,
  TelegramWebhookUpdateDto,
  redactTelegramSecrets,
} from '../../telegram';
import { TelegramConnectionRepository } from '../data/telegram-connection.repository';
import {
  TelegramIntegrationNotConfiguredError,
  TelegramNotConnectedError,
} from '../domain/notification.errors';
import { TelegramConnectionDomain } from '../domain/telegram-connection.domain';
import { TelegramConnectionMapper } from '../mappers/telegram-connection.mapper';

const RAW_TOKEN_BYTE_LENGTH = 32;
const VALID_START_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;
const START_COMMAND_PATTERN = /^\/start(?:@([A-Za-z0-9_]+))?(?:\s+(.+))?$/s;

export const TELEGRAM_MESSAGES = {
  WELCOME_WITHOUT_TOKEN:
    'Welcome to Acadify Notifications! To link your account, open Notification Settings in Acadify and click "Connect Telegram".',
  LINK_SUCCESS:
    'Your Acadify account has been successfully connected to Telegram. You will now receive notifications here.',
  INVALID_OR_EXPIRED_TOKEN:
    'This linking link is invalid or has expired. Please generate a new link from Acadify Notification Settings.',
  ALREADY_LINKED_TO_OTHER_ACCOUNT:
    'This Telegram account is already linked to another Acadify account. Please disconnect it from the other account first.',
} as const;

export function generateRawTelegramLinkToken(): string {
  return randomBytes(RAW_TOKEN_BYTE_LENGTH).toString('base64url');
}

export function hashTelegramLinkToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

@Injectable()
export class TelegramLinkingService {
  private readonly logger = new Logger(TelegramLinkingService.name);

  constructor(
    private readonly repository: TelegramConnectionRepository,
    private readonly mapper: TelegramConnectionMapper,
    private readonly telegramClient: TelegramApiClient,
  ) {}

  async createLink(userId: number): Promise<TelegramLinkDto> {
    if (!this.telegramClient.isBotConfigured()) {
      throw new TelegramIntegrationNotConfiguredError(
        'Telegram bot integration is not configured (TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME are required).',
      );
    }

    const now = new Date();
    const ttlMinutes = this.telegramClient.getLinkTokenTtlMinutes();
    const expiresAt = new Date(now.getTime() + ttlMinutes * 60_000);
    const rawToken = generateRawTelegramLinkToken();
    const tokenHash = hashTelegramLinkToken(rawToken);

    let deepLink: string;
    try {
      deepLink = this.telegramClient.buildDeepLink(rawToken);
    } catch (error) {
      if (error instanceof TelegramConfigurationError) {
        throw new TelegramIntegrationNotConfiguredError(error.message);
      }
      throw error;
    }

    await this.repository.createLinkTokenReplacingPending({
      userId,
      tokenHash,
      expiresAt,
      now,
    });

    return {
      deepLink,
      expiresAt,
    };
  }

  async disconnect(userId: number): Promise<NotificationSettingsDto> {
    await this.repository.disconnectByUserId(userId, userId);
    return this.mapper.toSettingsDto(null);
  }

  async getSettings(userId: number): Promise<NotificationSettingsDto> {
    const connection = await this.repository.findActiveByUserId(userId);
    return this.mapper.toSettingsDto(connection);
  }

  async updateSettings(
    userId: number,
    dto: UpdateNotificationSettingsDto,
  ): Promise<NotificationSettingsDto> {
    const updated = await this.repository.updateEnabledPreference(
      userId,
      dto.telegramEnabled,
      userId,
    );

    if (!updated) {
      throw new TelegramNotConnectedError();
    }

    return this.mapper.toSettingsDto(updated);
  }

  async getActiveDeliverableConnection(
    userId: number,
  ): Promise<TelegramConnectionDomain | null> {
    const connection = await this.repository.findActiveByUserId(userId);
    if (!connection || !connection.isEnabled) {
      return null;
    }
    return connection;
  }

  async handleWebhookUpdate(update: TelegramWebhookUpdateDto): Promise<void> {
    const message = update.message;
    if (!message || typeof message.text !== 'string') {
      return;
    }

    const commandMatch = START_COMMAND_PATTERN.exec(message.text.trim());
    if (!commandMatch) {
      return;
    }

    const mentionedBot = commandMatch[1];
    const configuredBotUsername = this.telegramClient.getBotUsername();
    if (
      mentionedBot &&
      configuredBotUsername &&
      mentionedBot.toLowerCase() !== configuredBotUsername.toLowerCase()
    ) {
      return;
    }

    // Only accept private 1:1 human chats so group chats or bots cannot hijack personal notifications.
    if (
      message.chat.type !== 'private' ||
      !message.from ||
      message.from.is_bot === true
    ) {
      return;
    }

    const chatId = String(message.chat.id);
    const rawToken = commandMatch[2]?.trim() ?? '';

    if (!rawToken) {
      await this.sendSafeReply(chatId, TELEGRAM_MESSAGES.WELCOME_WITHOUT_TOKEN);
      return;
    }

    if (!VALID_START_TOKEN_PATTERN.test(rawToken)) {
      await this.sendSafeReply(
        chatId,
        TELEGRAM_MESSAGES.INVALID_OR_EXPIRED_TOKEN,
      );
      return;
    }

    const tokenHash = hashTelegramLinkToken(rawToken);
    const result = await this.repository.consumeTokenAndLinkAccount({
      tokenHash,
      telegramUserId: String(message.from.id),
      telegramChatId: chatId,
      telegramUsername: message.from.username?.trim() || null,
      telegramFirstName: message.from.first_name?.trim() || null,
    });

    if (result.status === 'LINKED') {
      await this.sendSafeReply(chatId, TELEGRAM_MESSAGES.LINK_SUCCESS);
      return;
    }

    if (result.status === 'TELEGRAM_ALREADY_LINKED') {
      await this.sendSafeReply(
        chatId,
        TELEGRAM_MESSAGES.ALREADY_LINKED_TO_OTHER_ACCOUNT,
      );
      return;
    }

    await this.sendSafeReply(
      chatId,
      TELEGRAM_MESSAGES.INVALID_OR_EXPIRED_TOKEN,
    );
  }

  private async sendSafeReply(chatId: string, text: string): Promise<void> {
    if (!this.telegramClient.hasBotToken()) {
      this.logger.warn(
        'Cannot send Telegram reply because TELEGRAM_BOT_TOKEN is not configured.',
      );
      return;
    }

    try {
      await this.telegramClient.sendMessage({ chatId, text });
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(
        `Failed to send Telegram reply: ${redactTelegramSecrets(rawMessage)}`,
      );
    }
  }
}
