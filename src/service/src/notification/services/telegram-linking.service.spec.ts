import { TelegramApiClient } from '../../telegram';
import { TelegramConnectionRepository } from '../data/telegram-connection.repository';
import {
  TelegramIntegrationNotConfiguredError,
  TelegramNotConnectedError,
} from '../domain/notification.errors';
import { TelegramConnectionDomain } from '../domain/telegram-connection.domain';
import { TelegramConnectionMapper } from '../mappers/telegram-connection.mapper';
import {
  TELEGRAM_MESSAGES,
  TelegramLinkingService,
  hashTelegramLinkToken,
} from './telegram-linking.service';

describe('TelegramLinkingService', () => {
  function createService() {
    const repositoryMocks = {
      createLinkTokenReplacingPending: jest.fn(),
      consumeTokenAndLinkAccount: jest.fn(),
      findActiveByUserId: jest.fn(),
      updateEnabledPreference: jest.fn(),
      disconnectByUserId: jest.fn(),
    };

    const telegramClientMocks = {
      isBotConfigured: jest.fn().mockReturnValue(true),
      hasBotToken: jest.fn().mockReturnValue(true),
      getBotUsername: jest.fn().mockReturnValue('AcadifyBot'),
      getLinkTokenTtlMinutes: jest.fn().mockReturnValue(10),
      buildDeepLink: jest.fn(
        (token: string) => `https://t.me/AcadifyBot?start=${token}`,
      ),
      sendMessage: jest.fn().mockResolvedValue({
        messageId: 1,
        chatId: '9001',
        date: 1700000000,
      }),
    };

    const mapper = new TelegramConnectionMapper();
    const service = new TelegramLinkingService(
      repositoryMocks as unknown as TelegramConnectionRepository,
      mapper,
      telegramClientMocks as unknown as TelegramApiClient,
    );

    return { service, repositoryMocks, telegramClientMocks };
  }

  describe('createLink', () => {
    it('stores only the SHA-256 hash in the database and returns the raw token in the deep link', async () => {
      const { service, repositoryMocks } = createService();
      repositoryMocks.createLinkTokenReplacingPending.mockResolvedValue(
        undefined,
      );

      const result = await service.createLink(12);

      expect(result.deepLink).toMatch(
        /^https:\/\/t\.me\/AcadifyBot\?start=([A-Za-z0-9_-]{43})$/,
      );
      const rawToken = result.deepLink.split('start=')[1];
      const expectedHash = hashTelegramLinkToken(rawToken);

      expect(
        repositoryMocks.createLinkTokenReplacingPending,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 12,
          tokenHash: expectedHash,
          expiresAt: result.expiresAt,
        }),
      );
      expect(expectedHash).not.toBe(rawToken);
    });

    it('throws TelegramIntegrationNotConfiguredError when bot credentials are missing', async () => {
      const { service, telegramClientMocks } = createService();
      telegramClientMocks.isBotConfigured.mockReturnValue(false);

      await expect(service.createLink(12)).rejects.toBeInstanceOf(
        TelegramIntegrationNotConfiguredError,
      );
    });
  });

  describe('handleWebhookUpdate', () => {
    it('consumes a valid /start token, links the account, and sends a bilingual confirmation message', async () => {
      const { service, repositoryMocks, telegramClientMocks } = createService();
      const rawToken = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq';
      const createdAt = new Date('2026-12-23T22:00:00.000Z');

      repositoryMocks.consumeTokenAndLinkAccount.mockResolvedValue({
        status: 'LINKED',
        connection: TelegramConnectionDomain.fromPersistence({
          id: 1,
          userId: 12,
          telegramUserId: '5001234567',
          telegramChatId: '5001234567',
          telegramUsername: 'mohammad',
          telegramFirstName: 'Mohammad',
          isEnabled: true,
          createdBy: 12,
          createdAt,
        }),
      });

      await service.handleWebhookUpdate({
        update_id: 101,
        message: {
          message_id: 55,
          from: {
            id: 5001234567,
            is_bot: false,
            first_name: 'Mohammad',
            username: 'mohammad',
          },
          chat: {
            id: 5001234567,
            type: 'private',
          },
          text: `/start ${rawToken}`,
        },
      });

      expect(repositoryMocks.consumeTokenAndLinkAccount).toHaveBeenCalledWith({
        tokenHash: hashTelegramLinkToken(rawToken),
        telegramUserId: '5001234567',
        telegramChatId: '5001234567',
        telegramUsername: 'mohammad',
        telegramFirstName: 'Mohammad',
      });
      expect(telegramClientMocks.sendMessage).toHaveBeenCalledWith({
        chatId: '5001234567',
        text: TELEGRAM_MESSAGES.LINK_SUCCESS,
      });
    });

    it('notifies the user when the Telegram account is already linked to another Acadify account', async () => {
      const { service, repositoryMocks, telegramClientMocks } = createService();
      const rawToken = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq';

      repositoryMocks.consumeTokenAndLinkAccount.mockResolvedValue({
        status: 'TELEGRAM_ALREADY_LINKED',
      });

      await service.handleWebhookUpdate({
        update_id: 102,
        message: {
          message_id: 56,
          from: { id: 5001234567, is_bot: false, first_name: 'Mohammad' },
          chat: { id: 5001234567, type: 'private' },
          text: `/start ${rawToken}`,
        },
      });

      expect(telegramClientMocks.sendMessage).toHaveBeenCalledWith({
        chatId: '5001234567',
        text: TELEGRAM_MESSAGES.ALREADY_LINKED_TO_OTHER_ACCOUNT,
      });
    });

    it('sends concurrent conflict message when two links for the same user race', async () => {
      const { service, repositoryMocks, telegramClientMocks } = createService();
      const rawToken = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq';

      repositoryMocks.consumeTokenAndLinkAccount.mockResolvedValue({
        status: 'CONCURRENT_LINK_CONFLICT',
      });

      await service.handleWebhookUpdate({
        update_id: 1020,
        message: {
          message_id: 560,
          from: { id: 5001234567, is_bot: false, first_name: 'Mohammad' },
          chat: { id: 5001234567, type: 'private' },
          text: `/start ${rawToken}`,
        },
      });

      expect(telegramClientMocks.sendMessage).toHaveBeenCalledWith({
        chatId: '5001234567',
        text: TELEGRAM_MESSAGES.CONCURRENT_LINK_CONFLICT,
      });
    });

    it('sends an invalid/expired reply when token is expired, consumed, or malformed', async () => {
      const { service, repositoryMocks, telegramClientMocks } = createService();

      await service.handleWebhookUpdate({
        update_id: 103,
        message: {
          message_id: 57,
          from: { id: 5001234567, is_bot: false },
          chat: { id: 5001234567, type: 'private' },
          text: '/start short',
        },
      });

      expect(repositoryMocks.consumeTokenAndLinkAccount).not.toHaveBeenCalled();
      expect(telegramClientMocks.sendMessage).toHaveBeenCalledWith({
        chatId: '5001234567',
        text: TELEGRAM_MESSAGES.INVALID_OR_EXPIRED_TOKEN,
      });
    });

    it('ignores /start commands sent from group chats or bots without consuming tokens', async () => {
      const { service, repositoryMocks, telegramClientMocks } = createService();
      const rawToken = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq';

      await service.handleWebhookUpdate({
        update_id: 104,
        message: {
          message_id: 58,
          from: { id: 5001234567, is_bot: false },
          chat: { id: -100999888, type: 'supergroup' },
          text: `/start ${rawToken}`,
        },
      });

      await service.handleWebhookUpdate({
        update_id: 105,
        message: {
          message_id: 59,
          from: { id: 5001234567, is_bot: true },
          chat: { id: 5001234567, type: 'private' },
          text: `/start ${rawToken}`,
        },
      });

      expect(repositoryMocks.consumeTokenAndLinkAccount).not.toHaveBeenCalled();
      expect(telegramClientMocks.sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('settings, preferences, and disconnection', () => {
    it('returns disconnected settings when user has no active connection', async () => {
      const { service, repositoryMocks } = createService();
      repositoryMocks.findActiveByUserId.mockResolvedValue(null);

      await expect(service.getSettings(12)).resolves.toEqual({
        telegramConnected: false,
        telegramEnabled: false,
        telegramUsername: null,
        connectedAt: null,
      });
    });

    it('toggles telegramEnabled preference when connected and throws TelegramNotConnectedError when disconnected', async () => {
      const { service, repositoryMocks } = createService();
      const createdAt = new Date('2026-12-23T22:00:00.000Z');

      repositoryMocks.updateEnabledPreference.mockResolvedValueOnce(
        TelegramConnectionDomain.fromPersistence({
          id: 1,
          userId: 12,
          telegramUserId: '5001234567',
          telegramChatId: '5001234567',
          telegramUsername: 'mohammad',
          telegramFirstName: 'Mohammad',
          isEnabled: false,
          createdBy: 12,
          createdAt,
        }),
      );

      await expect(
        service.updateSettings(12, { telegramEnabled: false }),
      ).resolves.toEqual({
        telegramConnected: true,
        telegramEnabled: false,
        telegramUsername: 'mohammad',
        connectedAt: createdAt,
      });

      repositoryMocks.updateEnabledPreference.mockResolvedValueOnce(null);
      await expect(
        service.updateSettings(12, { telegramEnabled: true }),
      ).rejects.toBeInstanceOf(TelegramNotConnectedError);
    });

    it('disconnects active Telegram connection and returns disconnected settings', async () => {
      const { service, repositoryMocks } = createService();
      repositoryMocks.disconnectByUserId.mockResolvedValue(true);

      await expect(service.disconnect(12)).resolves.toEqual({
        telegramConnected: false,
        telegramEnabled: false,
        telegramUsername: null,
        connectedAt: null,
      });
      expect(repositoryMocks.disconnectByUserId).toHaveBeenCalledWith(12, 12);
    });
  });
});
