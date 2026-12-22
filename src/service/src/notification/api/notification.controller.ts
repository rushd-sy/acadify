import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
  PaginatedNotificationsDto,
  ReadAllNotificationsResultDto,
  UnreadCountDto,
} from 'dtos';
import type { AuthenticatedRequest } from '../../auth/api/types/authenticated-request.type';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { NotificationDomainExceptionFilter } from '../filters/notification-domain-exception.filter';
import { NotificationService } from '../services/notification.service';

@UseGuards(JwtAuthGuard)
@UseFilters(NotificationDomainExceptionFilter)
@Controller('api/notifications')
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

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
