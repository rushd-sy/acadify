import type { NotificationType } from 'dtos';
import type { NotificationDomainEvent, NotificationEventType } from '../events';

export interface NotificationTemplate {
  type: NotificationType;
  title: string;
  message: string;
  metadata: Record<string, unknown>;
}

export interface OutstandingTelegramDeliveryJob {
  notificationId: number;
  userId: number;
  telegramChatId: string;
  type: NotificationType;
  title: string;
  message: string;
  eventId: string;
  eventType: NotificationEventType;
  eventKey: string;
}

export interface NotificationEventProcessingResult {
  eventId: string;
  eventType: NotificationEventType;
  eventKey: string;
  recipientCount: number;
  createdCount: number;
  duplicateCount: number;
  outstandingTelegramJobs: OutstandingTelegramDeliveryJob[];
}

export function buildNotificationEventKey(
  event: Pick<NotificationDomainEvent, 'eventType' | 'eventId'>,
): string {
  return `${event.eventType}:${event.eventId}`;
}
