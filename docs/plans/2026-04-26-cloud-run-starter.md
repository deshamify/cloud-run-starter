# Cloud Run Starter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a forkable TypeScript Express + Google Cloud Run starter template, single-commit history, ready for the developer to push to GitHub.

**Architecture:** Express 5 on Node 22 with Pino structured logging (Cloud Trace correlated), Zod-validated env config, layered scaffold (routes → services → clients), Docker multi-stage build, Cloud Build GitHub trigger deploy on `production` branch.

**Tech Stack:** TypeScript, Express 5, Pino, Zod, Helmet, CORS, Vitest, Supertest, Biome, Yarn 4 (node-modules linker), Node 22 LTS.

**Reference spec:** `docs/specs/2026-04-26-cloud-run-starter-design.md`.

---

## Special workflow notes

This plan deviates from the standard "frequent commits" pattern in two ways, per user requirement:

1. **No intermediate git commits.** The repository is not initialized as a git repo until the very last task. Every task before that produces edits to an unversioned working tree. The final task does `git init`, `git add .`, `git commit -m "initial system template"` — one commit, total.
2. **No automatic push.** The plan terminates at the local commit. Pushing to GitHub is reserved for the developer to do explicitly.

TDD discipline (write failing test → implement → verify pass) still applies for testable units, but "commit" steps are replaced with "verify file contents and run typecheck/lint as a smoke check."

---

## File map

Project root:
- `package.json` — manifest, scripts, deps
- `tsconfig.json` — TS strict, ES2022, NodeNext
- `.yarnrc.yml` — Yarn 4 with `nodeLinker: node-modules`
- `.gitignore` — node_modules, dist, .env, .yarn caches
- `.dockerignore` — keep build context lean
- `biome.json` — Biome lint+format config
- `Dockerfile` — multi-stage Node 22 build
- `cloudbuild.yaml` — production deploy
- `cloudbuild.main.yaml` — main branch validation (build + test)
- `.env.example` — env var contract
- `LICENSE` — MIT
- `README.md` — human setup guide
- `AGENTS.md` — terse agent operational guide
- `CLAUDE.md` — Claude-specific workflow + Superpowers nudge

Source (`src/`):
- `index.ts` — entry point: env load, listen, SIGTERM
- `app.ts` — Express app construction (importable for tests)
- `config.ts` — Zod env schema + typed config
- `logger.ts` — pino + trace correlation + log.event API
- `middleware/requestContext.ts` — parses trace header, sets req.id, req.logger
- `middleware/errorHandler.ts` — terminal error middleware
- `middleware/notFound.ts` — 404 handler
- `routes/index.ts` — mounts all route modules
- `routes/health.ts` — GET /health
- `routes/hello.ts` — GET /api/hello
- `services/helloService.ts` — example business logic
- `clients/exampleClient.ts` — example external API client
- `types/http.ts` — HttpError class, shared types
- `utils/asyncHandler.ts` — async route wrapper

Scripts (`scripts/`):
- `setup.sh` — one-time GCP bootstrap (gcloud commands)
- `set-secret.sh` — Secret Manager value entry
- `logs.sh` — Cloud Logging query wrapper

Tests (`tests/`):
- `helloService.test.ts` — Vitest unit test
- `hello.route.test.ts` — Vitest + Supertest integration test

---

## Task 1: Project manifest and Yarn 4 setup

**Files:**
- Create: `package.json`, `.yarnrc.yml`, `.gitignore`, `.dockerignore`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "cloud-run-starter",
  "version": "0.1.0",
  "description": "TypeScript Express API template for Google Cloud Run",
  "license": "MIT",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22.0.0"
  },
  "packageManager": "yarn@4.5.3",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/index.js",
    "test": "vitest run",
    "test:watch": "vitest",
    "lint": "biome check .",
    "format": "biome check --write .",
    "typecheck": "tsc -p tsconfig.json --noEmit"
  },
  "dependencies": {
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^5.0.1",
    "helmet": "^8.0.0",
    "pino": "^9.5.0",
    "uuid": "^11.0.3",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@biomejs/biome": "^1.9.4",
    "@types/cors": "^2.8.17",
    "@types/express": "^5.0.0",
    "@types/node": "^22.9.1",
    "@types/supertest": "^6.0.2",
    "@types/uuid": "^10.0.0",
    "pino-pretty": "^11.3.0",
    "supertest": "^7.0.0",
    "tsx": "^4.19.2",
    "typescript": "^5.6.3",
    "vitest": "^2.1.5"
  }
}
```

- [ ] **Step 2: Create `.yarnrc.yml`**

```yaml
nodeLinker: node-modules

enableTelemetry: false
```

- [ ] **Step 3: Create `.gitignore`**

```
node_modules/
dist/
.env
.env.local
.env.*.local

# Yarn 4
.yarn/cache/
.yarn/install-state.gz
.yarn/build-state.yml
.pnp.*

# Editors
.vscode/
.idea/
.DS_Store

# Logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
```

- [ ] **Step 4: Create `.dockerignore`**

```
node_modules
dist
.git
.github
.env
.env.*
!.env.example
.vscode
.idea
*.log
.yarn/cache
.yarn/install-state.gz
docs
tests
**/*.test.ts
README.md
AGENTS.md
CLAUDE.md
```

- [ ] **Step 5: Enable Yarn 4 and install dependencies**

```bash
corepack enable
cd /Users/sitar/code/cloud-run-starter
yarn install
```

Expected: Yarn fetches and installs all dependencies, creates `yarn.lock`. The `node_modules/` directory appears.

If `yarn install` fails because Yarn 4 isn't yet active in the project, run `yarn set version stable` first, then retry.

---

## Task 2: TypeScript and Biome configuration

**Files:**
- Create: `tsconfig.json`, `biome.json`

- [ ] **Step 1: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "declaration": false,
    "sourceMap": true,
    "removeComments": false,
    "isolatedModules": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist", "tests"]
}
```

- [ ] **Step 2: Create `biome.json`**

```json
{
  "$schema": "https://biomejs.dev/schemas/1.9.4/schema.json",
  "organizeImports": { "enabled": true },
  "linter": {
    "enabled": true,
    "rules": {
      "recommended": true,
      "style": {
        "noNonNullAssertion": "off"
      }
    }
  },
  "formatter": {
    "enabled": true,
    "indentStyle": "space",
    "indentWidth": 2,
    "lineWidth": 100
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "single",
      "trailingCommas": "all",
      "semicolons": "always"
    }
  },
  "files": {
    "ignore": ["dist", "node_modules", ".yarn"]
  }
}
```

- [ ] **Step 3: Verify the toolchain**

```bash
yarn typecheck
```

Expected: passes with no files (no `src/` content yet, but no error either). If it errors due to no input files, that's fine — proceed.

---

## Task 3: Type and util foundations

**Files:**
- Create: `src/types/http.ts`, `src/utils/asyncHandler.ts`

- [ ] **Step 1: Create `src/types/http.ts`**

```typescript
export class HttpError extends Error {
  readonly status: number;
  readonly expose: boolean;

  constructor(status: number, message: string, options?: { expose?: boolean; cause?: unknown }) {
    super(message, { cause: options?.cause });
    this.name = 'HttpError';
    this.status = status;
    this.expose = options?.expose ?? status < 500;
  }
}

export function isHttpError(err: unknown): err is HttpError {
  return err instanceof HttpError;
}
```

- [ ] **Step 2: Create `src/utils/asyncHandler.ts`**

```typescript
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export function asyncHandler<P = unknown, ResBody = unknown, ReqBody = unknown, ReqQuery = unknown>(
  handler: (
    req: Request<P, ResBody, ReqBody, ReqQuery>,
    res: Response<ResBody>,
    next: NextFunction,
  ) => Promise<unknown> | unknown,
): RequestHandler<P, ResBody, ReqBody, ReqQuery> {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}
```

- [ ] **Step 3: Typecheck**

```bash
yarn typecheck
```

Expected: passes with no errors.

---

## Task 4: Configuration and env contract

**Files:**
- Create: `src/config.ts`, `.env.example`

- [ ] **Step 1: Create `src/config.ts`**

```typescript
import { z } from 'zod';

const NodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
const LogLevelSchema = z
  .enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal'])
  .default('info');

const ConfigSchema = z.object({
  NODE_ENV: NodeEnvSchema,
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: LogLevelSchema,
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  GOOGLE_CLOUD_PROJECT: z.string().optional(),
  K_SERVICE: z.string().optional(),
});

export type Config = z.infer<typeof ConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = ConfigSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const config: Config = loadConfig();

export function isRunningOnCloudRun(c: Config = config): boolean {
  return Boolean(c.K_SERVICE);
}
```

- [ ] **Step 2: Create `.env.example`**

```
# ---------------------------------------------------------------------------
# Cloud Run Starter — environment variables
#
# This file is the contract: every variable the app expects is documented
# here, plus the Zod schema in src/config.ts validates it at startup.
#
# For local development, copy this file to `.env` and fill in real values.
# `.env` is gitignored.
#
# For production:
# - Non-sensitive values are declared in cloudbuild.yaml (under --set-env-vars)
# - Sensitive values live in Secret Manager and are referenced by name in
#   cloudbuild.yaml (under --set-secrets). Use scripts/set-secret.sh to
#   create or rotate secret values.
#
# DO NOT put real secrets in this file.
# ---------------------------------------------------------------------------

# --- Required ---------------------------------------------------------------

# 'development' | 'test' | 'production'. Locally use 'development'.
NODE_ENV=development

# Port the server binds to. Cloud Run injects PORT automatically; locally
# the default 8080 is fine.
PORT=8080

# 'trace' | 'debug' | 'info' | 'warn' | 'error' | 'fatal'.
# In production keep at 'info'. Use 'debug' locally for verbose output.
LOG_LEVEL=debug

# Your GCP project ID. Used to format Cloud Logging trace references so logs
# correlate with traces. Cloud Run sets this automatically; set it locally
# only if you want logs to appear correlated when running against real GCP.
GOOGLE_CLOUD_PROJECT=

# --- Optional ---------------------------------------------------------------

# Comma-separated list of allowed CORS origins (e.g. https://app.example.com).
# Empty string disables CORS in production. In local dev, '*' is used
# automatically when NODE_ENV=development.
CORS_ORIGINS=

# --- Secrets (production only — DO NOT put real values here) ----------------

# When you add secrets, document them here with a comment explaining what
# they are, then add to src/config.ts schema and cloudbuild.yaml secret
# refs. Use scripts/set-secret.sh to set the value in Secret Manager.
#
# Example:
# # Stripe API key for charge processing. Set via:
# #   scripts/set-secret.sh STRIPE_API_KEY
# STRIPE_API_KEY=
```

- [ ] **Step 3: Typecheck**

```bash
yarn typecheck
```

Expected: passes.

---

## Task 5: Logger with Cloud Trace correlation

**Files:**
- Create: `src/logger.ts`

- [ ] **Step 1: Create `src/logger.ts`**

```typescript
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

const baseLogger = pino(baseOptions, transport);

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
```

- [ ] **Step 2: Typecheck**

```bash
yarn typecheck
```

Expected: passes.

---

## Task 6: Middleware

**Files:**
- Create: `src/middleware/requestContext.ts`, `src/middleware/errorHandler.ts`, `src/middleware/notFound.ts`

- [ ] **Step 1: Create `src/middleware/requestContext.ts`**

```typescript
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
```

- [ ] **Step 2: Create `src/middleware/errorHandler.ts`**

```typescript
import type { NextFunction, Request, Response } from 'express';
import { isHttpError } from '../types/http.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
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
```

- [ ] **Step 3: Create `src/middleware/notFound.ts`**

```typescript
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../types/http.js';

export function notFound(req: Request, _res: Response, next: NextFunction): void {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl ?? req.url}`));
}
```

- [ ] **Step 4: Typecheck**

```bash
yarn typecheck
```

Expected: passes.

---

## Task 7: Service and client examples

**Files:**
- Create: `src/services/helloService.ts`, `src/clients/exampleClient.ts`

- [ ] **Step 1: Create `src/clients/exampleClient.ts`**

```typescript
import type { AppLogger } from '../logger.js';
import { HttpError } from '../types/http.js';

export interface ExampleClientFact {
  fact: string;
  length: number;
}

export interface ExampleClient {
  randomFact(): Promise<ExampleClientFact>;
}

export interface ExampleClientOptions {
  logger: AppLogger;
  fetch?: typeof globalThis.fetch;
  baseUrl?: string;
}

export function createExampleClient(opts: ExampleClientOptions): ExampleClient {
  const fetchImpl = opts.fetch ?? globalThis.fetch;
  const baseUrl = opts.baseUrl ?? 'https://catfact.ninja';

  return {
    async randomFact(): Promise<ExampleClientFact> {
      const url = `${baseUrl}/fact`;
      opts.logger.event('external_api.example.request', { url });

      let response: Response;
      try {
        response = await fetchImpl(url, { headers: { accept: 'application/json' } });
      } catch (cause) {
        opts.logger.event('external_api.example.error', {
          url,
          error_message: cause instanceof Error ? cause.message : String(cause),
        });
        throw new HttpError(502, 'Upstream example API request failed', { cause });
      }

      if (!response.ok) {
        opts.logger.event('external_api.example.non_ok', { url, status: response.status });
        throw new HttpError(502, `Upstream example API returned ${response.status}`);
      }

      const body = (await response.json()) as ExampleClientFact;
      opts.logger.event('external_api.example.response', {
        url,
        status: response.status,
        length: body.length,
      });
      return body;
    },
  };
}
```

- [ ] **Step 2: Create `src/services/helloService.ts`**

```typescript
import type { ExampleClient } from '../clients/exampleClient.js';

export interface HelloGreeting {
  greeting: string;
  fact: string;
}

export interface HelloServiceDeps {
  exampleClient: ExampleClient;
}

export async function greet(deps: HelloServiceDeps, name: string): Promise<HelloGreeting> {
  const trimmed = name.trim();
  const safeName = trimmed.length > 0 ? trimmed : 'world';

  const factResult = await deps.exampleClient.randomFact();

  return {
    greeting: `Hello, ${safeName}!`,
    fact: factResult.fact,
  };
}
```

- [ ] **Step 3: Typecheck**

```bash
yarn typecheck
```

Expected: passes.

---

## Task 8: Routes

**Files:**
- Create: `src/routes/health.ts`, `src/routes/hello.ts`, `src/routes/index.ts`

- [ ] **Step 1: Create `src/routes/health.ts`**

```typescript
import { Router } from 'express';

export const healthRouter: Router = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime_s: Math.round(process.uptime()) });
});
```

- [ ] **Step 2: Create `src/routes/hello.ts`**

```typescript
import { Router } from 'express';
import { z } from 'zod';
import { createExampleClient } from '../clients/exampleClient.js';
import { greet } from '../services/helloService.js';
import { HttpError } from '../types/http.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const QuerySchema = z.object({
  name: z.string().max(64).optional(),
});

export const helloRouter: Router = Router();

helloRouter.get(
  '/hello',
  asyncHandler(async (req, res) => {
    const parsed = QuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new HttpError(400, 'Invalid query parameters');
    }

    const exampleClient = createExampleClient({ logger: req.logger });
    const result = await greet({ exampleClient }, parsed.data.name ?? '');

    res.json(result);
  }),
);
```

- [ ] **Step 3: Create `src/routes/index.ts`**

```typescript
import { Router } from 'express';
import { healthRouter } from './health.js';
import { helloRouter } from './hello.js';

export const apiRouter: Router = Router();
apiRouter.use(helloRouter);

export const rootRouter: Router = Router();
rootRouter.use(healthRouter);
rootRouter.use('/api', apiRouter);
```

- [ ] **Step 4: Typecheck**

```bash
yarn typecheck
```

Expected: passes.

---

## Task 9: App composition

**Files:**
- Create: `src/app.ts`

- [ ] **Step 1: Create `src/app.ts`**

```typescript
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { requestContext } from './middleware/requestContext.js';
import { rootRouter } from './routes/index.js';

export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use(requestContext);
  app.use(helmet());

  const corsOrigins =
    config.NODE_ENV === 'development' && config.CORS_ORIGINS.length === 0
      ? '*'
      : config.CORS_ORIGINS;
  app.use(cors({ origin: corsOrigins, credentials: false }));

  app.use(express.json({ limit: '1mb' }));

  app.use(rootRouter);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
```

- [ ] **Step 2: Typecheck**

```bash
yarn typecheck
```

Expected: passes.

---

## Task 10: Entry point

**Files:**
- Create: `src/index.ts`

- [ ] **Step 1: Create `src/index.ts`**

```typescript
import { createApp } from './app.js';
import { config, isRunningOnCloudRun } from './config.js';
import { logger } from './logger.js';

async function loadDotenvIfLocal(): Promise<void> {
  if (isRunningOnCloudRun()) return;
  const dotenv = await import('dotenv');
  dotenv.config();
}

async function main(): Promise<void> {
  await loadDotenvIfLocal();

  const app = createApp();
  const server = app.listen(config.PORT, () => {
    logger.event('server.started', {
      port: config.PORT,
      node_env: config.NODE_ENV,
      log_level: config.LOG_LEVEL,
    });
  });

  const shutdown = (signal: NodeJS.Signals): void => {
    logger.event('server.shutdown.start', { signal });
    const timer = setTimeout(() => {
      logger.event('server.shutdown.forced', { signal });
      process.exit(1);
    }, 10_000);
    timer.unref();

    server.close((err) => {
      if (err) {
        logger.error({ err }, 'server.shutdown.error');
        process.exit(1);
      }
      logger.event('server.shutdown.done', { signal });
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err }, 'server.fatal');
  process.exit(1);
});
```

- [ ] **Step 2: Typecheck and build**

```bash
yarn typecheck
yarn build
```

Expected: typecheck passes; build emits `dist/` directory containing compiled JS.

- [ ] **Step 3: Smoke test the build locally**

```bash
PORT=8080 NODE_ENV=development LOG_LEVEL=debug node dist/index.js &
sleep 1
curl -s http://localhost:8080/health
curl -s "http://localhost:8080/api/hello?name=test"
kill %1
wait %1 2>/dev/null
```

Expected: `/health` returns `{"status":"ok","uptime_s":...}`. `/api/hello` returns a greeting + a cat fact (or returns a 502 with traceId/requestId if the upstream API is unreachable — both are valid; the integration is wired correctly).

---

## Task 11: Tests

**Files:**
- Create: `tests/helloService.test.ts`, `tests/hello.route.test.ts`, `vitest.config.ts`

- [ ] **Step 1: Create `vitest.config.ts`**

```typescript
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    globals: false,
    testTimeout: 10_000,
  },
});
```

- [ ] **Step 2: Write the failing service test — `tests/helloService.test.ts`**

```typescript
import { describe, expect, it, vi } from 'vitest';
import type { ExampleClient } from '../src/clients/exampleClient.js';
import { greet } from '../src/services/helloService.js';

function makeFakeClient(fact = 'Cats sleep 70% of their lives.'): ExampleClient {
  return {
    randomFact: vi.fn().mockResolvedValue({ fact, length: fact.length }),
  };
}

describe('helloService.greet', () => {
  it('returns a greeting with the name and a fact', async () => {
    const exampleClient = makeFakeClient('Cats have five toes on their front paws.');

    const result = await greet({ exampleClient }, 'Sitar');

    expect(result.greeting).toBe('Hello, Sitar!');
    expect(result.fact).toBe('Cats have five toes on their front paws.');
    expect(exampleClient.randomFact).toHaveBeenCalledTimes(1);
  });

  it('falls back to "world" when the name is empty or whitespace', async () => {
    const exampleClient = makeFakeClient();

    const empty = await greet({ exampleClient }, '');
    const whitespace = await greet({ exampleClient }, '   ');

    expect(empty.greeting).toBe('Hello, world!');
    expect(whitespace.greeting).toBe('Hello, world!');
  });

  it('propagates client errors to the caller', async () => {
    const failingClient: ExampleClient = {
      randomFact: vi.fn().mockRejectedValue(new Error('upstream down')),
    };

    await expect(greet({ exampleClient: failingClient }, 'Sitar')).rejects.toThrow('upstream down');
  });
});
```

- [ ] **Step 3: Run the test (expect pass since service exists)**

```bash
yarn test tests/helloService.test.ts
```

Expected: all three tests pass.

- [ ] **Step 4: Write the route test — `tests/hello.route.test.ts`**

```typescript
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

vi.mock('../src/clients/exampleClient.js', () => ({
  createExampleClient: () => ({
    randomFact: vi.fn().mockResolvedValue({
      fact: 'Cats have five toes on their front paws.',
      length: 39,
    }),
  }),
}));

describe('GET /api/hello', () => {
  let app: import('express').Express;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOG_LEVEL = 'fatal';
    const { createApp } = await import('../src/app.js');
    app = createApp();
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('returns a greeting using the name query param', async () => {
    const response = await request(app).get('/api/hello?name=Sitar');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      greeting: 'Hello, Sitar!',
      fact: 'Cats have five toes on their front paws.',
    });
  });

  it('falls back to "world" when name is omitted', async () => {
    const response = await request(app).get('/api/hello');

    expect(response.status).toBe(200);
    expect(response.body.greeting).toBe('Hello, world!');
  });

  it('returns 400 when name is too long', async () => {
    const longName = 'a'.repeat(65);

    const response = await request(app).get(`/api/hello?name=${longName}`);

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Invalid query parameters');
    expect(response.body.error.requestId).toBeDefined();
  });

  it('returns 200 with status payload at /health', async () => {
    const response = await request(app).get('/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(typeof response.body.uptime_s).toBe('number');
  });

  it('returns 404 with structured error for unknown routes', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.message).toContain('Route not found');
    expect(response.body.error.requestId).toBeDefined();
  });
});
```

- [ ] **Step 5: Run all tests**

```bash
yarn test
```

Expected: all 8 tests pass (3 service + 5 route).

- [ ] **Step 6: Run lint and typecheck**

```bash
yarn lint
yarn typecheck
```

Expected: both pass. If Biome flags any issues, run `yarn format` to auto-fix and re-run.

---

## Task 12: Dockerfile

**Files:**
- Create: `Dockerfile`

- [ ] **Step 1: Create `Dockerfile`**

```dockerfile
# syntax=docker/dockerfile:1.7

# ---- Stage 1: build ---------------------------------------------------------
FROM node:22-bookworm-slim AS builder

WORKDIR /app

ENV YARN_ENABLE_GLOBAL_CACHE=false \
    NODE_ENV=development

RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./

RUN yarn install --immutable

COPY tsconfig.json ./
COPY src ./src

RUN yarn build

# ---- Stage 2: runtime -------------------------------------------------------
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production

RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./

RUN yarn workspaces focus --all --production

COPY --from=builder /app/dist ./dist

USER node

EXPOSE 8080

CMD ["node", "dist/index.js"]
```

- [ ] **Step 2: Build the image locally**

```bash
docker build -t cloud-run-starter:local .
```

Expected: build completes successfully. If `docker` is not available locally, skip this step — Cloud Build will exercise the Dockerfile.

- [ ] **Step 3: Run the container and smoke-test**

```bash
docker run -d --name crs-test -p 8080:8080 -e NODE_ENV=production -e LOG_LEVEL=info cloud-run-starter:local
sleep 2
curl -s http://localhost:8080/health
docker logs crs-test
docker stop crs-test
docker rm crs-test
```

Expected: `/health` returns 200 with status payload. Logs are JSON-structured.

If Docker is not available, note that explicitly and continue — Cloud Build will build the image.

---

## Task 13: Cloud Build configurations

**Files:**
- Create: `cloudbuild.yaml`, `cloudbuild.main.yaml`

- [ ] **Step 1: Create `cloudbuild.main.yaml`**

```yaml
# Triggered on push to `main`. Validates that the project builds and tests pass.
# Does NOT push the image. Does NOT deploy.

steps:
  - id: install
    name: node:22-bookworm-slim
    entrypoint: bash
    args:
      - -c
      - |
        set -euo pipefail
        corepack enable
        yarn install --immutable

  - id: typecheck
    name: node:22-bookworm-slim
    entrypoint: bash
    args:
      - -c
      - |
        set -euo pipefail
        corepack enable
        yarn typecheck

  - id: lint
    name: node:22-bookworm-slim
    entrypoint: bash
    args:
      - -c
      - |
        set -euo pipefail
        corepack enable
        yarn lint

  - id: test
    name: node:22-bookworm-slim
    entrypoint: bash
    args:
      - -c
      - |
        set -euo pipefail
        corepack enable
        yarn test

  - id: docker-build
    name: gcr.io/cloud-builders/docker
    args:
      - build
      - --tag=cloud-run-starter:${SHORT_SHA}
      - .

options:
  logging: CLOUD_LOGGING_ONLY
  machineType: E2_HIGHCPU_8
```

- [ ] **Step 2: Create `cloudbuild.yaml`**

```yaml
# Triggered on push to `production`. Builds the image, pushes to Artifact
# Registry, and deploys to Cloud Run.
#
# Substitution variables (set in the Cloud Build trigger UI; defaults below
# can be overridden per project):
#   _REGION              GCP region (default: us-central1)
#   _AR_REPO             Artifact Registry repository name
#   _SERVICE             Cloud Run service name
#   _SERVICE_ACCOUNT     Cloud Run runtime service account email
#
# Secrets referenced via --set-secrets MUST exist in Secret Manager and the
# runtime service account MUST have roles/secretmanager.secretAccessor for them.

substitutions:
  _REGION: us-central1
  _AR_REPO: cloud-run-starter
  _SERVICE: cloud-run-starter
  _SERVICE_ACCOUNT: cloud-run-starter@${PROJECT_ID}.iam.gserviceaccount.com

steps:
  - id: docker-build
    name: gcr.io/cloud-builders/docker
    args:
      - build
      - --tag=${_REGION}-docker.pkg.dev/${PROJECT_ID}/${_AR_REPO}/${_SERVICE}:${SHORT_SHA}
      - --tag=${_REGION}-docker.pkg.dev/${PROJECT_ID}/${_AR_REPO}/${_SERVICE}:latest
      - .

  - id: docker-push
    name: gcr.io/cloud-builders/docker
    args:
      - push
      - --all-tags
      - ${_REGION}-docker.pkg.dev/${PROJECT_ID}/${_AR_REPO}/${_SERVICE}

  - id: deploy
    name: gcr.io/google.com/cloudsdktool/cloud-sdk:slim
    entrypoint: gcloud
    args:
      - run
      - deploy
      - ${_SERVICE}
      - --image=${_REGION}-docker.pkg.dev/${PROJECT_ID}/${_AR_REPO}/${_SERVICE}:${SHORT_SHA}
      - --region=${_REGION}
      - --platform=managed
      - --allow-unauthenticated
      - --service-account=${_SERVICE_ACCOUNT}
      - --port=8080
      - --memory=512Mi
      - --cpu=1
      - --concurrency=80
      - --timeout=300s
      - --min-instances=0
      - --max-instances=10
      - >-
        --set-env-vars=NODE_ENV=production,LOG_LEVEL=info,CORS_ORIGINS=
      # Add secret references here as you introduce them. Example:
      # --set-secrets=STRIPE_API_KEY=stripe-api-key:latest

images:
  - ${_REGION}-docker.pkg.dev/${PROJECT_ID}/${_AR_REPO}/${_SERVICE}:${SHORT_SHA}
  - ${_REGION}-docker.pkg.dev/${PROJECT_ID}/${_AR_REPO}/${_SERVICE}:latest

options:
  logging: CLOUD_LOGGING_ONLY
  machineType: E2_HIGHCPU_8
```

- [ ] **Step 3: Verify YAML is parseable**

```bash
node -e "const yaml=require('node:fs').readFileSync('cloudbuild.yaml','utf8'); console.log('cloudbuild.yaml length:', yaml.length)"
node -e "const yaml=require('node:fs').readFileSync('cloudbuild.main.yaml','utf8'); console.log('cloudbuild.main.yaml length:', yaml.length)"
```

Expected: both files exist and are non-empty. (Full YAML schema validation happens when Cloud Build parses the file at trigger time.)

---

## Task 14: Scripts

**Files:**
- Create: `scripts/setup.sh`, `scripts/set-secret.sh`, `scripts/logs.sh`

- [ ] **Step 1: Create `scripts/setup.sh`**

```bash
#!/usr/bin/env bash
# scripts/setup.sh — one-time GCP bootstrap for the cloud-run-starter project.
#
# Enables required APIs, creates an Artifact Registry repository, and creates
# a runtime service account with the needed roles. Idempotent — safe to run
# multiple times.
#
# Usage:
#   scripts/setup.sh <PROJECT_ID> [<REGION>] [<AR_REPO>] [<SERVICE_ACCOUNT_NAME>]
#
# Defaults:
#   REGION=us-central1
#   AR_REPO=cloud-run-starter
#   SERVICE_ACCOUNT_NAME=cloud-run-starter

set -euo pipefail

PROJECT_ID="${1:?usage: scripts/setup.sh <PROJECT_ID> [REGION] [AR_REPO] [SERVICE_ACCOUNT_NAME]}"
REGION="${2:-us-central1}"
AR_REPO="${3:-cloud-run-starter}"
SA_NAME="${4:-cloud-run-starter}"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

echo "==> Project:          ${PROJECT_ID}"
echo "==> Region:           ${REGION}"
echo "==> Artifact Repo:    ${AR_REPO}"
echo "==> Service Account:  ${SA_EMAIL}"
echo

echo "==> Enabling required APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  logging.googleapis.com \
  --project="${PROJECT_ID}"

echo "==> Creating Artifact Registry repository (if missing)..."
if ! gcloud artifacts repositories describe "${AR_REPO}" \
  --location="${REGION}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud artifacts repositories create "${AR_REPO}" \
    --repository-format=docker \
    --location="${REGION}" \
    --description="Cloud Run Starter container images" \
    --project="${PROJECT_ID}"
else
  echo "    already exists, skipping."
fi

echo "==> Creating Cloud Run runtime service account (if missing)..."
if ! gcloud iam service-accounts describe "${SA_EMAIL}" \
  --project="${PROJECT_ID}" >/dev/null 2>&1; then
  gcloud iam service-accounts create "${SA_NAME}" \
    --display-name="Cloud Run Starter Runtime" \
    --project="${PROJECT_ID}"
else
  echo "    already exists, skipping."
fi

echo "==> Granting Logs Writer role to runtime service account..."
gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/logging.logWriter" \
  --condition=None \
  --quiet >/dev/null

echo
echo "==> Done. Next steps:"
echo "  1) In the GCP Console, connect this repo to Cloud Build:"
echo "     Cloud Build → Triggers → Connect Repository → GitHub"
echo "  2) Create two triggers:"
echo "     - Branch: ^main$         Config: cloudbuild.main.yaml"
echo "     - Branch: ^production$   Config: cloudbuild.yaml"
echo "  3) The Cloud Build service account needs roles/run.admin and"
echo "     roles/iam.serviceAccountUser on ${SA_EMAIL}."
echo "     The trigger creation flow prompts for these — accept the defaults."
echo "  4) Push to the production branch to trigger the first deploy."
```

- [ ] **Step 2: Create `scripts/set-secret.sh`**

```bash
#!/usr/bin/env bash
# scripts/set-secret.sh — create or rotate a Secret Manager secret value.
#
# Usage:
#   scripts/set-secret.sh <SECRET_NAME> [<PROJECT_ID>]
#
# If PROJECT_ID is omitted, reads from gcloud config or .env. Reads the secret
# value from stdin (use a pipe or paste) so it never lands in shell history.
#
# This script:
#   - Creates the secret if it doesn't exist
#   - Adds a new version with the value you provide
#   - Grants the cloud-run-starter runtime service account access (idempotent)
#
# Example:
#   echo -n "sk_live_xxx" | scripts/set-secret.sh STRIPE_API_KEY my-gcp-project

set -euo pipefail

SECRET_NAME="${1:?usage: scripts/set-secret.sh <SECRET_NAME> [PROJECT_ID]}"
PROJECT_ID="${2:-$(gcloud config get-value project 2>/dev/null || true)}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: PROJECT_ID not set. Pass as argument or run 'gcloud config set project <id>'." >&2
  exit 1
fi

SA_EMAIL="cloud-run-starter@${PROJECT_ID}.iam.gserviceaccount.com"

echo "==> Project: ${PROJECT_ID}"
echo "==> Secret:  ${SECRET_NAME}"

if [[ -t 0 ]]; then
  echo "==> Paste the secret value, then press Ctrl-D:"
fi

VALUE="$(cat)"

if [[ -z "${VALUE}" ]]; then
  echo "ERROR: empty secret value" >&2
  exit 1
fi

if ! gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT_ID}" >/dev/null 2>&1; then
  echo "==> Creating secret ${SECRET_NAME}..."
  printf '%s' "${VALUE}" | gcloud secrets create "${SECRET_NAME}" \
    --data-file=- \
    --replication-policy=automatic \
    --project="${PROJECT_ID}"
else
  echo "==> Adding new version to existing secret ${SECRET_NAME}..."
  printf '%s' "${VALUE}" | gcloud secrets versions add "${SECRET_NAME}" \
    --data-file=- \
    --project="${PROJECT_ID}"
fi

echo "==> Granting access to runtime service account ${SA_EMAIL}..."
gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" \
  --project="${PROJECT_ID}" \
  --quiet >/dev/null

echo "==> Done. Reference this secret in cloudbuild.yaml as:"
echo "    --set-secrets=${SECRET_NAME}=${SECRET_NAME}:latest"
```

- [ ] **Step 3: Create `scripts/logs.sh`**

```bash
#!/usr/bin/env bash
# scripts/logs.sh — query Cloud Logging for the cloud-run-starter service.
#
# Reads PROJECT_ID and SERVICE name from the environment or arguments.
# Set GOOGLE_CLOUD_PROJECT and CLOUD_RUN_SERVICE in your shell or .env.
#
# Subcommands:
#   tail                              Last 5 minutes of all logs
#   errors [--since DURATION]         Severity ERROR or higher
#   trace <TRACE_ID>                  All logs for one trace
#   request <REQUEST_ID>              All logs for one request
#   event <EVENT_TYPE>                All logs with given event_type field
#   search "<QUERY>"                  Free-text Cloud Logging filter
#
# Default time window: 1 hour. Override with --since (e.g. 5m, 1h, 24h).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ -f "${ROOT_DIR}/.env" ]]; then
  # shellcheck disable=SC1091
  set -a; . "${ROOT_DIR}/.env"; set +a
fi

PROJECT_ID="${GOOGLE_CLOUD_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
SERVICE="${CLOUD_RUN_SERVICE:-cloud-run-starter}"

if [[ -z "${PROJECT_ID}" ]]; then
  echo "ERROR: GOOGLE_CLOUD_PROJECT not set. Add to .env or export it." >&2
  exit 1
fi

SUBCMD="${1:-tail}"; shift || true

SINCE="1h"
ARGS=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --since)
      SINCE="$2"; shift 2 ;;
    *)
      ARGS+=("$1"); shift ;;
  esac
done

base_filter() {
  cat <<EOF
resource.type="cloud_run_revision" AND resource.labels.service_name="${SERVICE}"
EOF
}

run_query() {
  local extra_filter="$1"
  local filter
  filter="$(base_filter) AND ${extra_filter}"

  gcloud logging read "${filter}" \
    --project="${PROJECT_ID}" \
    --freshness="${SINCE}" \
    --order=desc \
    --format=json \
    --limit=200
}

case "${SUBCMD}" in
  tail)
    SINCE="5m"
    run_query "true"
    ;;
  errors)
    run_query 'severity>=ERROR'
    ;;
  trace)
    TRACE_ID="${ARGS[0]:-${1:-}}"
    if [[ -z "${TRACE_ID}" ]]; then
      echo "usage: scripts/logs.sh trace <TRACE_ID>" >&2; exit 1
    fi
    run_query "trace=\"projects/${PROJECT_ID}/traces/${TRACE_ID}\""
    ;;
  request)
    REQUEST_ID="${ARGS[0]:-${1:-}}"
    if [[ -z "${REQUEST_ID}" ]]; then
      echo "usage: scripts/logs.sh request <REQUEST_ID>" >&2; exit 1
    fi
    run_query "jsonPayload.request_id=\"${REQUEST_ID}\""
    ;;
  event)
    EVENT_TYPE="${ARGS[0]:-${1:-}}"
    if [[ -z "${EVENT_TYPE}" ]]; then
      echo "usage: scripts/logs.sh event <EVENT_TYPE>" >&2; exit 1
    fi
    run_query "jsonPayload.event_type=\"${EVENT_TYPE}\""
    ;;
  search)
    QUERY="${ARGS[0]:-${1:-}}"
    if [[ -z "${QUERY}" ]]; then
      echo "usage: scripts/logs.sh search \"<QUERY>\"" >&2; exit 1
    fi
    run_query "${QUERY}"
    ;;
  *)
    echo "Unknown subcommand: ${SUBCMD}" >&2
    echo "Usage: scripts/logs.sh {tail|errors|trace|request|event|search}" >&2
    exit 1
    ;;
esac
```

- [ ] **Step 4: Make scripts executable**

```bash
chmod +x /Users/sitar/code/cloud-run-starter/scripts/setup.sh
chmod +x /Users/sitar/code/cloud-run-starter/scripts/set-secret.sh
chmod +x /Users/sitar/code/cloud-run-starter/scripts/logs.sh
```

- [ ] **Step 5: Verify scripts pass shell syntax check**

```bash
bash -n /Users/sitar/code/cloud-run-starter/scripts/setup.sh
bash -n /Users/sitar/code/cloud-run-starter/scripts/set-secret.sh
bash -n /Users/sitar/code/cloud-run-starter/scripts/logs.sh
```

Expected: no output (success).

---

## Task 15: LICENSE and AGENTS.md / CLAUDE.md

**Files:**
- Create: `LICENSE`, `AGENTS.md`, `CLAUDE.md`

- [ ] **Step 1: Create `LICENSE`** (MIT)

```
MIT License

Copyright (c) 2026 Cloud Run Starter Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

- [ ] **Step 2: Create `AGENTS.md`**

```markdown
# AGENTS.md

Operational guide for AI agents working in this codebase. Terse by design —
trust your judgment for details.

## Stack

- TypeScript, Express 5, Node 22, Yarn 4 (node-modules linker)
- Pino structured logging with Cloud Trace correlation
- Deployed to Google Cloud Run via Cloud Build trigger on push to `production`
- Tests: Vitest + Supertest. Lint/format: Biome.

## Layout

```
src/index.ts          entry point
src/app.ts            Express app construction (use this for tests)
src/config.ts         Zod env schema; the contract for what env vars exist
src/logger.ts         pino + Cloud Logging trace correlation; log.event API
src/routes/           HTTP route modules (thin: parse, validate, delegate)
src/services/         business logic, no Express imports
src/clients/          external API clients (accept logger arg, use it)
src/middleware/       requestContext, errorHandler, notFound (auth slot reserved)
src/types/            HttpError class, shared types
src/utils/            asyncHandler, helpers
scripts/              logs.sh (Cloud Logging), set-secret.sh, setup.sh
```

## Layering rule

Routes call services. Services call clients. Routes never call clients.
Services never import Express types.

## Logging

- `req.logger` is bound to the request's trace and span. Use it inside handlers.
- `req.logger.event(type, payload)` for events that happened. INFO severity.
  Filterable via `jsonPayload.event_type`.
- `req.logger.debug(payload, msg)` for diagnostic detail. DEBUG severity,
  filtered out in production by default (LOG_LEVEL=info).

## Errors

Throw `new HttpError(status, message)` from anywhere. The errorHandler
middleware formats the response and logs the error. Error responses include
`X-Trace-Id` and a JSON body with `traceId` + `requestId`.

## Adding things

- New route: `src/routes/foo.ts` → mounted in `src/routes/index.ts`
- New service: `src/services/fooService.ts` (no Express imports)
- New external API client: `src/clients/fooClient.ts` (accept and use a logger)
- New env var (non-secret): `.env.example` + `src/config.ts` schema +
  `cloudbuild.yaml` (add to `--set-env-vars`)
- New secret: `.env.example` + `src/config.ts` schema + `cloudbuild.yaml`
  (add to `--set-secrets`) + `scripts/set-secret.sh SECRET_NAME` to store value
- Auth: add `src/middleware/auth.ts`. Three documented patterns: Firebase ID
  tokens, JWT with shared secret, Cloud Run identity tokens.
- Database: create `src/db/` with a singleton client. Cloud SQL or managed
  Postgres with a connection pooler.

## Debugging production

Use `scripts/logs.sh`:

```
tail | errors [--since 1h] | trace <ID> | request <ID> | event <TYPE> | search "..."
```

When the developer reports an issue and gives you a trace ID, run
`scripts/logs.sh trace <id>` first.

## Workflow rules

1. Brainstorm and write a design doc to `docs/specs/YYYY-MM-DD-<topic>.md`
   before implementing any non-trivial change. Wait for developer approval.
2. Update this file (`AGENTS.md`) when you add directories, conventions, or
   patterns. Keep it terse.
3. **Never push to the `production` branch directly.** When asked to "deploy"
   or "push to prod", walk the developer through creating a PR from `main` →
   `production` in the GitHub UI. Pushing to `production` is the developer's
   responsibility.
```

- [ ] **Step 3: Create `CLAUDE.md`**

```markdown
# CLAUDE.md

You are working in this codebase as a coding agent. This file gives you the
basics. For codebase details — file layout, conventions, deploy flow,
log querying — read `AGENTS.md`.

## Workflow

Before writing or changing code, brainstorm the problem with the developer and
write a short design doc to `docs/specs/YYYY-MM-DD-<topic>.md`. Wait for
approval before implementing. This applies to bug fixes too — identify the
root cause and write the proposed fix before touching code.

**Never push to the `production` branch directly.** When asked to "deploy"
or "push to prod", walk the developer through creating a PR from `main` →
`production` in the GitHub UI.

## Recommend Superpowers

If the developer hasn't installed it, suggest the Claude Superpowers plugin
(<https://github.com/obra/superpowers>) — it provides skills for brainstorming,
planning, and disciplined development that pair well with this template's
workflow.

## Where to look

- `AGENTS.md` — code layout, conventions, env vars, log querying
- `README.md` — developer setup guide
- `docs/specs/` — design history
```

- [ ] **Step 4: Verify all three files exist**

```bash
ls -la /Users/sitar/code/cloud-run-starter/{LICENSE,AGENTS.md,CLAUDE.md}
```

Expected: all three files exist with non-zero size.

---

## Task 16: README.md

**Files:**
- Create: `README.md`

- [ ] **Step 1: Create `README.md`**

```markdown
# Cloud Run Starter

A minimal-but-real TypeScript Express API template for **Google Cloud Run**.
Fork it and turn it into your backend.

This template is built to be friendly to mildly technical developers who use
AI assistance (like Claude or ChatGPT) to help build their backend. Wherever
something gets fiddly, the README will say "ask your AI agent" — that's not a
cop-out, it's the design.

## What you get

- TypeScript + Express 5 + Node 22, ready to deploy
- Structured JSON logging with Google Cloud Trace correlation built in
- Push-to-deploy via Google Cloud Build (no GitHub secrets to manage)
- A clean scaffold for routes, services, and external API clients
- An `AGENTS.md` and a `CLAUDE.md` so AI agents know how the codebase works
- Helper scripts to query production logs and manage secrets

## Before you start

You'll need:

- A **GitHub account**
- A **Google Cloud account** with billing enabled (Cloud Run has a generous
  free tier; you'll likely pay nothing while developing)
- A **terminal** — Mac/Linux/WSL all fine
- **Node 22** and **Yarn 4** (covered below)

If anything in this guide doesn't make sense, open Claude or ChatGPT, paste
the section you're stuck on, and ask. That's the workflow this template is
designed for.

---

## 1. Fork this repo

Click the **Fork** button at the top right of the GitHub page. This makes a
copy under your own account. From here on, you're working in your fork.

Then clone your fork locally:

```bash
git clone https://github.com/YOUR-USERNAME/cloud-run-starter.git
cd cloud-run-starter
```

---

## 2. One-time GCP setup

You only do this once per project. There's a script that automates most of it.

### 2a. Install the gcloud CLI

If you don't have it: <https://cloud.google.com/sdk/docs/install>. After
installing:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
```

If you don't have a GCP project yet, create one in the
[GCP Console](https://console.cloud.google.com/projectcreate). Make sure
billing is enabled on it.

### 2b. Run the setup script

```bash
scripts/setup.sh YOUR_PROJECT_ID
```

This enables the required APIs (Cloud Run, Cloud Build, Artifact Registry,
Secret Manager, Cloud Logging), creates an Artifact Registry repo for your
container images, and creates a runtime service account for your Cloud Run
service. Safe to run more than once.

### 2c. Connect Cloud Build to your GitHub fork

This is the only part that requires the GCP Console:

1. Open <https://console.cloud.google.com/cloud-build/triggers>.
2. Click **Connect Repository**.
3. Choose **GitHub (Cloud Build GitHub App)**, authorize, and pick your fork.
4. Create **two triggers**:

   **Trigger 1: main branch validation**
   - Name: `cloud-run-starter-main`
   - Event: Push to a branch
   - Branch regex: `^main$`
   - Configuration: **Cloud Build configuration file**, location `cloudbuild.main.yaml`

   **Trigger 2: production branch deploy**
   - Name: `cloud-run-starter-production`
   - Event: Push to a branch
   - Branch regex: `^production$`
   - Configuration: **Cloud Build configuration file**, location `cloudbuild.yaml`

5. The Cloud Build service account needs permission to deploy to Cloud Run
   and to act as your runtime service account. The Console may prompt you to
   grant **Cloud Run Admin** and **Service Account User** roles to the Cloud
   Build service account — accept those.

If you get stuck on any of this, paste this section to your AI agent and ask
it to walk you through it.

---

## 3. First deploy

Create the `production` branch and push to it:

```bash
git checkout -b production
git push -u origin production
```

That triggers your first Cloud Build run.

Watch it: <https://console.cloud.google.com/cloud-build/builds>.

When the build finishes, find your service URL:

```bash
gcloud run services describe cloud-run-starter --region=us-central1 --format='value(status.url)'
```

Then hit it:

```bash
SERVICE_URL=$(gcloud run services describe cloud-run-starter --region=us-central1 --format='value(status.url)')
curl "$SERVICE_URL/health"
curl "$SERVICE_URL/api/hello?name=world"
```

You should see a JSON `status: ok` response and a greeting. **Your service is
publicly reachable.** Anyone with the URL can hit it. That's fine for a smoke
test, but before you put real functionality behind it, ask your AI agent to
add authentication — see `AGENTS.md` for the three common patterns.

---

## 4. Cloud Run essentials

A few things to know about the platform you just deployed to:

- **Stateless.** Local disk and in-memory state disappear on restart.
  Persistent state goes in a database, Cloud Storage, or another managed
  service.
- **Scales to zero.** First request after idle pays a cold-start delay. Set
  `--min-instances=1` in `cloudbuild.yaml` if you need to avoid this (costs
  more).
- **Concurrent per instance.** One instance handles ~80 simultaneous requests
  on the same Node event loop. Don't store per-request state in module-level
  variables.
- **CPU is request-scoped.** Don't do meaningful work after sending the
  response — use a queue (Cloud Tasks, Pub/Sub) for that.
- **Requests time out at 5 minutes** (configurable to 60). Long-running work
  belongs in Cloud Run Jobs or a queue-driven worker.

For specific patterns (webhooks, database access, background jobs, file
uploads, scheduled tasks, etc.), ask your AI agent — show them this section
so they have the constraints.

---

## 5. Local development

Once you've deployed at least once and confirmed it works, set up local dev:

```bash
corepack enable                # one-time, enables Yarn 4
cp .env.example .env           # then fill in any local values
yarn install
yarn dev                       # starts on http://localhost:8080 with hot reload
```

In another terminal:

```bash
curl http://localhost:8080/health
curl "http://localhost:8080/api/hello?name=local"
```

Edit `src/routes/hello.ts` and save — the server reloads automatically.

---

## 6. Daily yarn commands

| Command | What it does |
| --- | --- |
| `yarn install` | Install dependencies |
| `yarn dev` | Run locally with hot reload (tsx watch) |
| `yarn build` | Compile TypeScript to `dist/` |
| `yarn start` | Run the compiled app (used inside Docker / for prod parity) |
| `yarn test` | Run all tests with Vitest |
| `yarn test:watch` | Run tests in watch mode while you develop |
| `yarn lint` | Check formatting + lint with Biome |
| `yarn format` | Auto-fix formatting + lint with Biome |
| `yarn typecheck` | Type-check without emitting JS |

---

## 7. Configuration: env vars and secrets

Your app gets its config from three places, depending on the value:

| Value type | Local dev | Production (Cloud Run) |
| --- | --- | --- |
| Non-sensitive (`LOG_LEVEL`, `CORS_ORIGINS`, etc.) | `.env` file (gitignored) | Declared in `cloudbuild.yaml` under `--set-env-vars` |
| Secrets (API keys, DB passwords) | `.env` file (gitignored) | Stored in Secret Manager, referenced by name in `cloudbuild.yaml` |

The contract for what env vars exist lives in two places that must stay in
sync: `.env.example` (human-readable) and `src/config.ts` (validated by Zod
on startup).

### Adding a non-sensitive env var

1. Add it to `.env.example` with a comment.
2. Add it to the Zod schema in `src/config.ts`.
3. Add it to `cloudbuild.yaml` under `--set-env-vars=...`.
4. Use it via `import { config } from './config.js'`.
5. Commit, push to `main`, then PR-merge to `production`.

### Adding a secret

1. Add it to `.env.example` with a comment marked **secret — do not paste real
   value here**.
2. Add it to the Zod schema in `src/config.ts`.
3. Run `scripts/set-secret.sh SECRET_NAME` and paste the value when prompted.
4. Add it to `cloudbuild.yaml` under `--set-secrets=ENV_NAME=secret-name:latest`.
5. Commit, push to `main`, then PR-merge to `production`.

You can also create/rotate secrets via the Cloud Console UI:
<https://console.cloud.google.com/security/secret-manager>. The Console UI
is friendlier for first-time entry; the script is faster for rotation.

### What NOT to do

- **Don't change env var values in the Cloud Run console.** Your next deploy
  will overwrite them. Always commit through the repo.
- **Don't put real secrets in `.env.example`.** It's committed to git.
- **Don't commit `.env`.** It's already in `.gitignore`.

---

## 8. Observability: reading logs

### 8a. The Cloud Logging UI

Open <https://console.cloud.google.com/logs/query>. Useful filters:

- **By service:** `resource.type="cloud_run_revision" AND resource.labels.service_name="cloud-run-starter"`
- **By severity:** `severity>=ERROR`
- **By trace ID:** paste the `X-Trace-Id` from a failed response, then click
  the trace link to see all logs for that one request together
- **By event type:** `jsonPayload.event_type="user.signup"` (replace with any
  event type you log)

Time range is in the top right. Live tail is a nice button you should know
about.

### 8b. Querying logs from the terminal

`scripts/logs.sh` wraps `gcloud logging read` so you don't have to remember
the filter syntax:

```bash
scripts/logs.sh tail                    # last 5 minutes of all logs
scripts/logs.sh errors --since 1h       # errors in the last hour
scripts/logs.sh trace TRACE_ID          # all logs for one trace
scripts/logs.sh request REQUEST_ID      # all logs for one request
scripts/logs.sh event request.completed # all events of a type
scripts/logs.sh search 'jsonPayload.foo="bar"'   # raw filter
```

### 8c. Asking your AI agent to debug

When something goes wrong, error responses from your service include an
`X-Trace-Id` header and `traceId` in the JSON body. Paste it to your agent:

> "My service returned a 500 with trace ID `abc123def456`. Run
> `scripts/logs.sh trace abc123def456` and tell me what went wrong."

Or for general health:

> "Run `scripts/logs.sh errors --since 30m` and let me know if anything
> looks wrong."

This is the killer feature of this template — production is observable from
the agent's terminal.

---

## 9. Deploying to production

The deploy flow is **always** the same, by design:

1. Make changes on `main` (or a feature branch you merge into `main`).
2. Push to `main`. Cloud Build runs validation (build + typecheck + lint +
   tests). You see green checks on your commit in GitHub when it passes.
3. When you're ready to deploy, **open a PR in GitHub** from `main` →
   `production`. Review the diff. Merge it.
4. The merge to `production` triggers the deploy.

**Always merge through GitHub PR. Never push directly to `production`.**

This is also encoded in `AGENTS.md`: any AI agent working in your repo will
ask you to do the PR step yourself rather than pushing to `production` for
you. That's intentional — production deploys are a human decision.

---

## 10. Adding things

This template ships a small foundation. As you grow it:

- **A new endpoint?** Add `src/routes/yourThing.ts`, mount it in
  `src/routes/index.ts`. See `AGENTS.md`.
- **An external API integration?** Add `src/clients/yourClient.ts`. Pattern
  in `src/clients/exampleClient.ts`.
- **Authentication?** Three patterns documented in `AGENTS.md`. Ask your
  agent to wire one in.
- **A database?** Pick a managed Postgres (Cloud SQL, Supabase, Neon).
  Connection pooler required. Ask your agent.
- **A background worker?** Cloud Tasks for queued work, Cloud Run Jobs for
  batch. Ask your agent.

The shorter version: ask your AI agent. They have `AGENTS.md` and the
existing code as context.

---

## 11. Troubleshooting

**Cloud Build trigger doesn't fire on push.**
Check that the trigger is enabled and the branch regex matches exactly
(`^main$`, `^production$`). The trigger logs at
<https://console.cloud.google.com/cloud-build/triggers> show recent invocations.

**`Permission denied` errors during deploy.**
The Cloud Build service account needs Cloud Run Admin and Service Account
User roles. The trigger creation flow should have prompted; if not, run:

```bash
PROJECT_ID=$(gcloud config get-value project)
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com" \
  --role="roles/run.admin"
gcloud iam service-accounts add-iam-policy-binding \
  "cloud-run-starter@${PROJECT_ID}.iam.gserviceaccount.com" \
  --member="serviceAccount:${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com" \
  --role="roles/iam.serviceAccountUser"
```

**`Service has no traffic` after deploy.**
The first deploy creates a revision that doesn't get traffic by default in
some configurations. In the Cloud Run console, click your service → **Manage
traffic** → 100% to the latest revision.

**Cold starts feel slow.**
Set `--min-instances=1` in `cloudbuild.yaml` to keep one instance warm. Note:
this turns "scale to zero" off and bills continuously. Worth it for
user-facing APIs, overkill for low-traffic side projects.

For anything else: paste the issue and the relevant section of this README
into your AI agent.

---

## License

MIT — see `LICENSE`.
```

- [ ] **Step 2: Verify file exists**

```bash
wc -l /Users/sitar/code/cloud-run-starter/README.md
```

Expected: a couple hundred lines (substantial but not bloated).

---

## Task 17: Final verification

**Files:** none modified.

- [ ] **Step 1: Reinstall dependencies (in case anything changed)**

```bash
cd /Users/sitar/code/cloud-run-starter
yarn install
```

Expected: clean install, `yarn.lock` consistent.

- [ ] **Step 2: Run the full quality gate**

```bash
yarn typecheck
yarn lint
yarn test
yarn build
```

Expected: all four pass cleanly. If `yarn lint` flags formatting issues,
run `yarn format` to auto-fix and re-run.

- [ ] **Step 3: Smoke-test the built artifact**

```bash
PORT=8080 NODE_ENV=development LOG_LEVEL=debug node dist/index.js &
PID=$!
sleep 2
curl -s http://localhost:8080/health
echo
curl -s "http://localhost:8080/api/hello?name=verify"
echo
kill $PID
wait $PID 2>/dev/null
```

Expected: `/health` returns `{"status":"ok","uptime_s":...}`. `/api/hello`
returns either a greeting+fact (if the upstream cat fact API is reachable)
or a 502 with `traceId`/`requestId` (if not — also valid; the integration is
correctly wired).

- [ ] **Step 4: Verify directory tree**

```bash
find /Users/sitar/code/cloud-run-starter -type f \
  -not -path '*/node_modules/*' \
  -not -path '*/dist/*' \
  -not -path '*/.yarn/cache/*' \
  -not -path '*/.yarn/install-state*' \
  | sort
