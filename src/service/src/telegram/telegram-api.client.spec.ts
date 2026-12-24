import {
  TelegramApiError,
  TelegramConfigurationError,
} from './errors/telegram.errors';
import type { TelegramConfig } from './interfaces/telegram.interfaces';
import { TelegramApiClient } from './telegram-api.client';

describe('TelegramApiClient', () => {
  const botToken = '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghi';
  const webhookSecret = 'webhook_secret_1234567890';
  const baseConfig: TelegramConfig = {
    botToken,
    botUsername: 'AcadifyBot',
    webhookSecret,
    webhookUrl: null,
    linkTokenTtlMinutes: 10,
    httpTimeoutMs: 5000,
  };

  let fetchSpy: jest.SpyInstance<Promise<Response>, Parameters<typeof fetch>>;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('builds a valid Telegram Deep Link', () => {
    const client = new TelegramApiClient(baseConfig);
    const link = client.buildDeepLink('abcDEF_123-xyz4567890');

    expect(link).toBe('https://t.me/AcadifyBot?start=abcDEF_123-xyz4567890');
  });

  it('throws TelegramConfigurationError when building deep link without credentials or invalid payload', () => {
    const unconfiguredClient = new TelegramApiClient({
      ...baseConfig,
      botToken: null,
    });
    expect(() =>
      unconfiguredClient.buildDeepLink('valid_token_1234567890'),
    ).toThrow(TelegramConfigurationError);

    const client = new TelegramApiClient(baseConfig);
    expect(() => client.buildDeepLink('invalid token!')).toThrow(
      TelegramConfigurationError,
    );
  });

  it('sends messages as-is without trimming caller formatting and rejects empty/whitespace text', async () => {
    const mockResponse = {
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          ok: true,
          result: {
            message_id: 42,
            date: 1700000000,
            chat: { id: 987654321 },
          },
        }),
    } as unknown as Response;
    fetchSpy.mockResolvedValue(mockResponse);

    const client = new TelegramApiClient(baseConfig);
    const formattedText = '  Hello from Acadify\n';
    const result = await client.sendMessage({
      chatId: '987654321',
      text: formattedText,
    });

    expect(result).toEqual({
      messageId: 42,
      chatId: '987654321',
      date: 1700000000,
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      `https://api.telegram.org/bot${botToken}/sendMessage`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          chat_id: '987654321',
          text: formattedText,
        }),
      }),
    );

    await expect(
      client.sendMessage({ chatId: '987654321', text: '   \n\t  ' }),
    ).rejects.toBeInstanceOf(TelegramConfigurationError);
  });

  it('maps 429 rate-limit errors with retryAfterSeconds and redacts secrets', async () => {
    const rateLimitResponse = {
      ok: false,
      status: 429,
      statusText: 'Too Many Requests',
      json: () =>
        Promise.resolve({
          ok: false,
          error_code: 429,
          description: `Too Many Requests for bot${botToken}: retry after 12`,
          parameters: { retry_after: 12 },
        }),
    } as unknown as Response;
    fetchSpy.mockResolvedValue(rateLimitResponse);

    const client = new TelegramApiClient(baseConfig);

    await expect(
      client.sendMessage({ chatId: '987654321', text: 'Ping' }),
    ).rejects.toMatchObject({
      isRateLimited: true,
      isPermanent: false,
      retryAfterSeconds: 12,
    });

    try {
      await client.sendMessage({ chatId: '987654321', text: 'Ping' });
    } catch (error) {
      expect(error).toBeInstanceOf(TelegramApiError);
      expect((error as Error).message).not.toContain(botToken);
      expect((error as Error).message).toContain('bot[REDACTED]');
    }
  });

  it('maps other 4xx responses to permanent TelegramApiError', async () => {
    const forbiddenResponse = {
      ok: false,
      status: 403,
      statusText: 'Forbidden',
      json: () =>
        Promise.resolve({
          ok: false,
          error_code: 403,
          description: 'Forbidden: bot was blocked by the user',
        }),
    } as unknown as Response;
    fetchSpy.mockResolvedValue(forbiddenResponse);

    const client = new TelegramApiClient(baseConfig);

    await expect(
      client.sendMessage({ chatId: '987654321', text: 'Ping' }),
    ).rejects.toMatchObject({
      isRateLimited: false,
      isPermanent: true,
      errorCode: 403,
    });
  });

  it('redacts tokens on network failures and omits raw cause chain', async () => {
    fetchSpy.mockRejectedValue(
      new Error(
        `fetch failed for https://api.telegram.org/bot${botToken}/sendMessage with ${webhookSecret}`,
      ),
    );

    const client = new TelegramApiClient(baseConfig);

    try {
      await client.sendMessage({ chatId: '987654321', text: 'Ping' });
      fail('Expected TelegramApiError to be thrown');
    } catch (error) {
      expect(error).toBeInstanceOf(TelegramApiError);
      const apiError = error as TelegramApiError;
      expect(apiError.description).not.toContain(botToken);
      expect(apiError.description).not.toContain(webhookSecret);
      expect(apiError.description).toContain('bot[REDACTED]');
      expect(apiError.cause).toBeUndefined();
      expect(apiError.isRateLimited).toBe(false);
      expect(apiError.isPermanent).toBe(false);
    }
  });
});
