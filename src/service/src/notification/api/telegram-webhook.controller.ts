import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  TelegramWebhookSecretGuard,
  TelegramWebhookUpdateDto,
} from '../../telegram';
import { TelegramLinkingService } from '../services/telegram-linking.service';

@Controller('api/telegram')
export class TelegramWebhookController {
  constructor(
    private readonly telegramLinkingService: TelegramLinkingService,
  ) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  @UseGuards(TelegramWebhookSecretGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async handleWebhook(
    @Body() update: TelegramWebhookUpdateDto,
  ): Promise<{ ok: true }> {
    await this.telegramLinkingService.handleWebhookUpdate(update);
    return { ok: true };
  }
}
