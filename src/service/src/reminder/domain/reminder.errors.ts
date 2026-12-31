export abstract class ReminderDomainError extends Error {}

export class InvalidReminderDataError extends ReminderDomainError {
  constructor(message: string) {
    super(message);
  }
}

export class ReminderNotFoundError extends ReminderDomainError {
  constructor(id: number) {
    super(`Reminder with ID ${id} was not found.`);
  }
}

export class DuplicateReminderHandlerError extends ReminderDomainError {
  constructor(type: string) {
    super(`A reminder handler is already registered for type "${type}".`);
  }
}

export class ReminderHandlerNotFoundError extends ReminderDomainError {
  constructor(type: string) {
    super(`No reminder handler is registered for type "${type}".`);
  }
}

export class ReminderConfigurationError extends ReminderDomainError {
  constructor(message: string) {
    super(message);
  }
}
