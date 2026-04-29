# OpenAI File Search Client Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `src/clients/openaiClient.ts` — a factory-based client that queries a pre-configured OpenAI vector store via the Responses API and returns the model's synthesized answer.

**Architecture:** A factory function `createOpenAIClient(opts)` follows the project's existing client pattern (options object with `logger: AppLogger`, returns a named interface). Config is loaded from the module-level `config` singleton. An integration test against the real OpenAI API skips when credentials are absent.

**Tech Stack:** `openai` npm package (Node SDK), Vitest integration test, Zod config schema, pino `AppLogger`.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `package.json` / `yarn.lock` | Modify | Add `openai` dependency |
| `src/config.ts` | Modify | Add `OPENAI_API_KEY`, `OPENAI_VECTOR_STORE_ID`, `OPENAI_MODEL` |
| `.env.example` | Modify | Document the three new vars |
| `src/clients/openaiClient.ts` | Create | `OpenAIClient` interface + `createOpenAIClient` factory |
| `tests/clients/openaiClient.test.ts` | Create | Integration test, skips when creds absent |
| `cloudbuild.yaml` | Modify | Wire secret + env vars for Cloud Run deploy |

---

## Task 1: Install openai package and update config

**Files:**
- Modify: `package.json` / `yarn.lock`
- Modify: `src/config.ts`
- Modify: `.env.example`

- [ ] **Step 1: Install the openai package**

```bash
yarn add openai
```

Expected: `openai` appears in `dependencies` in `package.json`.

- [ ] **Step 2: Add the three OpenAI fields to `src/config.ts`**

Add the following inside `ConfigSchema` (after the `API_KEYS` block, before the closing `}`):

```typescript
  OPENAI_API_KEY: z
    .string()
    .default('')
    .refine((v) => process.env.NODE_ENV !== 'production' || v.length > 0, {
      message: 'OPENAI_API_KEY must be set in production',
    }),
  OPENAI_VECTOR_STORE_ID: z
    .string()
    .default('')
    .refine((v) => process.env.NODE_ENV !== 'production' || v.length > 0, {
      message: 'OPENAI_VECTOR_STORE_ID must be set in production',
    }),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
```

- [ ] **Step 3: Document the new vars in `.env.example`**

Append to the `# --- Secrets` section (after the `API_KEYS` block):

```bash
# OpenAI API key for file search via the Responses API. Set via:
#   scripts/set-secret.sh openai-api-key
OPENAI_API_KEY=

# OpenAI vector store ID (format: vs_xxxx). Find it in the OpenAI Platform
# dashboard under Storage > Vector Stores.
OPENAI_VECTOR_STORE_ID=vs_your_id_here

# OpenAI model used for file search responses. Defaults to gpt-4o-mini.
OPENAI_MODEL=gpt-4o-mini
```

- [ ] **Step 4: Run typecheck to confirm no errors**

```bash
yarn typecheck
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add package.json yarn.lock src/config.ts .env.example
git commit -m "feat: add openai package and config fields for file search"
```

---

## Task 2: Write stub client and integration test

**Files:**
- Create: `src/clients/openaiClient.ts` (stub)
- Create: `tests/clients/openaiClient.test.ts`

- [ ] **Step 1: Create the stub client at `src/clients/openaiClient.ts`**

```typescript
import type { AppLogger } from '../logger.js';

export interface OpenAIClient {
  search(instructions: string, input: string): Promise<string>;
}

export interface OpenAIClientOptions {
  logger: AppLogger;
}

export function createOpenAIClient(_opts: OpenAIClientOptions): OpenAIClient {
  return {
    async search(_instructions: string, _input: string): Promise<string> {
      throw new Error('Not implemented');
    },
  };
}
```

- [ ] **Step 2: Create the integration test at `tests/clients/openaiClient.test.ts`**

```typescript
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { createOpenAIClient } from '../../src/clients/openaiClient.js';
import type { AppLogger } from '../../src/logger.js';

const hasCredentials =
  Boolean(process.env.OPENAI_API_KEY) && Boolean(process.env.OPENAI_VECTOR_STORE_ID);

const logger = Object.assign(pino({ level: 'silent' }), {
  event: () => {},
}) as AppLogger;

describe.skipIf(!hasCredentials)('openaiClient', () => {
  it(
    'search returns a non-empty string',
    { timeout: 30_000 },
    async () => {
      const client = createOpenAIClient({ logger });
      const result = await client.search(
        'Answer based on the provided documents.',
        'What is this document about?',
      );
      expect(typeof result).toBe('string');
      expect(result.length).toBeGreaterThan(0);
    },
  );
});
```

- [ ] **Step 3: Run typecheck to confirm test compiles**

```bash
yarn typecheck
```

Expected: no errors.

- [ ] **Step 4: Run the test — expect it to skip (no credentials in env)**

```bash
yarn vitest run tests/clients/openaiClient.test.ts
```

Expected output (credentials absent):
```
✓ tests/clients/openaiClient.test.ts (0 tests | 1 skipped)
```

