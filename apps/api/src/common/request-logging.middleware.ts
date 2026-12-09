import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';

@Injectable()
export class RequestLoggingMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(request: Request, response: Response, next: NextFunction): void {
    const startedAt = Date.now();
    response.on('finish', () => {
      const safePath = request.path.replace(
        /\/handover\/[^/]+/gi,
        '/handover/[redacted]',
      );
      this.logger.log(
        `${request.method} ${safePath} ${response.statusCode} ${Date.now() - startedAt}ms`,
      );
    });
    next();
  }
}
