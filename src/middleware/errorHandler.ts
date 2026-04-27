import type { NextFunction, Request, Response } from 'express';
import { isHttpError } from '../types/http.js';

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const httpError = isHttpError(err);
  const status = httpError ? err.status : 500;
  const exposed = httpError ? err.expose : false;
  const message = exposed && err instanceof Error ? err.message : 'Internal Server Error';

  const errorClass = err instanceof Error ? err.name : 'UnknownError';
  const stack = err instanceof Error ? err.stack : undefined;
  const cause = err instanceof Error && 'cause' in err ? err.cause : undefined;

  req.logger.error(
    {
      event_type: 'error',
      error_class: errorClass,
      error_message: err instanceof Error ? err.message : String(err),
      stack,
      cause,
      method: req.method,
      path: req.originalUrl ?? req.url,
      status,
    },
    'request.error',
  );

  if (res.headersSent) {
    return;
  }

  res.status(status).json({
    error: {
      message,
      traceId: req.traceId,
      requestId: req.id,
    },
  });
}
