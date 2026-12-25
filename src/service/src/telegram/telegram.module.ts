import { Module } from '@nestjs/common';
import { TelegramWebhookSecretGuard } from './guards/telegram-webhook-secret.guard';
import { TelegramApiClient } from './telegram-api.client';
import { TelegramWebhookRegistrar } from './telegram-webhook.registrar';
import { loadTelegramConfig } from './telegram.config';
import { TELEGRAM_CONFIG_TOKEN } from './telegram.constants';

@Module({
  providers: [
    {
      provide: TELEGRAM_CONFIG_TOKEN,
      useFactory: () => loadTelegramConfig(),
    },
    TelegramApiClient,
    TelegramWebhookSecretGuard,
    TelegramWebhookRegistrar,
  ],
  exports: [
    TELEGRAM_CONFIG_TOKEN,
    TelegramApiClient,
    TelegramWebhookSecretGuard,
  ],
})
export class TelegramModule {}
