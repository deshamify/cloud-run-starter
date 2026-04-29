# OpenAI File Search Client

**Date:** 2026-04-29
**Status:** Approved

## Problem

The service needs to query a pre-configured OpenAI vector store and return a
model-synthesized answer. No client for OpenAI exists yet.

## Decision

Add `src/clients/openaiClient.ts` using the OpenAI Node SDK. The client exposes
a single `search(instructions, input)` method backed by the Responses API with
the `file_search` tool. The vector store ID and model are preconfigured via env
vars.

## Design

### Config (`src/config.ts`)

Three new values:

| Name | Storage | Required | Default |
|---|---|---|---|
| `OPENAI_API_KEY` | Secret Manager | yes | — |
| `OPENAI_VECTOR_STORE_ID` | Env var | yes | — |
| `OPENAI_MODEL` | Env var | no | `gpt-4o-mini` |

### Client (`src/clients/openaiClient.ts`)

Factory function pattern, consistent with codebase convention:

```typescript
createOpenAIClient(logger: Logger): { search(instructions: string, input: string): Promise<string> }
```

- Instantiates `new OpenAI({ apiKey: config.OPENAI_API_KEY })` once at creation time.
- `search()` calls `openai.responses.create()` with:
  - `model`: `config.OPENAI_MODEL`
  - `instructions`: caller-supplied system prompt
  - `input`: caller-supplied user message
  - `tools`: `[{ type: "file_search", vector_store_ids: [config.OPENAI_VECTOR_STORE_ID] }]`
- Returns `response.output_text` — the SDK's convenience accessor for the synthesized answer.
- Logs model and vector store ID at call time via the logger arg.

### Error handling

OpenAI SDK errors are caught and re-thrown as `HttpError`:

| OpenAI error | HttpError status |
|---|---|
| `AuthenticationError` | `500` (misconfiguration) |
| `RateLimitError` | `429` |
| Any other `OpenAIError` | `502` |
| Unknown | re-thrown as-is |

All errors are logged before re-throwing.

### Testing (`tests/clients/openaiClient.test.ts`)

Integration test against the real OpenAI API. If `OPENAI_API_KEY` or
`OPENAI_VECTOR_STORE_ID` are absent from the environment, the test skips.
Covers the happy path: `search()` returns a non-empty string for a sample query.

## Files changed

| File | Change |
|---|---|
| `src/clients/openaiClient.ts` | New — factory + `search()` |
| `src/config.ts` | Add `OPENAI_API_KEY`, `OPENAI_VECTOR_STORE_ID`, `OPENAI_MODEL` |
| `cloudbuild.yaml` | Add `OPENAI_API_KEY` to `--set-secrets`; others to `--set-env-vars` |
| `.env.example` | Document all three vars |
| `package.json` / `yarn.lock` | Add `openai` package |
| `tests/clients/openaiClient.test.ts` | New — integration test, skips if env vars absent |

## Out of scope

- Route and service layer — caller wires those up separately.
- Per-request vector store selection — store ID is fixed at startup.
- File upload / vector store management — vector store already exists.
- Unit tests for error-mapping branches — straightforward enough to add later if logic grows.
