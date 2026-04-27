# Cloud Run Starter — Design Doc

- **Date:** 2026-04-26
- **Status:** Draft, awaiting user review
- **Repository:** `cloud-run-starter` (intended to be hosted on GitHub as a forkable template)

## 1. Summary

A forkable GitHub template for a TypeScript Express API on Google Cloud Run. The template is optimized for a mildly technical developer working with AI assistance who will grow it into a real backend — likely with multiple external API integrations and eventually a database. The template ships an opinionated but small foundation: structured logging with Cloud Trace correlation, a clean middleware stack, a heavier-but-clear scaffold (routes/services/clients/middleware), a `production`-branch-driven Cloud Build deploy, and documentation files (`README.md`, `AGENTS.md`, `CLAUDE.md`) that target both human and AI readers.

## 2. Goals

1. **Fast first deploy.** A mildly technical developer can fork, run through the README, and have a public URL serving requests in ~20 minutes. AI assistance is encouraged at every step.
2. **AI-effective by design.** Conventions and contracts live in code (`src/config.ts`, `.env.example`, `cloudbuild.yaml`) where AI agents can see them. Production logs are queryable via shipped scripts so agents can debug live issues.
3. **Scales without rewrites.** The scaffold supports adding routes, services, external API clients, and a database without restructuring. The deploy flow supports multi-environment, canary, and Cloud Deploy upgrade paths via Cloud Build's native ecosystem.
4. **No surprises.** The deploy mechanism, env var contract, log format, and auth posture are explicit and version-controlled. Nothing important lives only in a console UI.

## 3. Non-goals

- A database. Documented as an upgrade path; not shipped.
- Authentication. Three common patterns documented in `AGENTS.md`; none shipped.
- A staging environment. Build-only validation on `main` is the v1 substitute. Documented as an upgrade path.
- Distributed tracing via OpenTelemetry. Cloud Logging trace correlation (via `X-Cloud-Trace-Context`) is the v1 substitute and gives ~80% of the value at ~5% of the complexity.
- Multi-region / canary / blue-green deploys. Cloud Build and Cloud Deploy support these; the template does not configure them.
- Rate limiting, request signing, webhook validation. Add-on-demand.
- Yarn PnP. Yarn 4 with `node-modules` linker is used for compatibility with Docker, AI tooling, and standard Node tooling.

## 4. Persona and assumptions

The template is designed around a single persona:

- **Mildly technical.** Comfortable with a terminal, basic git, basic cloud concepts. Not comfortable writing IAM policies from scratch or debugging cryptic gcloud errors.
- **AI-assisted.** Routinely asks an AI agent for help. The template treats AI assistance as a first-class part of the developer experience.
- **Building a real backend.** Will integrate multiple external APIs and likely add a database. Wants the template to grow with them.
- **GCP-committed.** Has chosen Cloud Run; portability to other clouds is not a goal.

## 5. Architecture

### 5.1 Request flow

Per-request middleware order:

1. `requestContext` — parses `X-Cloud-Trace-Context` (Cloud Run injects this), generates a request ID, attaches `req.id` and a child pino logger (`req.logger`) with trace and span fields bound.
2. `helmet` — security headers.
3. `cors` — configured via `CORS_ORIGINS` env var. Defaults: `*` in local dev, empty in production (forces explicit configuration before deploy serves browser clients).
4. `express.json()` — JSON body parsing with a 1 MB limit.
5. Routes — mounted under `/api`, plus `/health`.
6. `notFound` — returns 404 JSON.
7. `errorHandler` — terminal middleware. Logs the error via `log.event('error', ...)` and returns a sanitized JSON body with `X-Trace-Id` header.

### 5.2 Process lifecycle

`src/index.ts` is the composition root:

1. Load `.env` only when `K_SERVICE` is unset (Cloud Run sets `K_SERVICE` automatically). This keeps `dotenv` out of the runtime cost path on Cloud Run.
2. Validate env vars via the Zod schema in `src/config.ts`. Crash on validation failure with a readable message — fail fast.
3. Create the Express app via `createApp()` from `src/app.ts`. (Separating `createApp()` from listening makes `app.ts` importable for tests.)
4. Listen on `process.env.PORT` (Cloud Run injects this; default 8080 for local dev).
5. Register a SIGTERM handler that closes the HTTP server and exits within 10 seconds. Cloud Run sends SIGTERM with a 10-second drain window before SIGKILL; in-flight requests should complete cleanly.

