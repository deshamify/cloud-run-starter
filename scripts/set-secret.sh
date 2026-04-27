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
