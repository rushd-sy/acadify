export class MessagingError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class MessagingConfigurationError extends MessagingError {}

export class MessagingValidationError extends MessagingError {}

export class MessagingConnectionError extends MessagingError {}

export class MessagingSerializationError extends MessagingError {}

export class MessagingTimeoutError extends MessagingError {}

export class MessagingUnroutableError extends MessagingError {
  public readonly exchange: string;
  public readonly routingKey: string;
  public readonly replyCode: number;
  public readonly replyText: string;

  constructor(params: {
    exchange: string;
    routingKey: string;
    replyCode: number;
    replyText: string;
  }) {
    super(
      `Message could not be routed to any queue (exchange="${params.exchange}", routingKey="${params.routingKey}", replyCode=${params.replyCode}, replyText="${params.replyText}")`,
    );
    this.exchange = params.exchange;
    this.routingKey = params.routingKey;
    this.replyCode = params.replyCode;
    this.replyText = params.replyText;
  }
}

export class MessagingPublishError extends MessagingError {
  public readonly attempts: number;

  constructor(message: string, attempts: number, cause?: unknown) {
    super(message, { cause });
    this.attempts = attempts;
  }
}

export class MessagingConsumerRegistrationError extends MessagingError {}
