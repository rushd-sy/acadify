import { createHash, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { TelegramConfig } from '../interfaces/telegram.interfaces';
import {
  TELEGRAM_CONFIG_TOKEN,
  TELEGRAM_WEBHOOK_SECRET_HEADER,
} from '../telegram.constants';

@Injectable()
export class TelegramWebhookSecretGuard implements CanActivate {
  constructor(
    @Inject(TELEGRAM_CONFIG_TOKEN)
    private readonly config: TelegramConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const expectedSecret = this.config.webhookSecret;
    if (!expectedSecret) {
      throw new ServiceUnavailableException(
        'Telegram webhook secret is not configured.',
      );
    }

    const request = context.switchToHttp().getRequest<Request>();
    const headerValue = request.headers[TELEGRAM_WEBHOOK_SECRET_HEADER];

    if (typeof headerValue !== 'string' || headerValue.length === 0) {
      throw new UnauthorizedException('Invalid Telegram webhook secret.');
    }

    const providedDigest = createHash('sha256')
      .update(headerValue, 'utf8')
      .digest();
    const expectedDigest = createHash('sha256')
      .update(expectedSecret, 'utf8')
      .digest();

    const isMatch =
      timingSafeEqual(providedDigest, expectedDigest) &&
      headerValue.length === expectedSecret.length;

    if (!isMatch) {
      throw new UnauthorizedException('Invalid Telegram webhook secret.');
    }

    return true;
  }
}
