import { NotificationType } from './notification-type.enum';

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
  createdAt!: Date;
}