### 5.3 Internal layering

Routes → services → clients. Routes own HTTP concerns (parsing, validation, status codes). Services own business logic and have no Express imports. Clients wrap external APIs and accept a logger argument so they can emit trace-correlated logs.

This rule is documented in `AGENTS.md` as the single layering convention. It is not enforced by tooling in v1.

## 6. File layout

```
src/
  index.ts                  Process entry: env load, listen, SIGTERM
  app.ts                    Express app construction (importable for tests)
  config.ts                 Zod env schema, typed config export
  logger.ts                 Pino logger, trace correlation, log.event API
  middleware/
    requestContext.ts       Parses trace header, sets req.id, req.logger
    errorHandler.ts         Terminal error middleware
    notFound.ts             404 handler
  routes/
    index.ts                Mounts route modules
    health.ts               GET /health
    hello.ts                GET /api/hello (uses helloService + exampleClient)
  services/
    helloService.ts         Example service (no Express types)
  clients/
    exampleClient.ts        Example external API client (free public API), trace-aware
  types/
    http.ts                 HttpError class, shared types
  utils/
    asyncHandler.ts         Wraps async handlers to forward errors
scripts/
  logs.sh                   Cloud Logging query wrapper
  set-secret.sh             Secret Manager value entry
tests/
  helloService.test.ts      Vitest unit test
  hello.route.test.ts       Vitest + Supertest integration test
docs/
  specs/                    Design docs (this file)
.env.example
.gitignore
.dockerignore
biome.json
cloudbuild.yaml             Production build + deploy
cloudbuild.main.yaml        Build + test only (validation on main)
Dockerfile
LICENSE                     MIT
package.json
README.md
AGENTS.md
CLAUDE.md
tsconfig.json
yarn.lock
.yarnrc.yml                 Yarn 4 config (node-modules linker)
```

## 7. Configuration model

### 7.1 The contract

Two artifacts together define what env vars the app needs:

- **`.env.example`** (committed) — human-readable list with comments, sectioned (required, optional, secrets). Acts as documentation.
- **`src/config.ts`** — Zod schema that parses `process.env` on startup. Exports a typed `config` object. This is the machine-enforced contract.

Both must stay in sync. `AGENTS.md` instructs agents to update both when adding env vars. A future enhancement could add a Vitest test that compares the two; out of scope for v1.

### 7.2 Where values live

| Value type                                       | Local dev           | Cloud Run (production)                                                              |
| ------------------------------------------------ | ------------------- | ----------------------------------------------------------------------------------- |
| Non-sensitive (e.g. `LOG_LEVEL`, `CORS_ORIGINS`) | `.env` (gitignored) | Declared inline in `cloudbuild.yaml` via `--set-env-vars`                           |
| Sensitive (API keys, DB passwords, signing keys) | `.env` (gitignored) | Declared by name in `cloudbuild.yaml` via `--set-secrets`; values in Secret Manager |

### 7.3 Adding a new env var (non-sensitive)

1. Add to `.env.example` with a comment.
2. Add to the Zod schema in `src/config.ts`.
3. Add to `cloudbuild.yaml` under `--set-env-vars`.
4. Use via `import { config } from './config'`.
5. Commit and push. Next deploy picks it up.

### 7.4 Adding a new secret

1. Add to `.env.example` (commented as "secret — do not paste real value here").
2. Add to the Zod schema in `src/config.ts`.
3. Run `scripts/set-secret.sh SECRET_NAME` (interactive prompt — also walks the user through doing it via Console UI for the first one).
4. Add to `cloudbuild.yaml` under `--set-secrets ENV_NAME=secret-name:latest`.
5. Use via `config.SECRET_NAME` like any other env var.

### 7.5 What NOT to do

The README and `AGENTS.md` explicitly warn:

- Don't commit `.env` (gitignored, and `.gitignore` enforces).
- Don't put real secrets in `.env.example`.
- Don't change env var values in the Cloud Run console — your next deploy will overwrite the change. Always commit through the repo.

