import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import {
  DuplicateNotificationError,
  NotificationDomainError,
  NotificationNotFoundError,
  NotificationRecipientNotFoundError,
  TelegramAccountAlreadyLinkedError,
  TelegramIntegrationNotConfiguredError,
  TelegramNotConnectedError,
} from '../domain/notification.errors';

@Catch(NotificationDomainError)
export class NotificationDomainExceptionFilter implements ExceptionFilter<NotificationDomainError> {
  catch(exception: NotificationDomainError, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof TelegramIntegrationNotConfiguredError) {
      response.status(503).json({
        statusCode: 503,
        message: exception.message,
        error: 'Service Unavailable',
      });
      return;
    }

    if (
      exception instanceof DuplicateNotificationError ||
      exception instanceof TelegramAccountAlreadyLinkedError ||
      exception instanceof TelegramNotConnectedError
    ) {
      response.status(409).json({
        statusCode: 409,
        message: exception.message,
        error: 'Conflict',
      });
      return;
    }

    if (
      exception instanceof NotificationNotFoundError ||
      exception instanceof NotificationRecipientNotFoundError
    ) {
      response.status(404).json({
        statusCode: 404,
        message: exception.message,
        error: 'Not Found',
      });
      return;
    }

    response.status(400).json({
      statusCode: 400,
      message: exception.message,
      error: 'Bad Request',
    });
  }
}
