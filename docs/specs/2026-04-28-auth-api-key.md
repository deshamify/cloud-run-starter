# Auth: API Key Middleware

**Date:** 2026-04-28  
**Status:** Pending approval

## Problem

The service is publicly accessible. We need to restrict access to known internal
services and 3rd-party webhook senders.

## Decision

Bearer token auth via a shared API key stored in Cloud Secret Manager. All
callers include `Authorization: Bearer <key>` in every request. The middleware
validates the token on every route except `/health` (which Cloud Run needs
unauthenticated for health checks).

Multiple keys are supported (comma-separated secret value) so we can issue
per-caller keys and rotate them independently without downtime.

## Approach

### 1. New secret: `API_KEYS`

Stored in Cloud Secret Manager. Value is a comma-separated list of valid keys,
e.g. `key-internal-svc,key-stripe-webhook,key-partner-xyz`.

### 2. Config (`src/config.ts`)

Add `API_KEYS` field — parsed from env, split on comma, non-empty required in
production.

### 3. Middleware (`src/middleware/auth.ts`)

```
Authorization: Bearer <key>  →  check key in set  →  401 if missing/invalid
```

- Skips `/health` (Cloud Run liveness/readiness probes must remain open).
- Returns `401 Unauthorized` with JSON `{ error: "Unauthorized" }` on failure.
- Uses constant-time comparison (`timingSafeEqual`) to prevent timing attacks.

### 4. Wire into `app.ts`

Mount auth middleware after `requestContext` and before routes.

### 5. Cloud Build (`cloudbuild.yaml`)

Add `API_KEYS` to `--set-secrets` so it's injected at deploy time.

## Files changed

| File | Change |
|---|---|
| `src/config.ts` | Add `API_KEYS` env var (array of strings) |
| `src/middleware/auth.ts` | New — bearer token validation |
| `src/app.ts` | Mount auth middleware |
| `cloudbuild.yaml` | Add `API_KEYS` to `--set-secrets` |
| `.env.example` | Document `API_KEYS` |

## Out of scope

- Per-route HMAC signature verification (e.g. Stripe webhook signatures) — add
  per-route middleware later if a specific 3rd party requires it.
- Firebase / OIDC / OAuth — not needed for this use case.

## Open questions for developer

1. Should `/health` be the only open route, or are there others (e.g. a public
   landing page)?
2. Do any current 3rd parties have a specific auth format requirement (e.g.
   Stripe expects HMAC, not bearer tokens)?
