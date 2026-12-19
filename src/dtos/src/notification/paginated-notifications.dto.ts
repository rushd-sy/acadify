import { NotificationDto } from './notification.dto';

export class PaginatedNotificationsDto {
  items!: NotificationDto[];
  total!: number;
  page!: number;
  limit!: number;
  totalPages!: number;
}
