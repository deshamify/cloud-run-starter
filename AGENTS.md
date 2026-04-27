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