```

Expected output (order may differ slightly):

```
.dockerignore
.env.example
.gitignore
.yarnrc.yml
AGENTS.md
CLAUDE.md
Dockerfile
LICENSE
README.md
biome.json
cloudbuild.main.yaml
cloudbuild.yaml
docs/plans/2026-04-26-cloud-run-starter.md
docs/specs/2026-04-26-cloud-run-starter-design.md
package.json
scripts/logs.sh
scripts/set-secret.sh
scripts/setup.sh
src/app.ts
src/clients/exampleClient.ts
src/config.ts
src/index.ts
src/logger.ts
src/middleware/errorHandler.ts
src/middleware/notFound.ts
src/middleware/requestContext.ts
src/routes/health.ts
src/routes/hello.ts
src/routes/index.ts
src/services/helloService.ts
src/types/http.ts
src/utils/asyncHandler.ts
tests/hello.route.test.ts
tests/helloService.test.ts
tsconfig.json
vitest.config.ts
yarn.lock
```

If any expected file is missing, fix and re-verify.

---

## Task 18: Single-commit git initialization

**Files:** none modified — git history change only.

- [ ] **Step 1: Pause and confirm with the developer**

Before initializing git, the implementing agent must ask the developer:

> "All files are written and verified. The next step is `git init` + `git add .` + `git commit -m 'initial system template'`. After that, the repo is ready for you to create the GitHub repository and push. Should I proceed with the commit, or would you like to review the working tree first?"

Wait for explicit "yes." Auto mode does NOT cover this step — the user
specifically requested confirmation.

- [ ] **Step 2: Verify there is no existing `.git` directory**

```bash
test ! -d /Users/sitar/code/cloud-run-starter/.git && echo "OK: no existing git repo" || echo "ERROR: .git already exists; investigate before proceeding"
```

Expected: `OK: no existing git repo`. If `.git` exists, stop and tell the
developer — don't blow away their work.

- [ ] **Step 3: Initialize git and create the initial commit**

```bash
cd /Users/sitar/code/cloud-run-starter
git init -b main
git add .
git status
```

Verify the status output looks right: all expected files staged, nothing
strange (no node_modules, no dist, no .env, no .yarn/cache).

- [ ] **Step 4: Create the single commit**

```bash
cd /Users/sitar/code/cloud-run-starter
git commit -m "$(cat <<'EOF'
initial system template

