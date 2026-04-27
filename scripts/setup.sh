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
echo "     Cloud Build -> Triggers -> Connect Repository -> GitHub"
echo "  2) Create two triggers:"
echo "     - Branch: ^main\$         Config: cloudbuild.main.yaml"
echo "     - Branch: ^production\$   Config: cloudbuild.yaml"
echo "  3) The Cloud Build service account needs roles/run.admin and"
echo "     roles/iam.serviceAccountUser on ${SA_EMAIL}."
echo "     The trigger creation flow prompts for these — accept the defaults."
echo "  4) Push to the production branch to trigger the first deploy."
