import { Inject, Injectable } from '@nestjs/common';
import {
  TelegramApiError,
  TelegramConfigurationError,
} from './errors/telegram.errors';
import type {
  TelegramBotProfile,
  TelegramConfig,
  TelegramSendMessageParams,
  TelegramSentMessage,
  TelegramSetWebhookParams,
} from './interfaces/telegram.interfaces';
import { redactTelegramSecrets } from './telegram.config';
import {
  TELEGRAM_CONFIG_TOKEN,
  TELEGRAM_DEFAULTS,
  TELEGRAM_LIMITS,
} from './telegram.constants';

interface TelegramApiEnvelope<TResult> {
  ok: boolean;
  result?: TResult;
  error_code?: number;
  description?: string;
  parameters?: {
    retry_after?: number;
  };
}

interface RawTelegramMessage {
  message_id: number;
  date: number;
  chat: {
    id: number;
  };
}

interface RawTelegramUser {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
}

const START_PAYLOAD_PATTERN = new RegExp(
  `^[A-Za-z0-9_-]{1,${TELEGRAM_LIMITS.START_PAYLOAD_MAX_LENGTH}}$`,
);

@Injectable()
export class TelegramApiClient {
  constructor(
    @Inject(TELEGRAM_CONFIG_TOKEN)
    private readonly config: TelegramConfig,
  ) {}

  isBotConfigured(): boolean {
    return Boolean(this.config.botToken && this.config.botUsername);
  }

  hasBotToken(): boolean {
    return Boolean(this.config.botToken);
  }

  getBotUsername(): string | null {
    return this.config.botUsername;
  }

  getLinkTokenTtlMinutes(): number {
    return this.config.linkTokenTtlMinutes;
  }

  buildDeepLink(startPayload: string): string {
    if (!this.config.botToken || !this.config.botUsername) {
      throw new TelegramConfigurationError(
        'Telegram bot integration is not configured (TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME are required).',
      );
    }

    if (!START_PAYLOAD_PATTERN.test(startPayload)) {
      throw new TelegramConfigurationError(
        `Telegram start payload must be 1-${TELEGRAM_LIMITS.START_PAYLOAD_MAX_LENGTH} characters using only letters, digits, "_" or "-".`,
      );
    }

    return `${TELEGRAM_DEFAULTS.DEEP_LINK_BASE_URL}/${this.config.botUsername}?start=${startPayload}`;
  }

  async sendMessage(
    params: TelegramSendMessageParams,
  ): Promise<TelegramSentMessage> {
    const chatId = params.chatId.trim();
    const text = params.text.trim();

    if (!chatId) {
      throw new TelegramConfigurationError(
        'Telegram chatId cannot be empty when sending a message.',
      );
    }

    if (!text) {
      throw new TelegramConfigurationError(
        'Telegram message text cannot be empty.',
      );
    }

    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
    };

    if (params.parseMode) {
      payload.parse_mode = params.parseMode;
    }

    if (params.disableWebPagePreview !== undefined) {
      payload.link_preview_options = {
        is_disabled: params.disableWebPagePreview,
      };
    }

    const result = await this.callApi<RawTelegramMessage>(
      'sendMessage',
      payload,
    );

    return {
      messageId: result.message_id,
      chatId: String(result.chat.id),
      date: result.date,
    };
  }

  async setWebhook(params: TelegramSetWebhookParams): Promise<void> {
    const payload: Record<string, unknown> = {
      url: params.url,
      allowed_updates: [
        ...(params.allowedUpdates ?? TELEGRAM_DEFAULTS.ALLOWED_WEBHOOK_UPDATES),
      ],
    };

    if (params.secretToken) {
      payload.secret_token = params.secretToken;
    }

    if (params.dropPendingUpdates !== undefined) {
      payload.drop_pending_updates = params.dropPendingUpdates;
    }

    await this.callApi<boolean>('setWebhook', payload);
  }

  async deleteWebhook(dropPendingUpdates = false): Promise<void> {
    await this.callApi<boolean>('deleteWebhook', {
      drop_pending_updates: dropPendingUpdates,
    });
  }

  async getMe(): Promise<TelegramBotProfile> {
    const result = await this.callApi<RawTelegramUser>('getMe');
    return {
      id: String(result.id),
      isBot: result.is_bot,
      firstName: result.first_name,
      username: result.username ?? null,
    };
  }

  private async callApi<TResult>(
    method: string,
    payload?: Record<string, unknown>,
  ): Promise<TResult> {
    if (!this.config.botToken) {
      throw new TelegramConfigurationError(
        'TELEGRAM_BOT_TOKEN is not configured.',
      );
    }

    const url = `${this.config.apiBaseUrl}/bot${this.config.botToken}/${method}`;
    let response: Response;

    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: AbortSignal.timeout(this.config.httpTimeoutMs),
      });
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : 'Network request failed';
      throw new TelegramApiError({
        method,
        statusCode: null,
        errorCode: null,
        description: redactTelegramSecrets(rawMessage, [
          this.config.botToken,
          this.config.webhookSecret,
        ]),
        cause: error,
      });
    }

    let envelope: TelegramApiEnvelope<TResult> | null = null;
    try {
      envelope = (await response.json()) as TelegramApiEnvelope<TResult>;
    } catch {
      envelope = null;
    }

    if (
      !response.ok ||
      !envelope ||
      !envelope.ok ||
      envelope.result === undefined
    ) {
      const rawDescription =
        envelope?.description ??
        `HTTP ${response.status} ${response.statusText || 'Error'}`.trim();

      const retryAfter =
        typeof envelope?.parameters?.retry_after === 'number' &&
        envelope.parameters.retry_after > 0
          ? envelope.parameters.retry_after
          : null;

      throw new TelegramApiError({
        method,
        statusCode: response.status,
        errorCode: envelope?.error_code ?? response.status,
        description: redactTelegramSecrets(rawDescription, [
          this.config.botToken,
          this.config.webhookSecret,
        ]),
        retryAfterSeconds: retryAfter,
      });
    }

    return envelope.result;
  }
}