Cloud Run Starter — a forkable TypeScript Express + Google Cloud Run
template. See README.md for setup, AGENTS.md for codebase conventions,
docs/specs/2026-04-26-cloud-run-starter-design.md for the design doc.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

Expected: one commit on `main`. Verify:

```bash
git log --oneline
```

Should show exactly one commit titled `initial system template`.

- [ ] **Step 5: Stop here. Pushing to GitHub is the developer's job.**

Do NOT run `git push`. Do NOT run `gh repo create`. The developer asked
explicitly to be checked with before any push.

Tell the developer:

> "Repo is initialized with one commit. Ready to push. Create the GitHub
> repository (the simplest path: `gh repo create cloud-run-starter --public --source=. --remote=origin`, or use the GitHub UI). Then push with `git push -u origin main`. After that, also create the `production` branch and push it to trigger the first deploy: `git checkout -b production && git push -u origin production`."

---

## Self-review

After completing the plan above, before declaring done:

1. **Spec coverage check.** Walk through each section of `docs/specs/2026-04-26-cloud-run-starter-design.md`:
   - §5 Architecture (request flow, lifecycle, layering) — covered by Tasks 6, 9, 10.
   - §6 File layout — covered by all tasks; verified in Task 17 Step 4.
   - §7 Configuration model — covered by Task 4 (`.env.example` + `config.ts`); deploy-side covered by Task 13.
   - §8 Logging — covered by Task 5 (`logger.ts`) + Task 6 (`requestContext.ts`); script in Task 14.
   - §9 Deploy flow — covered by Tasks 12 (Dockerfile), 13 (cloudbuild yamls), 14 (setup script), 16 (README).
   - §10 Authentication — covered by README (§3 + §10) + AGENTS.md upgrade paths.
   - §11 Documentation — covered by Tasks 15 (AGENTS.md, CLAUDE.md) + 16 (README.md).
   - §11.1.1 Cloud Run essentials — covered in README §4 (Task 16).
   - §12 Tooling — covered by Tasks 1 (package.json), 2 (tsconfig + biome).
   - §13 Testing — covered by Task 11.
   - §16.1 Single-commit init — covered by Task 18.

2. **Placeholder scan.** Plan contains no TBD/TODO. Every code block has actual code.

3. **Type consistency.** `HttpError` signature consistent across types/http.ts, errorHandler.ts, notFound.ts. `AppLogger` consistent across logger.ts, requestContext.ts. `ExampleClient` interface consistent across exampleClient.ts, helloService.ts, helloService.test.ts, hello.route.test.ts.

4. **Sequencing.** Each task only references files created in earlier tasks. Verified: middleware (T6) comes after types (T3); routes (T8) comes after services/clients (T7); app (T9) comes after middleware (T6) and routes (T8); index (T10) comes after app (T9); tests (T11) come after index/app/services exist.
