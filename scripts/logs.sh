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
    TRACE_ID="${ARGS[0]:-}"
    if [[ -z "${TRACE_ID}" ]]; then
      echo "usage: scripts/logs.sh trace <TRACE_ID>" >&2; exit 1
    fi
    run_query "trace=\"projects/${PROJECT_ID}/traces/${TRACE_ID}\""
    ;;
  request)
    REQUEST_ID="${ARGS[0]:-}"
    if [[ -z "${REQUEST_ID}" ]]; then
      echo "usage: scripts/logs.sh request <REQUEST_ID>" >&2; exit 1
    fi
    run_query "jsonPayload.request_id=\"${REQUEST_ID}\""
    ;;
  event)
    EVENT_TYPE="${ARGS[0]:-}"
    if [[ -z "${EVENT_TYPE}" ]]; then
      echo "usage: scripts/logs.sh event <EVENT_TYPE>" >&2; exit 1
    fi
    run_query "jsonPayload.event_type=\"${EVENT_TYPE}\""
    ;;
  search)
    QUERY="${ARGS[0]:-}"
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
