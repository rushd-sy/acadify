import {
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { TelegramConfig } from '../interfaces/telegram.interfaces';
import { TELEGRAM_WEBHOOK_SECRET_HEADER } from '../telegram.constants';
import { TelegramWebhookSecretGuard } from './telegram-webhook-secret.guard';

function buildHttpContext(
  headers: Record<string, string | string[] | undefined>,
): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ headers }),
    }),
  } as unknown as ExecutionContext;
}

describe('TelegramWebhookSecretGuard', () => {
  const configuredSecret = 'valid_webhook_secret_token_12345';
  const baseConfig: TelegramConfig = {
    botToken: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi',
    botUsername: 'AcadifyBot',
    webhookSecret: configuredSecret,
    webhookUrl: null,
    linkTokenTtlMinutes: 10,
    httpTimeoutMs: 5000,
  };

  it('allows requests with matching secret header', () => {
    const guard = new TelegramWebhookSecretGuard(baseConfig);
    const context = buildHttpContext({
      [TELEGRAM_WEBHOOK_SECRET_HEADER]: configuredSecret,
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('rejects requests with missing, wrong, or array secret headers', () => {
    const guard = new TelegramWebhookSecretGuard(baseConfig);

    expect(() => guard.canActivate(buildHttpContext({}))).toThrow(
      UnauthorizedException,
    );

    expect(() =>
      guard.canActivate(
        buildHttpContext({
          [TELEGRAM_WEBHOOK_SECRET_HEADER]: 'wrong_secret_token_12345',
        }),
      ),
    ).toThrow(UnauthorizedException);

    expect(() =>
      guard.canActivate(
        buildHttpContext({
          [TELEGRAM_WEBHOOK_SECRET_HEADER]: [configuredSecret],
        }),
      ),
    ).toThrow(UnauthorizedException);
  });

  it('throws ServiceUnavailableException when webhook secret is not configured', () => {
    const guard = new TelegramWebhookSecretGuard({
      ...baseConfig,
      webhookSecret: null,
    });

    expect(() =>
      guard.canActivate(
        buildHttpContext({
          [TELEGRAM_WEBHOOK_SECRET_HEADER]: configuredSecret,
        }),
      ),
    ).toThrow(ServiceUnavailableException);
  });
});
