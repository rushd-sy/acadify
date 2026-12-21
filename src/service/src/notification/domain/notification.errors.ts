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
