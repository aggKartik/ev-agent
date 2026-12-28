import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Response } from 'express';

export class ApiError extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly runId?: string,
  ) {
    super(message, status);
  }
}

@Catch()
export class ProblemFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) {
      response.end();
      return;
    }
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const title = STATUS_CODES[status] ?? 'Request failed';
    const code =
      error instanceof ApiError
        ? error.code
        : title.toUpperCase().replaceAll(' ', '_');
    if (status === 401) response.set('WWW-Authenticate', 'Bearer');
    response
      .status(status)
      .set('Cache-Control', 'private, no-store')
      .type('application/problem+json')
      .json({
        type: `https://ev-agent.com/problems/${code.toLowerCase().replaceAll('_', '-')}`,
        title,
        status,
        code,
        detail: error instanceof ApiError ? error.message : title,
        runId: error instanceof ApiError ? error.runId : undefined,
      });
  }
}
