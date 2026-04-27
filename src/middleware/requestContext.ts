import type { NextFunction, Request, Response } from 'express';
import { v7 as uuidv7 } from 'uuid';
import { config } from '../config.js';
import { type AppLogger, childLoggerForRequest, parseCloudTraceContext } from '../logger.js';

declare module 'express-serve-static-core' {
  interface Request {
    id: string;
    traceId: string | null;
    logger: AppLogger;
  }
}

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  const requestId = uuidv7();
  const trace = parseCloudTraceContext(req.header('x-cloud-trace-context') ?? undefined);
  const projectId = config.GOOGLE_CLOUD_PROJECT;

  req.id = requestId;
  req.traceId = trace.traceId;
  req.logger = childLoggerForRequest({ requestId, trace, projectId });

  res.setHeader('X-Request-Id', requestId);
  if (trace.traceId) {
    res.setHeader('X-Trace-Id', trace.traceId);
  }

  res.on('finish', () => {
    const durationNs = process.hrtime.bigint() - start;
    const durationMs = Number(durationNs / 1_000_000n);
    req.logger.event('request.completed', {
      method: req.method,
      path: req.originalUrl ?? req.url,
      status: res.statusCode,
      duration_ms: durationMs,
      ip: req.ip,
      user_agent: req.header('user-agent') ?? null,
    });
  });

  next();
}
