import {
  ArgumentMetadata,
  ArgumentsHost,
  ValidationPipe,
} from '@nestjs/common';
import { Role } from 'dtos';
import type { AuthenticatedRequest } from '../../auth/api/types/authenticated-request.type';
import { TelegramWebhookUpdateDto } from '../../telegram';
import { TelegramNotConnectedError } from '../domain/notification.errors';
import { NotificationDomainExceptionFilter } from '../filters/notification-domain-exception.filter';
import { NotificationService } from '../services/notification.service';
import { TelegramLinkingService } from '../services/telegram-linking.service';
import { NotificationController } from './notification.controller';
import { TelegramWebhookController } from './telegram-webhook.controller';

describe('Telegram & Notification Settings Controllers', () => {
  const authenticatedReq = {
    user: {
      id: 42,
      email: 'student@acadify.test',
      role: Role.STUDENT,
    },
  } as AuthenticatedRequest;

  it('delegates link, disconnect, getSettings, and updateSettings using authenticated user ID', async () => {
    const notificationService = {} as NotificationService;
    const telegramLinkingMocks = {
      createLink: jest.fn().mockResolvedValue({
        deepLink: 'https://t.me/AcadifyBot?start=token123',
        expiresAt: new Date('2026-12-23T22:10:00.000Z'),
      }),
      disconnect: jest.fn().mockResolvedValue({
        telegramConnected: false,
        telegramEnabled: false,
        telegramUsername: null,
        connectedAt: null,
      }),
      getSettings: jest.fn().mockResolvedValue({
        telegramConnected: true,
        telegramEnabled: true,
        telegramUsername: 'acadify_user',
        connectedAt: new Date('2026-12-23T22:00:00.000Z'),
      }),
      updateSettings: jest.fn().mockResolvedValue({
        telegramConnected: true,
        telegramEnabled: false,
        telegramUsername: 'acadify_user',
        connectedAt: new Date('2026-12-23T22:00:00.000Z'),
      }),
    };

    const controller = new NotificationController(
      notificationService,
      telegramLinkingMocks as unknown as TelegramLinkingService,
    );

    await controller.createTelegramLink(authenticatedReq);
    expect(telegramLinkingMocks.createLink).toHaveBeenCalledWith(42);

    await controller.getSettings(authenticatedReq);
    expect(telegramLinkingMocks.getSettings).toHaveBeenCalledWith(42);

    await controller.updateSettings(authenticatedReq, {
      telegramEnabled: false,
    });
    expect(telegramLinkingMocks.updateSettings).toHaveBeenCalledWith(42, {
      telegramEnabled: false,
    });

    await controller.disconnectTelegram(authenticatedReq);
    expect(telegramLinkingMocks.disconnect).toHaveBeenCalledWith(42);
  });

  it('validates realistic Telegram webhook payloads (with extra Telegram fields) and delegates to TelegramLinkingService', async () => {
    const telegramLinkingMocks = {
      handleWebhookUpdate: jest.fn().mockResolvedValue(undefined),
    };

    const webhookController = new TelegramWebhookController(
      telegramLinkingMocks as unknown as TelegramLinkingService,
    );
    const pipe = new ValidationPipe({ transform: true, whitelist: true });
    const metadata: ArgumentMetadata = {
      type: 'body',
      metatype: TelegramWebhookUpdateDto,
    };

    const rawTelegramPayload = {
      update_id: 8899001,
      message: {
        message_id: 120,
        date: 1700000100,
        from: {
          id: 5001234567,
          is_bot: false,
          first_name: 'Mohammad',
          username: 'mohammad',
          language_code: 'ar',
        },
        chat: {
          id: 5001234567,
          first_name: 'Mohammad',
          username: 'mohammad',
          type: 'private',
        },
        text: '/start ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq',
        entities: [{ offset: 0, length: 6, type: 'bot_command' }],
      },
    };

    const transformed = (await pipe.transform(
      rawTelegramPayload,
      metadata,
    )) as TelegramWebhookUpdateDto;

    const response = await webhookController.handleWebhook(transformed);

    expect(response).toEqual({ ok: true });
    expect(telegramLinkingMocks.handleWebhookUpdate).toHaveBeenCalledTimes(1);
    const [calledUpdate] = telegramLinkingMocks.handleWebhookUpdate.mock
      .calls[0] as [TelegramWebhookUpdateDto];
    expect(calledUpdate.update_id).toBe(8899001);
    expect(calledUpdate.message?.text).toBe(
      '/start ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopq',
    );
  });

  it('maps TelegramNotConnectedError to HTTP 404 Not Found', () => {
    const filter = new NotificationDomainExceptionFilter();
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(new TelegramNotConnectedError(), host);

    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      message: 'No active Telegram connection exists for this account.',
      error: 'Not Found',
    });
  });
});
