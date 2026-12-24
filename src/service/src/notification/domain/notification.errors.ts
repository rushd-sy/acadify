export abstract class NotificationDomainError extends Error {}

export class DuplicateNotificationError extends NotificationDomainError {
  constructor(userId: number, eventKey: string) {
    super(
      `Notification for user ${userId} and event key "${eventKey}" already exists.`,
    );
  }
}

export class NotificationNotFoundError extends NotificationDomainError {
  constructor(id: number) {
    super(`Notification with ID ${id} was not found.`);
  }
}

export class NotificationRecipientNotFoundError extends NotificationDomainError {
  constructor(userId: number) {
    super(`Notification recipient user with ID ${userId} was not found.`);
  }
}

export class InvalidNotificationDataError extends NotificationDomainError {
  constructor(message: string) {
    super(message);
  }
}

export class TelegramNotConnectedError extends NotificationDomainError {
  constructor() {
    super('No active Telegram connection exists for this account.');
  }
}

export class TelegramAccountAlreadyLinkedError extends NotificationDomainError {
  constructor() {
    super(
      'This Telegram account is already linked to another Acadify account.',
    );
  }
}

export class TelegramIntegrationNotConfiguredError extends NotificationDomainError {
  constructor(
    message = 'Telegram bot integration is not configured on the server.',
  ) {
    super(message);
  }
}
