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
