# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**EcoExpense**: A RedwoodJS-based web application for tracking expenses and their associated emissions.

## Development Commands

```bash
yarn rw exec seed  # Seed database with sample data

# Grant platform superuser (the only way to create one)
yarn rw exec makeSuperuser --email someone@example.com
```

## Environment Variables

- `GOOGLE_TRAVEL_API_KEY` - Google Travel Impact Model (future-flight emissions, API side only; set in the root `.env` locally and in the host's environment variables in production)

## Common Development Workflows

**Database branches & migrations:**
- Neon branches (`main`/`dev`/`test`), migration rules and Netlify env scoping: `docs/database-workflow.md`. Run `migrate dev` only against `dev`, never `main`.

**File uploads:**
- Bucket setup/CORS/public-read runbook: `docs/gcs-bucket-setup.md` (CORS config lives in `infra/gcs-cors.json`; `GOOGLE_CLOUD_*` vars must be in the **root** `.env`, not `api/.env`)

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (emelleby/rw-ecoExpense) via the gh CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-label vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one CONTEXT.md + docs/adr/ at the repo root. See `docs/agents/domain.md`.
