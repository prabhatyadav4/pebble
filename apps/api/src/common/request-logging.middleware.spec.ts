import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RequestLoggingMiddleware } from './request-logging.middleware';

describe('RequestLoggingMiddleware', () => {
  it('redacts one-time handover codes from request paths', () => {
    let finishRequest: (() => void) | undefined;
    const response = {
      statusCode: 200,
      on: jest.fn((_event: string, callback: () => void) => {
        finishRequest = callback;
      }),
    } as unknown as Response;
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
    const next = jest.fn() as NextFunction;

    new RequestLoggingMiddleware().use(
      {
        method: 'GET',
        path: '/handover/escrow-id.secret-token',
      } as unknown as Request,
      response,
      next,
    );
    finishRequest?.();

    expect(next).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining('/handover/[redacted]'),
    );
    expect(log.mock.calls.flat().join(' ')).not.toContain('secret-token');
    log.mockRestore();
  });
});
