import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import type { TelegramConfig } from './interfaces/telegram.interfaces';
import { TelegramApiClient } from './telegram-api.client';
import { redactTelegramSecrets } from './telegram.config';
import { TELEGRAM_CONFIG_TOKEN, TELEGRAM_DEFAULTS } from './telegram.constants';

@Injectable()
export class TelegramWebhookRegistrar implements OnApplicationBootstrap {
  private readonly logger = new Logger(TelegramWebhookRegistrar.name);

  constructor(
    @Inject(TELEGRAM_CONFIG_TOKEN)
    private readonly config: TelegramConfig,
    private readonly telegramClient: TelegramApiClient,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.webhookUrl) {
      return;
    }

    try {
      await this.registerConfiguredWebhook();
    } catch (error) {
      const rawMessage =
        error instanceof Error ? error.message : 'Unknown error';
      this.logger.error(
        `Failed to register Telegram webhook on startup: ${redactTelegramSecrets(
          rawMessage,
          [this.config.botToken, this.config.webhookSecret],
        )}`,
      );
    }
  }

  async registerConfiguredWebhook(): Promise<boolean> {
    if (!this.config.webhookUrl || !this.config.webhookSecret) {
      return false;
    }

    await this.telegramClient.setWebhook({
      url: this.config.webhookUrl,
      secretToken: this.config.webhookSecret,
      allowedUpdates: TELEGRAM_DEFAULTS.ALLOWED_WEBHOOK_UPDATES,
    });

    const parsedUrl = new URL(this.config.webhookUrl);
    this.logger.log(
      `Registered Telegram webhook at ${parsedUrl.origin}${parsedUrl.pathname}`,
    );
    return true;
  }
}
