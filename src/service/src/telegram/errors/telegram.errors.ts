export abstract class TelegramError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class TelegramConfigurationError extends TelegramError {}

export interface TelegramApiErrorDetails {
  method: string;
  statusCode: number | null;
  errorCode: number | null;
  description: string;
  retryAfterSeconds?: number | null;
  cause?: unknown;
}

export class TelegramApiError extends TelegramError {
  readonly method: string;
  readonly statusCode: number | null;
  readonly errorCode: number | null;
  readonly description: string;
  readonly retryAfterSeconds: number | null;
  readonly isRateLimited: boolean;
  readonly isPermanent: boolean;

  constructor(details: TelegramApiErrorDetails) {
    super(
      `Telegram API ${details.method} failed: ${details.description}${
        details.errorCode !== null ? ` (code ${details.errorCode})` : ''
      }`,
    );
    this.method = details.method;
    this.statusCode = details.statusCode;
    this.errorCode = details.errorCode;
    this.description = details.description;
    this.retryAfterSeconds = details.retryAfterSeconds ?? null;

    const code = details.errorCode ?? details.statusCode;
    this.isRateLimited = code === 429;
    this.isPermanent =
      code !== null && code >= 400 && code < 500 && code !== 429;

    if (details.cause !== undefined) {
      this.cause = details.cause;
    }
  }
}