## 8. Logging and observability

### 8.1 Logger

`pino` is used for all logging. Configured per environment:

- **Local dev:** transport pipes to `pino-pretty` for readable output. Level `debug`.
- **Production (Cloud Run):** raw JSON to stdout. Level from `LOG_LEVEL` env var (default `info`). Cloud Logging auto-parses.

Pino's level names are mapped to Cloud Logging severity via the `severity` field:

| Pino level | Cloud Logging severity |
| ---------- | ---------------------- |
| `trace`    | `DEBUG`                |
| `debug`    | `DEBUG`                |
| `info`     | `INFO`                 |
| `warn`     | `WARNING`              |
| `error`    | `ERROR`                |
| `fatal`    | `CRITICAL`             |

This is implemented via pino's `formatters.level` option so severity is always present in the JSON output.

### 8.2 Trace correlation

Every HTTP request gets a child logger via `requestContext` middleware:

1. Read `X-Cloud-Trace-Context` header. Format: `TRACE_ID/SPAN_ID;o=1`.
2. Read `GOOGLE_CLOUD_PROJECT` env var (Cloud Run sets this, also set in `.env.example` for local dev).
3. Create a pino child logger with these bindings:
   ```
   {
     "logging.googleapis.com/trace": "projects/${GOOGLE_CLOUD_PROJECT}/traces/${TRACE_ID}",
     "logging.googleapis.com/spanId": "${SPAN_ID}",
     "logging.googleapis.com/trace_sampled": true,
     "request_id": "${REQUEST_ID}"
   }
   ```
4. Attach to `req.logger` for use in routes/services.

Cloud Logging auto-detects these fields and clusters logs by trace, jumpable from Cloud Trace.

A separate request ID is generated per request (UUID v7 for sortability) and attached as `req.id`. Useful when a developer doesn't have the trace ID handy but has a request ID from a response header or error body.

### 8.3 The opinionated logger API

`req.logger` (and the module-level `logger` for non-request code) exposes pino's standard methods plus two opinionated additions:

- `logger.event(eventType: string, payload?: object, message?: string)`
  - Severity: `INFO`
  - Adds `event_type: eventType` as a structured field
  - For business and operational events: `user.signup`, `payment.received`, `external_api.example.called`, `request.completed`
  - Easily filtered in Cloud Logging: `jsonPayload.event_type="user.signup"`

- `logger.debug(payload, message)` — pino's standard debug method, but with severity mapped to `DEBUG` so Cloud Logging filters work correctly.

The split is documented in `AGENTS.md`:

- Use `log.event(type, payload)` for things that happened in the world.
- Use `log.debug(payload, message)` for diagnostic detail useful when investigating an issue.
- Use `log.info/warn/error` sparingly when the above don't fit.

### 8.4 Built-in events

The middleware stack emits two built-in events:

- **`request.completed`** — emitted by `requestContext` middleware on response finish. Fields: `method`, `path`, `status`, `duration_ms`, `ip`, `user_agent`, `request_id`. One line per request.
- **`error`** — emitted by `errorHandler` middleware on any thrown error. Fields: `error_class`, `message`, `stack`, request context. Severity: `ERROR`.

### 8.5 Error responses

The `errorHandler` middleware:

1. If the error is an `HttpError`, use its status and message.
2. Otherwise, use 500 and a generic message (don't leak internals).
3. Always log via `req.logger.event('error', ...)`.
4. Always set `X-Trace-Id` header on the response (the trace ID, not the request ID — trace ID is the canonical handle for Cloud Logging queries).
5. Return JSON: `{ error: { message, traceId, requestId } }`.

This makes failures self-diagnosable: paste the trace ID from a response into `scripts/logs.sh trace <id>` to get the full picture.

### 8.6 `scripts/logs.sh`

A bash wrapper around `gcloud logging read` so AI agents and developers can query production logs without writing gcloud filters. Reads `GOOGLE_CLOUD_PROJECT` and `CLOUD_RUN_SERVICE` from `.env` (or shell).

```
scripts/logs.sh tail                       Last 5 minutes, newest first
scripts/logs.sh errors [--since 1h]        Severity ERROR or higher
scripts/logs.sh trace <TRACE_ID>           All logs for one trace
scripts/logs.sh request <REQUEST_ID>       All logs for one request
scripts/logs.sh event <EVENT_TYPE>         All events of a type (e.g. user.signup)
scripts/logs.sh search "<QUERY>"           Free-text Cloud Logging filter
```

Output: pretty-printed JSON or human-readable summary, depending on subcommand. Default time window: last 1 hour. Override with `--since` (`5m`, `1h`, `24h`, etc.).

`AGENTS.md` documents the agent debugging flow:

1. Developer reports an issue (paste a trace ID from an error response, or a description).
2. Agent runs `scripts/logs.sh trace <id>` (or `errors --since 1h`).
3. Agent investigates and proposes a fix as a design doc.

### 8.7 Cloud Logging UI for humans

The README has a section on using the Cloud Logging UI:

- Severity filters (`severity>=ERROR`)
- Time range
- Trace ID search (paste from `X-Trace-Id` header or error body)
- Event type filtering (`jsonPayload.event_type="..."`)
- How to jump from a log to its trace, and from a trace to all its logs

Plus: prompts the user can paste to their AI agent for log investigation, e.g.:

- "Here's a trace ID: `abc123`. Use scripts/logs.sh to investigate why this request failed."
- "Run scripts/logs.sh errors --since 30m and tell me if anything looks wrong."

## 9. Deploy flow

### 9.1 Branch model

- **`main`** — primary development branch. Build-only CI validation.
- **`production`** — deployed branch. Push triggers build + deploy to Cloud Run.
- Developer merges via GitHub PR from `main` (or feature branches) → `production`. PR is the deploy gate.

### 9.2 Why Cloud Build trigger (not GitHub Actions)

Decided after research and discussion (see "Decisions log" below). Summary: Cloud Build trigger gives a single mental model (everything in GCP), eliminates GitHub-side credential management, posts commit checks back via the Cloud Build GitHub App, and provides a paved upgrade path to Cloud Deploy for canary/multi-region rollouts. The portability tradeoff doesn't apply — the user is committed to GCP.

### 9.3 Cloud Build configuration

Two YAML files:

**`cloudbuild.main.yaml`** — triggered on push to `main`. Steps:

1. `docker build` (validates Dockerfile builds).
2. `yarn install --immutable && yarn typecheck && yarn lint && yarn test`.
3. Does NOT push the image; does NOT deploy.

**`cloudbuild.yaml`** — triggered on push to `production`. Steps:

1. `docker build -t REGION-docker.pkg.dev/PROJECT/REPO/IMAGE:$SHORT_SHA -t ...:latest .`
2. `docker push` to Artifact Registry (both tagged versions).
3. `gcloud run deploy SERVICE --image=...:$SHORT_SHA --region=us-central1 --allow-unauthenticated --set-env-vars=...inline values... --set-secrets=...secret references... --service-account=...`

The `--set-env-vars` and `--set-secrets` flags enumerate every env var in `cloudbuild.yaml`. This is verbose by design — the file is the authoritative declaration of what's set in production.

### 9.4 Service identity

Cloud Run service runs as a dedicated service account (not the default Compute Engine service account). The service account needs:

- `roles/secretmanager.secretAccessor` on each secret it references
- Whatever GCP permissions the app needs (e.g., `roles/storage.objectViewer` if using GCS)

The README walks the developer through creating the service account once. `scripts/setup.sh` (a one-time bootstrap script) automates this.

### 9.5 One-time GCP setup

Walked through in the README, with screenshots:

1. Create a GCP project (or use an existing one).
2. Enable APIs: Cloud Run, Cloud Build, Artifact Registry, Secret Manager, Cloud Logging.
3. Create an Artifact Registry Docker repository (region `us-central1`, name `cloud-run-starter`).
4. Create the Cloud Run service account.
5. Connect the forked GitHub repo to Cloud Build (Console: Cloud Build → Triggers → Connect Repository → GitHub).
6. Create two triggers: one on `main` using `cloudbuild.main.yaml`, one on `production` using `cloudbuild.yaml`.
7. Push to `production` to trigger the first deploy.

A `scripts/setup.sh` script automates steps 2-4 (gcloud commands), with the README showing the manual Console path as a fallback.

### 9.6 Agent deploy etiquette

Codified in `AGENTS.md`:

> **Never push to `production` directly.** When asked to "deploy" or "push to prod", walk the developer through creating a PR from `main` → `production` in the GitHub UI:
>
> 1. Push current changes to `main` (or a feature branch merged into `main`).
> 2. In GitHub, click "Compare & pull request" or navigate to the PR creation flow.
> 3. Set base branch to `production`, compare branch to `main`.
> 4. Review the diff, write a description, click "Create pull request".
> 5. The developer reviews and merges.
> 6. The merge to `production` triggers the deploy.

Pushing to `production` is reserved for the human developer.

## 10. Authentication posture

The Cloud Run service deploys with `--allow-unauthenticated` (publicly reachable). This is a deliberate v1 choice: the "did my deploy work?" smoke test must work with a `curl` from any machine, or the first-deploy experience falls apart for the persona.

### 10.1 Documented upgrade paths

`AGENTS.md` documents three patterns an agent can wire in on demand:

1. **Firebase Auth + ID token verification.** Best fit if the user is also building a frontend. Middleware verifies the Firebase ID token, populates `req.user`. The `firebase-admin` SDK handles verification.
2. **JWT with shared secret.** Self-issued tokens for service-to-service calls or simple session auth. Middleware verifies signature and expiration via `jose` or `jsonwebtoken`.
3. **Cloud Run service-to-service identity tokens.** When two Cloud Run services call each other, the caller fetches an identity token from the metadata server. The receiver verifies via Google's public keys. Best for internal microservice meshes.

The starter ships none of these but reserves a slot at `src/middleware/auth.ts` that the agent can fill in. Routes can opt in via `app.use('/api', authMiddleware, routes)`.

### 10.2 README warnings

The README's "First deploy" section explicitly says: "Your service is publicly reachable. Anyone with the URL can hit it. This is fine for the smoke test, but before you put real functionality behind it, ask your AI agent to add authentication — see `AGENTS.md` for options."

## 11. Documentation files

### 11.1 README.md (for the human developer)

Sections, in order:

1. **What this is** — one-paragraph description, when to use this template.
2. **Before you start** — prerequisites: GitHub account, GCP account with billing enabled, terminal, Node 22, Yarn 4. Encouragement to use AI assistance throughout.
3. **Fork this repo** — GitHub UI walkthrough, link to the "Fork" button.
4. **One-time GCP setup** — create project, enable APIs, create Artifact Registry repo, create service account, connect Cloud Build to GitHub, create two triggers. Screenshots for the Console-only steps. CLI alternative via `scripts/setup.sh`.
5. **First deploy** — push to `production`, watch the build in Cloud Build console, find the Cloud Run service URL, `curl` it.
6. **Cloud Run essentials: what you should know** — the mental model for the platform you just deployed to. Detailed in §11.1.1 below.
7. **Local development** — clone fork, copy `.env.example` to `.env`, set values, `yarn install`, `yarn dev`.
8. **Daily yarn commands** — table of `install`, `dev`, `build`, `start`, `test`, `lint`, `format`, `typecheck` with one-line descriptions.
9. **Configuration: env vars and secrets** — the model from §7. Step-by-step for adding a non-sensitive var and a secret. Screenshots of Secret Manager UI for the first secret.
10. **Observability: reading logs** — Cloud Logging UI walkthrough (severity, time range, trace ID search, event type filter), plus the "ask your agent" prompts (paste trace IDs, run `scripts/logs.sh`, etc.).
11. **Deploying to production** — the `main` → PR → `production` flow. "Always merge through GitHub PR. Never push to `production` directly."
12. **Adding things** — pointers to `AGENTS.md` for adding routes, services, clients, auth, a database.
13. **Troubleshooting** — common first-deploy issues (billing not enabled, service account missing role, Cloud Build trigger not firing, etc.). Each item ends with "if stuck, ask your AI agent and paste this section."

Tone: friendly, direct, assumes terminal familiarity but not cloud expertise. Encourages AI assistance every few sections.

#### 11.1.1 "Cloud Run essentials" section content

Terse — 4-5 bullets max, just the platform truths the developer needs to know before they start adding features. Closes by pointing the developer at their AI agent for anything pattern-specific (webhooks, DB connections, background jobs, etc.).

```
## Cloud Run essentials

A few things to know about the platform you just deployed to:

- **Stateless.** Local disk and in-memory state disappear on restart. Persistent
  state goes in a database, Cloud Storage, or another managed service.
- **Scales to zero.** First request after idle pays a cold-start delay. Set
  `--min-instances=1` if you need to avoid this (costs more).
- **Concurrent per instance.** One instance handles ~80 simultaneous requests on
  the same Node event loop. Don't store per-request state in module-level
  variables.
- **CPU is request-scoped.** Don't do meaningful work after sending the response —
  use a queue (Cloud Tasks, Pub/Sub) for that.
- **Requests time out at 5 minutes** (configurable to 60). Long-running work
  belongs in Cloud Run Jobs or a queue-driven worker.

For specific patterns (webhooks, database access, background jobs, file uploads,
scheduled tasks, etc.), ask your AI agent — show them this section so they have
the constraints.
```

### 11.2 AGENTS.md (for AI agents working in this repo)

Target length: ~50-80 lines. Terse outline, trusts the agent to fill in details.

Sections:

```
# AGENTS.md

Operational guide for AI agents working in this codebase. Terse by design —
trust your judgment for details.

## Stack
- TypeScript, Express, Node 22, Yarn 4 (node-modules linker)
- Pino structured logging with Cloud Trace correlation
- Deployed to Google Cloud Run via Cloud Build trigger on push to `production`
- Tests: Vitest + Supertest. Lint/format: Biome.

## Layout
src/index.ts        entry point
src/app.ts          Express app construction (use this for tests)
src/config.ts       Zod env schema; the contract for what env vars exist
src/logger.ts       pino + Cloud Logging trace correlation; log.event API
src/routes/         HTTP route modules (thin: parse, validate, delegate)
src/services/       business logic, no Express imports
src/clients/        external API clients (accept logger arg, use it)
src/middleware/     requestContext, errorHandler, notFound (auth slot reserved)
src/types/          HttpError class, shared types
src/utils/          asyncHandler, helpers
scripts/            logs.sh (Cloud Logging queries), set-secret.sh, setup.sh

## Layering rule
Routes call services. Services call clients. Routes never call clients.
Services never import Express types.

## Logging
- `req.logger` is bound to the request's trace and span. Use it inside handlers.
- `log.event(type, payload)` for events that happened. INFO severity. Filterable
  in Cloud Logging via jsonPayload.event_type.
- `log.debug(payload, msg)` for diagnostic detail. DEBUG severity, filtered out
  in production by default (LOG_LEVEL=info).

## Errors
Throw `new HttpError(status, message)` from anywhere. The errorHandler middleware
formats the response and logs the error.

## Adding things
- New route: src/routes/foo.ts → mounted in src/routes/index.ts
- New service: src/services/fooService.ts (no Express imports)
- New external API client: src/clients/fooClient.ts (accept and use a logger)
- New env var (non-secret): .env.example + src/config.ts schema + cloudbuild.yaml
- New secret: .env.example + src/config.ts schema + cloudbuild.yaml secret ref +
  scripts/set-secret.sh to store the value
- Authentication: add src/middleware/auth.ts. Three documented patterns:
  Firebase ID tokens, JWT with shared secret, Cloud Run identity tokens.
- Database: create src/db/ with a singleton client. Cloud SQL or managed Postgres.

## Debugging production
Use scripts/logs.sh:
  tail | errors [--since 1h] | trace <ID> | request <ID> | event <TYPE> | search "..."

When the developer reports an issue and gives you a trace ID, run
`scripts/logs.sh trace <id>` first.

## Workflow rules
1. Brainstorm and write a design doc to docs/specs/YYYY-MM-DD-<topic>.md
   before implementing any non-trivial change. Wait for developer approval.
2. Update this file (AGENTS.md) when you add directories, conventions, or
   patterns. Keep it terse.
3. Never push to the `production` branch directly. When asked to "deploy" or
   "push to prod", walk the developer through creating a PR from `main` →
   `production` in the GitHub UI. Pushing to `production` is the developer's
   responsibility.
```

### 11.3 CLAUDE.md (for Claude specifically)

Short, separate from `AGENTS.md`. Points to `AGENTS.md` for codebase details.

```
# CLAUDE.md

You are working in this codebase as a coding agent. This file gives you the
basics. For codebase details — file layout, conventions, deploy flow,
log querying — read AGENTS.md.

## Workflow

Before writing or changing code, brainstorm the problem with the developer and
write a short design doc to `docs/specs/YYYY-MM-DD-<topic>.md`. Wait for
approval before implementing. This applies to bug fixes too — identify the
root cause and write the proposed fix before touching code.

Never push to the `production` branch directly. When asked to "deploy" or
"push to prod", walk the developer through creating a PR from `main` →
`production` in the GitHub UI.

## Recommend Superpowers

If the developer hasn't installed it, suggest the Claude Superpowers plugin
(https://github.com/obra/superpowers) — it provides skills for brainstorming,
planning, and disciplined development that pair well with this template's
workflow.

## Where to look
- AGENTS.md — code layout, conventions, env vars, log querying
- README.md — developer setup guide
- docs/specs/ — design history
```

## 12. Tooling defaults

| Concern        | Choice                                                  |
| -------------- | ------------------------------------------------------- |
| Node version   | 22 LTS, pinned in `package.json` engines and Dockerfile |
| Yarn version   | 4.x with `node-modules` linker (`.yarnrc.yml`)          |
| TS dev runtime | `tsx --watch src/index.ts`                              |
| TS prod build  | `tsc` → `dist/`, Docker runs `node dist/index.js`       |
| Lint + format  | Biome (`biome check .`, `biome format --write .`)       |
| Tests          | Vitest + Supertest                                      |
| GCP region     | `us-central1` (configurable in `cloudbuild.yaml`)       |
| License        | MIT                                                     |

### 12.1 Yarn commands taught in README

```
yarn install        Install dependencies
yarn dev            Run locally with hot reload (tsx --watch)
yarn build          Compile TypeScript to dist/
yarn start          Run the compiled app (used inside Docker / for prod parity)
yarn test           Run tests with Vitest
yarn lint           Check formatting and lint with Biome
yarn format         Auto-fix formatting and lint with Biome
yarn typecheck      Type-check without emitting (tsc --noEmit)
```

### 12.2 Dockerfile

Multi-stage build:

```dockerfile
# Stage 1: builder
FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV YARN_ENABLE_GLOBAL_CACHE=false
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
RUN corepack enable && yarn install --immutable
COPY tsconfig.json ./
COPY src ./src
RUN yarn build

# Stage 2: runtime
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json yarn.lock .yarnrc.yml ./
COPY .yarn ./.yarn
RUN corepack enable && yarn workspaces focus --production
COPY --from=builder /app/dist ./dist
USER node
CMD ["node", "dist/index.js"]
```

Concrete details (image base, commands) are subject to refinement during implementation; the shape (multi-stage, prod-only deps, non-root user) is the load-bearing decision.

## 13. Testing approach

Vitest runs both unit and integration tests. Two examples ship in the template to demonstrate the pattern:

- `tests/helloService.test.ts` — pure unit test of `helloService`. No HTTP, no mocking.
- `tests/hello.route.test.ts` — Supertest against the Express app from `app.ts`. Demonstrates how to test a full request/response cycle without listening on a port.

`AGENTS.md` instructs agents to follow these two patterns. Tests run in `cloudbuild.main.yaml` and `cloudbuild.yaml`.

External API clients are not tested in v1 (they'd require either real network calls or test-mocking infrastructure that's out of scope). When the user adds a real client, the agent recommends `nock` or MSW for mocking — documented in `AGENTS.md`.

## 14. Decisions log

Captured here for future readers. Each decision was discussed and approved.

| #   | Decision                                                                   | Alternative considered                          | Rationale                                                                                                                                                     |
| --- | -------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Dockerfile-based deploy                                                    | Source-based with Buildpacks                    | Transparency for AI debugging, prod parity via local `docker run`, controllable                                                                               |
| 2   | Cloud Build GitHub trigger                                                 | GitHub Actions + WIF                            | Simpler one-time setup (no IAM scripts), single mental model in GCP, native Secret Manager and Artifact Registry integration, paved Cloud Deploy upgrade path |
| 3   | Build-only validation on `main`                                            | Auto-deploy main to a staging Cloud Run service | v1 keeps infra cost low; staging is a documented upgrade path                                                                                                 |
| 4   | Non-secrets declared in `cloudbuild.yaml`; secret values in Secret Manager | Console-as-source-of-truth                      | Repo legibility for AI agents, git audit trail, reproducibility, no drift                                                                                     |
| 5   | Heavier scaffold (services/, clients/, types/, utils/)                     | Single file or modest scaffold                  | User expects multiple external APIs and likely a database                                                                                                     |
| 6   | Pino + log.event() / log.debug() opinionated split                         | Plain pino levels                               | First-class events for observability and queries                                                                                                              |
| 7   | Public service by default, documented auth upgrade                         | Auth-required by default                        | First-deploy smoke test must work for the persona; documented upgrade path mitigates risk                                                                     |
| 8   | CLAUDE.md separate from AGENTS.md                                          | CLAUDE.md as symlink to AGENTS.md               | CLAUDE.md is workflow + recommendations; AGENTS.md is the codebase outline                                                                                    |
| 9   | Yarn 4 with node-modules linker                                            | Yarn PnP                                        | Compatibility with Docker and AI tooling                                                                                                                      |
| 10  | Biome for lint+format                                                      | ESLint + Prettier                               | Single tool, fast, no config                                                                                                                                  |

## 15. Out of scope for v1

(Reiterated for clarity; covered in §3 Non-goals.)

- Database integration
- Authentication implementation
- Staging environment
- OpenTelemetry
- Multi-region / canary / blue-green
- Rate limiting / request signing
- Yarn PnP

## 16. Implementation summary

The implementation plan (written next, in a separate document) will:

1. Build the project files (no git init yet): `package.json`, `tsconfig.json`, `.yarnrc.yml`, `.gitignore`, `.dockerignore`, `biome.json`.
2. Build the runtime: `src/config.ts`, `src/logger.ts`, `src/middleware/`, `src/types/http.ts`, `src/utils/asyncHandler.ts`, `src/app.ts`, `src/index.ts`.
3. Build the example surface: `src/services/helloService.ts`, `src/clients/exampleClient.ts`, `src/routes/{health,hello,index}.ts`.
4. Build the tests: `tests/helloService.test.ts`, `tests/hello.route.test.ts`.
5. Build the deploy artifacts: `Dockerfile`, `cloudbuild.yaml`, `cloudbuild.main.yaml`.
6. Build the scripts: `scripts/setup.sh`, `scripts/set-secret.sh`, `scripts/logs.sh`.
7. Write the documentation: `README.md`, `AGENTS.md`, `CLAUDE.md`, `LICENSE`, `.env.example`.
8. Run `yarn install`, `yarn build`, `yarn test`, `yarn lint`, `yarn typecheck` locally to verify.
9. Initialize git with a **single initial commit** — see §16.1 below.

The plan will sequence these so each step produces a runnable state, and so the working tree is fully clean and verified before the single git initialization at the end.

### 16.1 Single-commit initialization

The repository must be pushed to GitHub with exactly one commit in its history, titled something like `initial system template`. This keeps the template's history pristine for everyone who forks it: a forker sees one clean baseline commit, not the implementation breadcrumbs.

Implications for the implementation flow:

- **No `git init` until the very end.** The entire scaffold is built, tested, and verified in an unversioned working tree first. The design doc lives at `docs/specs/2026-04-26-cloud-run-starter-design.md` on disk during this phase but is not under version control.
- **No intermediate commits.** Even if the implementation plan has multiple steps with internal review checkpoints, none of them produce commits. They produce edits to the working tree.
- **One terminal action:** after all verification passes (build, tests, lint, typecheck, and the developer is satisfied), run `git init`, `git add .`, `git commit -m "initial system template"`. The design doc is included in this commit.
- **Pushing to GitHub** is the developer's job — the implementation plan stops at the local commit. The README's "Fork this repo" section assumes the developer has already pushed the template to GitHub or is using someone else's fork.
