import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import {
  TeacherFeedbackAssignmentNotFoundError,
  TeacherFeedbackDomainError,
} from '../domain/teacher-feedback.errors';
import type { Response } from 'express';

@Catch(TeacherFeedbackDomainError)
export class TeacherFeedbackDomainExceptionFilter implements ExceptionFilter<TeacherFeedbackDomainError> {
  catch(exception: TeacherFeedbackDomainError, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof TeacherFeedbackAssignmentNotFoundError) {
      response.status(403).json({
        statusCode: 403,
        message: exception.message,
        error: 'Forbidden',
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
