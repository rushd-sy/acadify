import { NotificationType } from './notification-type.enum';
import { TelegramDeliveryStatus } from './telegram-delivery-status.enum';

export class NotificationDto {
  id!: number;
  userId!: number;
  type!: NotificationType;
  title!: string;
  message!: string;
  eventKey!: string;
  metadata!: Record<string, unknown> | null;
  isRead!: boolean;
  readAt!: Date | null;
  telegramStatus!: TelegramDeliveryStatus;
  telegramSentAt!: Date | null;
  telegramError!: string | null;
  createdAt!: Date;
}
