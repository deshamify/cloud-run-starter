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
