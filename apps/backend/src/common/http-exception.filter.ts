import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';

export interface RequestWithId extends Request {
  requestId?: string;
}

interface ErrorBody {
  code?: string;
  message?: string | string[];
  details?: unknown;
  retryAfterSeconds?: number;
}

const STATUS_CODE_MAP: Record<number, string> = {
  400: 'INVALID_INPUT',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<RequestWithId>();
    const res = ctx.getResponse<Response>();
    const requestId = req.requestId ?? 'unknown';

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      const body: ErrorBody = typeof raw === 'string' ? { message: raw } : (raw as ErrorBody);
      const code = body.code ?? STATUS_CODE_MAP[status] ?? 'HTTP_ERROR';
      const message = Array.isArray(body.message)
        ? body.message.join('; ')
        : (body.message ?? exception.message);

      const error: Record<string, unknown> = { code, message };
      if (body.details !== undefined) error.details = body.details;
      if (body.retryAfterSeconds !== undefined) {
        error.retryAfterSeconds = body.retryAfterSeconds;
        res.setHeader('Retry-After', String(body.retryAfterSeconds));
      }

      res.status(status).json({ error, requestId });
      return;
    }

    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected internal error occurred.',
      },
      requestId,
    });
  }
}
