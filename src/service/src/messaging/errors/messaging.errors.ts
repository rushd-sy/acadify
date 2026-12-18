import {
  formatAmqpReplyMetadata,
  getSafeAmqpReplyText,
  isRecognizedAmqpReplyCode,
  normalizeAmqpReplyCode,
} from '../messaging.diagnostics';

const CUSTOM_INSPECT_SYMBOL = Symbol.for('nodejs.util.inspect.custom');

export class MessagingError extends Error {
  constructor(message: string, _options?: { cause?: unknown }) {
    super(message);
    this.name = new.target.name;
  }

  toJSON(): Record<string, unknown> {
    return {
      name: this.name,
      message: this.message,
    };
  }

  [CUSTOM_INSPECT_SYMBOL](): string {
    return `${this.name}: ${this.message}`;
  }
}

export class MessagingConfigurationError extends MessagingError {}

export class MessagingValidationError extends MessagingError {}

export class MessagingConnectionError extends MessagingError {}

export class MessagingSerializationError extends MessagingError {}

export class MessagingTimeoutError extends MessagingError {}

export class MessagingUnroutableError extends MessagingError {
  declare public readonly exchange: string;
  declare public readonly routingKey: string;
  public readonly replyCode: number;
  public readonly replyText: string;

  constructor(params: {
    exchange: string;
    routingKey: string;
    replyCode: number;
    replyText: string;
  }) {
    const safeReplyCode = normalizeAmqpReplyCode(params.replyCode);
    const safeReplyText = getSafeAmqpReplyText(safeReplyCode);
    super(
      `Message could not be routed to any queue (${formatAmqpReplyMetadata(safeReplyCode)})`,
    );
    Object.defineProperty(this, 'exchange', {
      value: params.exchange,
      enumerable: false,
      writable: false,
      configurable: false,
    });
    Object.defineProperty(this, 'routingKey', {
      value: params.routingKey,
      enumerable: false,
      writable: false,
      configurable: false,
    });
    this.replyCode = safeReplyCode;
    this.replyText = safeReplyText;
  }

  override toJSON(): Record<string, unknown> {
    if (isRecognizedAmqpReplyCode(this.replyCode)) {
      return {
        ...super.toJSON(),
        replyCode: this.replyCode,
        replyText: this.replyText,
      };
    }

    return {
      ...super.toJSON(),
      category: 'broker_returned',
      replyText: this.replyText,
    };
  }
}

export class MessagingPublishError extends MessagingError {
  public readonly attempts: number;

  constructor(message: string, attempts: number, cause?: unknown) {
    super(message, { cause });
    this.attempts = attempts;
  }

  override toJSON(): Record<string, unknown> {
    return {
      ...super.toJSON(),
      attempts: this.attempts,
    };
  }
}

export class MessagingPublishOutcomeUnknownError extends MessagingPublishError {
  declare public readonly eventId: string;

  constructor(
    message: string,
    attempts: number,
    eventId: string,
    cause?: unknown,
  ) {
    super(message, attempts, cause);
    Object.defineProperty(this, 'eventId', {
      value: eventId,
      enumerable: false,
      writable: false,
      configurable: false,
    });
  }
}

export class MessagingConsumerRegistrationError extends MessagingError {}