If `OPENAI_API_KEY` and `OPENAI_VECTOR_STORE_ID` happen to be set in your shell, the test will run and fail with `Error: Not implemented` — that is also the correct TDD outcome.

- [ ] **Step 5: Commit**

```bash
git add src/clients/openaiClient.ts tests/clients/openaiClient.test.ts
git commit -m "feat: add stub openaiClient and integration test"
```

---

## Task 3: Implement the client

**Files:**
- Modify: `src/clients/openaiClient.ts`

- [ ] **Step 1: Replace the stub with the full implementation**

Replace the entire contents of `src/clients/openaiClient.ts` with:

```typescript
import OpenAI, { AuthenticationError, OpenAIError, RateLimitError } from 'openai';
import { config } from '../config.js';
import type { AppLogger } from '../logger.js';
import { HttpError } from '../types/http.js';

export interface OpenAIClient {
  search(instructions: string, input: string): Promise<string>;
}

export interface OpenAIClientOptions {
  logger: AppLogger;
}

export function createOpenAIClient(opts: OpenAIClientOptions): OpenAIClient {
  const openai = new OpenAI({ apiKey: config.OPENAI_API_KEY });

  return {
    async search(instructions: string, input: string): Promise<string> {
      opts.logger.event('external_api.openai.request', {
        model: config.OPENAI_MODEL,
        vector_store_id: config.OPENAI_VECTOR_STORE_ID,
      });

      try {
        const response = await openai.responses.create({
          model: config.OPENAI_MODEL,
          instructions,
          input,
          tools: [
            {
              type: 'file_search' as const,
              vector_store_ids: [config.OPENAI_VECTOR_STORE_ID],
            },
          ],
        });

        opts.logger.event('external_api.openai.response', {
          model: config.OPENAI_MODEL,
        });

        return response.output_text;
      } catch (err) {
        if (err instanceof AuthenticationError) {
          opts.logger.error({ err }, 'openai authentication error — check OPENAI_API_KEY');
          throw new HttpError(500, 'Internal server error');
        }
        if (err instanceof RateLimitError) {
          opts.logger.warn({ err }, 'openai rate limit exceeded');
          throw new HttpError(429, 'Too many requests');
        }
        if (err instanceof OpenAIError) {
          opts.logger.error({ err }, 'openai upstream error');
          throw new HttpError(502, 'Upstream error');
        }
        throw err;
      }
    },
  };
}
```

- [ ] **Step 2: Run typecheck**

```bash
yarn typecheck
```

Expected: no errors.

- [ ] **Step 3: Run the integration test with real credentials**

Set your credentials in the shell first:

```bash
export OPENAI_API_KEY=sk-...
export OPENAI_VECTOR_STORE_ID=vs_...
```

Then run:

```bash
yarn vitest run tests/clients/openaiClient.test.ts
```

Expected output:
```
✓ tests/clients/openaiClient.test.ts (1)
  ✓ openaiClient > search returns a non-empty string
```

- [ ] **Step 4: Run the full test suite to confirm no regressions**

```bash
yarn test
```

Expected: all tests pass (the integration test skips if credentials are not exported for the full run — that is fine).

- [ ] **Step 5: Commit**

```bash
git add src/clients/openaiClient.ts
git commit -m "feat: implement openaiClient with OpenAI Responses API file search"
```

---

## Task 4: Update Cloud Build configuration

**Files:**
- Modify: `cloudbuild.yaml`

- [ ] **Step 1: Add `OPENAI_API_KEY` to `--set-secrets` and add `OPENAI_VECTOR_STORE_ID` / `OPENAI_MODEL` to `--set-env-vars`**

In `cloudbuild.yaml`, locate the `deploy` step args and replace:

```yaml
      - >-
        --set-env-vars=NODE_ENV=production,LOG_LEVEL=info,CORS_ORIGINS=
      - --set-secrets=API_KEYS=api-keys:latest
```

with:

```yaml
      - >-
        --set-env-vars=NODE_ENV=production,LOG_LEVEL=info,CORS_ORIGINS=,OPENAI_VECTOR_STORE_ID=vs_REPLACE_WITH_YOUR_ID,OPENAI_MODEL=gpt-4o-mini
      - --set-secrets=API_KEYS=api-keys:latest,OPENAI_API_KEY=openai-api-key:latest
```

**Important:** replace `vs_REPLACE_WITH_YOUR_ID` with your actual OpenAI vector store ID (found in OpenAI Platform > Storage > Vector Stores).

- [ ] **Step 2: Store the OpenAI API key in Secret Manager**

```bash
scripts/set-secret.sh openai-api-key
```

When prompted, paste your OpenAI API key. This stores it as `openai-api-key` in Cloud Secret Manager and grants the Cloud Run service account access.

- [ ] **Step 3: Commit**

```bash
git add cloudbuild.yaml
git commit -m "feat: wire OPENAI_API_KEY secret and env vars in cloudbuild.yaml"
```
