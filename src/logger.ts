import pino, { type Logger as PinoLogger } from 'pino';
import { config, isRunningOnCloudRun } from './config.js';

const SEVERITY_BY_LEVEL: Record<string, string> = {
  trace: 'DEBUG',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
  fatal: 'CRITICAL',
};

const baseOptions: pino.LoggerOptions = {
  level: config.LOG_LEVEL,
  messageKey: 'message',
  formatters: {
    level(label) {
      return { severity: SEVERITY_BY_LEVEL[label] ?? 'DEFAULT', level: label };
    },
  },
  timestamp: pino.stdTimeFunctions.isoTime,
};

const transport = isRunningOnCloudRun()
  ? undefined
  : pino.transport({
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
    });

const destination =
  process.env.NODE_ENV === 'test' ? pino.destination({ dest: 2, sync: true }) : undefined;

const baseLogger = destination ? pino(baseOptions, destination) : pino(baseOptions, transport);

export interface AppLogger extends PinoLogger {
  event(eventType: string, payload?: Record<string, unknown>, message?: string): void;
}

function attachEvent(logger: PinoLogger): AppLogger {
  const enriched = logger as AppLogger;
  enriched.event = function event(
    eventType: string,
    payload: Record<string, unknown> = {},
    message?: string,
  ): void {
    this.info({ event_type: eventType, ...payload }, message ?? eventType);
  };
  return enriched;
}

export const logger: AppLogger = attachEvent(baseLogger);

export interface TraceContext {
  traceId: string | null;
  spanId: string | null;
  sampled: boolean;
}

export function parseCloudTraceContext(header: string | undefined): TraceContext {
  if (!header) return { traceId: null, spanId: null, sampled: false };
  const match = header.match(/^([a-f0-9]+)\/(\d+)(?:;o=([01]))?$/i);
  if (!match) return { traceId: null, spanId: null, sampled: false };
  const [, traceId, spanId, sampledFlag] = match;
  return {
    traceId: traceId ?? null,
    spanId: spanId ?? null,
    sampled: sampledFlag === '1',
  };
}

export function childLoggerForRequest(opts: {
  requestId: string;
  trace: TraceContext;
  projectId: string | undefined;
}): AppLogger {
  const bindings: Record<string, unknown> = { request_id: opts.requestId };
  if (opts.trace.traceId && opts.projectId) {
    bindings['logging.googleapis.com/trace'] =
      `projects/${opts.projectId}/traces/${opts.trace.traceId}`;
    bindings['logging.googleapis.com/trace_sampled'] = opts.trace.sampled;
  }
  if (opts.trace.spanId) {
    bindings['logging.googleapis.com/spanId'] = opts.trace.spanId;
  }
  return attachEvent(baseLogger.child(bindings));
}
