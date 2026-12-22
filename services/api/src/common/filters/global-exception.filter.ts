import { randomUUID } from 'node:crypto';
import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

// Cannot reach the server, timed out, connection closed, or no connection free in the pool.
const UNREACHABLE = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024']);
const isUnreachable = (e: unknown) =>
  e instanceof Prisma.PrismaClientInitializationError || (e instanceof Prisma.PrismaClientKnownRequestError && UNREACHABLE.has(e.code));

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const headerId = request.headers?.['x-request-id'];
    const requestId = (Array.isArray(headerId) ? headerId[0] : headerId) || randomUUID();
    if (typeof response?.setHeader === 'function') response.setHeader('x-request-id', requestId);

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      // A string response (ThrottlerException, for one) still gets the code of its status, never INTERNAL_SERVER_ERROR.
      code = HttpStatus[status] ?? code;
      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const obj = res as Record<string, unknown>;
        code = (obj.code as string) ?? HttpStatus[status] ?? code;
        message = Array.isArray(obj.message)
          ? 'Validation failed'
          : ((obj.message as string) ?? message);
        if (Array.isArray(obj.message)) {
          details = obj.message;
        }
      }
    } else if (isUnreachable(exception)) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      code = 'DATABASE_UNAVAILABLE';
      message = 'Database service is currently unavailable';
      // The code tells a busy connection pool (P2024) apart from a server that cannot be reached.
      this.logger.error(`[${requestId}] Database unavailable (${(exception as { code?: string }).code ?? 'initialization'}) on ${request.method} ${request.url}`);
    } else {
      this.logger.error(
        `[${requestId}] Unhandled exception on ${request.method} ${request.url}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json({
      data: null,
      meta: {
        requestId,
        timestamp: new Date().toISOString(),
      },
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    });
  }
}
