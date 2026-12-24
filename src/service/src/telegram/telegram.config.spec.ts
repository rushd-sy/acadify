import { TelegramConfigurationError } from './errors/telegram.errors';
import { loadTelegramConfig, redactTelegramSecrets } from './telegram.config';
import { TELEGRAM_DEFAULTS } from './telegram.constants';

describe('loadTelegramConfig', () => {
  it('returns safe defaults when Telegram environment variables are unset or empty', () => {
    const config = loadTelegramConfig({
      TELEGRAM_BOT_TOKEN: '',
      TELEGRAM_BOT_USERNAME: '   ',
      TELEGRAM_WEBHOOK_SECRET: '',
      TELEGRAM_WEBHOOK_URL: '',
    });

    expect(config).toEqual({
      botToken: null,
      botUsername: null,
      webhookSecret: null,
      webhookUrl: null,
      linkTokenTtlMinutes: TELEGRAM_DEFAULTS.LINK_TOKEN_TTL_MINUTES,
      httpTimeoutMs: TELEGRAM_DEFAULTS.HTTP_TIMEOUT_MS,
    });
  });

  it('normalizes @ prefix on bot username and parses valid values', () => {
    const config = loadTelegramConfig({
      TELEGRAM_BOT_TOKEN: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi',
      TELEGRAM_BOT_USERNAME: '@AcadifyNotifyBot',
      TELEGRAM_WEBHOOK_SECRET: 'super_secret_webhook_token_12345',
      TELEGRAM_WEBHOOK_URL: 'https://api.acadify.example/api/telegram/webhook',
      TELEGRAM_LINK_TOKEN_TTL_MINUTES: '15',
      TELEGRAM_HTTP_TIMEOUT_MS: '8000',
    });

    expect(config.botUsername).toBe('AcadifyNotifyBot');
    expect(config.linkTokenTtlMinutes).toBe(15);
    expect(config.httpTimeoutMs).toBe(8000);
    expect(config.webhookUrl).toBe(
      'https://api.acadify.example/api/telegram/webhook',
    );
  });

  it('requires bot token and webhook secret when webhook URL is set', () => {
    expect(() =>
      loadTelegramConfig({
        TELEGRAM_WEBHOOK_URL: 'https://example.com/api/telegram/webhook',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_BOT_TOKEN: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi',
        TELEGRAM_WEBHOOK_URL: 'https://example.com/api/telegram/webhook',
      }),
    ).toThrow(TelegramConfigurationError);
  });

  it('rejects non-HTTPS or invalid webhook URLs', () => {
    expect(() =>
      loadTelegramConfig({
        TELEGRAM_BOT_TOKEN: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi',
        TELEGRAM_WEBHOOK_SECRET: 'super_secret_webhook_token_12345',
        TELEGRAM_WEBHOOK_URL: 'http://example.com/api/telegram/webhook',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_BOT_TOKEN: '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi',
        TELEGRAM_WEBHOOK_SECRET: 'super_secret_webhook_token_12345',
        TELEGRAM_WEBHOOK_URL: 'not-a-url',
      }),
    ).toThrow(TelegramConfigurationError);
  });

  it('rejects invalid bot token, bot username, webhook secret, and integer env ranges', () => {
    expect(() =>
      loadTelegramConfig({
        TELEGRAM_BOT_TOKEN: 'not-a-valid-token',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_BOT_USERNAME: 'bad!',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_WEBHOOK_SECRET: 'too_short',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_WEBHOOK_SECRET: 'invalid secret with spaces!',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_LINK_TOKEN_TTL_MINUTES: '0',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_LINK_TOKEN_TTL_MINUTES: 'abc',
      }),
    ).toThrow(TelegramConfigurationError);

    expect(() =>
      loadTelegramConfig({
        TELEGRAM_HTTP_TIMEOUT_MS: '100',
      }),
    ).toThrow(TelegramConfigurationError);
  });

  it('redacts bot tokens and webhook secrets from URLs and error strings', () => {
    const token = '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
    const secret = 'super_secret_webhook_token_12345';
    const raw = `Request to https://api.telegram.org/bot${token}/sendMessage failed (token=${token}, secret=${secret})`;

    const sanitized = redactTelegramSecrets(raw, [token, secret]);
    expect(sanitized).not.toContain(token);
    expect(sanitized).not.toContain(secret);
    expect(sanitized).toContain('bot[REDACTED]');
  });
});
