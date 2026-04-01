import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();

      // Our domain exceptions already have { error: { code, message } } shape
      if (typeof body === 'object' && body !== null && 'error' in body) {
        return response.status(status).json(body);
      }

      // Generic NestJS HttpException (e.g. NotFoundException thrown directly)
      return response.status(status).json({
        error: {
          code: 'HTTP_ERROR',
          message: typeof body === 'string' ? body : JSON.stringify(body),
        },
      });
    }

    this.logger.error(exception);
    return response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
      },
    });
  }
}
