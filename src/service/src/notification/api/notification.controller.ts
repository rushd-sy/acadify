import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseFilters,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  NotificationDto,
  NotificationQueryDto,
  NotificationSettingsDto,
  PaginatedNotificationsDto,
  ReadAllNotificationsResultDto,
  TelegramLinkDto,
  UnreadCountDto,
  UpdateNotificationSettingsDto,
} from 'dtos';
import type { AuthenticatedRequest } from '../../auth/api/types/authenticated-request.type';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { NotificationDomainExceptionFilter } from '../filters/notification-domain-exception.filter';
import { NotificationService } from '../services/notification.service';
import { TelegramLinkingService } from '../services/telegram-linking.service';

@UseGuards(JwtAuthGuard)
@UseFilters(NotificationDomainExceptionFilter)
@Controller('api/notifications')
export class NotificationController {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly telegramLinkingService: TelegramLinkingService,
  ) {}

  @Get()
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  getNotifications(
    @Req() req: AuthenticatedRequest,
    @Query() query: NotificationQueryDto,
  ): Promise<PaginatedNotificationsDto> {
    return this.notificationService.getUserNotifications(req.user.id, query);
  }

  @Get('unread-count')
  getUnreadCount(@Req() req: AuthenticatedRequest): Promise<UnreadCountDto> {
    return this.notificationService.getUnreadCount(req.user.id);
  }

  @Get('settings')
  getSettings(
    @Req() req: AuthenticatedRequest,
  ): Promise<NotificationSettingsDto> {
    return this.telegramLinkingService.getSettings(req.user.id);
  }

  @Patch('settings')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  updateSettings(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateNotificationSettingsDto,
  ): Promise<NotificationSettingsDto> {
    return this.telegramLinkingService.updateSettings(req.user.id, dto);
  }

  @Post('telegram/link')
  createTelegramLink(
    @Req() req: AuthenticatedRequest,
  ): Promise<TelegramLinkDto> {
    return this.telegramLinkingService.createLink(req.user.id);
  }

  @Delete('telegram/link')
  disconnectTelegram(
    @Req() req: AuthenticatedRequest,
  ): Promise<NotificationSettingsDto> {
    return this.telegramLinkingService.disconnect(req.user.id);
  }

  @Patch('read-all')
  markAllAsRead(
    @Req() req: AuthenticatedRequest,
  ): Promise<ReadAllNotificationsResultDto> {
    return this.notificationService.markAllAsRead(req.user.id);
  }

  @Patch(':id/read')
  markAsRead(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<NotificationDto> {
    return this.notificationService.markAsRead(id, req.user.id);
  }
}
