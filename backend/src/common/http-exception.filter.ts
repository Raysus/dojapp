import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ErrorLogService } from '../error-log/error-log.service';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly errorLog?: ErrorLogService) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<{
      method?: string;
      url?: string;
      route?: { path?: string };
    }>();

    const safeUrl = (request.url ?? '').replace(
      /([?&]token=)[^&]*/g,
      '$1REDACTED',
    );

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const exceptionResponse =
      exception instanceof HttpException ? exception.getResponse() : null;

    const message =
      typeof exceptionResponse === 'string'
        ? exceptionResponse
        : ((exceptionResponse as { message?: string | string[] })?.message ??
          (exception instanceof Error ? exception.message : 'Error interno'));

    if (status >= 500) {
      this.logger.error(
        `${request.method} ${safeUrl} → ${status}`,
        exception instanceof Error ? exception.stack : undefined,
      );
      if (status !== 503) {
        void this.errorLog?.recordApi(
          exception,
          request.method,
          request.route?.path ?? safeUrl,
        );
      }
    } else {
      this.logger.warn(
        `${request.method} ${safeUrl} → ${status}: ${JSON.stringify(message)}`,
      );
    }

    response.status(status).json({
      statusCode: status,
      path: safeUrl,
      timestamp: new Date().toISOString(),
      message,
      ...((exceptionResponse as { code?: string } | null)?.code ===
      'PROCESSOR_AGREEMENT_REQUIRED'
        ? { code: 'PROCESSOR_AGREEMENT_REQUIRED' }
        : {}),
    });
  }
}
