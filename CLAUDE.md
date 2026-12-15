# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**EcoExpense**: A CedarJS-based (formerly RedwoodJS) web application for tracking expenses and their associated emissions. Uses PostgreSQL for data storage, Clerk for authentication, and Tailwind CSS for styling.

## Architecture

- **CedarJS full-stack framework** (the maintained fork of RedwoodJS) with GraphQL API
- **PostgreSQL database** with Prisma ORM
- **Clerk authentication** (Clerk React + Clerk API)
- **Frontend**: React + Vite with TypeScript
- **Styling**: Tailwind CSS with shadcn/ui components
- **File Upload**: Google Cloud Storage integration
- **Maps Integration**: Google Maps API

## Directory Structure

- `/api` - GraphQL API services and database layer
  - `/db/schema.prisma` - Database schema definition
  - `/src/services/` - Business logic for GraphQL queries/mutations
  - `/src/graphql/` - GraphQL schema definitions (SDL)
- `/web` - React frontend
  - `/src/components/` - Reusable React components
  - `/src/pages/` - Page components (Cedar's routing)
  - `/src/layouts/` - Layout components
  - `/ui/` - shadcn/ui components (add more from `web/` with `npx shadcn@2.10.0 add <component>`; config in `web/components.json`)

## Key Models

**Core entities:**
- User (authenticated via Clerk)
- Organization → Project → Trip → Expense
- ExpenseCategory, Sector (for CO2 calculations)
- Receipt (file attachments)
- WorkEntry, Rate (time tracking for billing)
- Customer (external billing)

## Development Commands

**Setup & Installation:**
```bash
# Install dependencies
yarn install

# Setup database
yarn cedar prisma migrate dev
yarn cedar exec seed  # Seed database with sample data

# Grant platform superuser (the only way to create one)
yarn cedar exec makeSuperuser --email someone@example.com
```

**Development:**
```bash
# Start both API and web
yarn cedar dev

# Start services individually
yarn cedar dev --forward=\"--api\"
yarn cedar dev --forward=\"--web\"

# Database management
yarn cedar prisma generate          # Generate Prisma client
yarn cedar prisma studio           # Database GUI
yarn cedar prisma migrate dev      # Create and apply migrations
```

**Testing:**
```bash
# Run all tests
yarn cedar test

# Run specific test types
yarn cedar test api                # API tests only
yarn cedar test web                # Web tests only

# Run specific test files
yarn cedar test api expenses       # Vitest filter by file name
```

**Production/Deployment:**
```bash
# Build for production
yarn cedar build

# Deploy to Netlify (configured via netlify.toml)
yarn cedar deploy netlify
```

## Environment Variables

Required variables (see cedar.toml):
- `DATABASE_URL` - PostgreSQL connection string
- `CLERK_PUBLISHABLE_KEY` - Clerk authentication key
- `CLERK_SECRET_KEY` - Clerk server-side key
- `GOOGLE_MAPS_API_KEY` - Maps integration
- `QUETZAL_API_KEY` - CO2 emissions calculations
- `GOOGLE_TRAVEL_API_KEY` - Google Travel Impact Model (future-flight emissions, API side only; set in the root `.env` locally and in the host's environment variables in production)

## Common Development Workflows

**Adding new database models:**
1. Add to `/api/db/schema.prisma`
2. Run `yarn cedar prisma migrate dev --name <migration_name>`
3. Create GraphQL SDL in `/api/src/graphql/`
4. Create corresponding service in `/api/src/services/`
5. Scaffold web components if needed: `yarn cedar g sdl <model_name>`

**Database branches & migrations:**
- Neon branches (`main`/`dev`/`test`), migration rules and Netlify env scoping: `docs/database-workflow.md`. Run `migrate dev` only against `dev`, never `main`.

**Accessing authentication:**
- Web side: `import { useAuth } from 'src/auth'`
- API side: roles, organization and status come from our database (`Membership`, `User.isSuperuser`), never from Clerk metadata (`docs/adr/0001-membership-in-database.md`). `getCurrentUser` in `api/src/lib/auth.ts` builds `context.currentUser` for the active organization.
- SDL: `@requireAuth` means an active membership; add `roles: [...]` for admin/superuser; `@requireSignedIn` for onboarding only; `@skipAuth` only on `sharedTripReport`.
- Services must check access themselves with the helpers in `api/src/lib/authz.ts` (`me()`, `readableByMe`, `writableByMe`, `assert…`, `audit`): service tests do not run SDL directives.
- Auth changes are test first, at the seams in `docs/auth-hardening-plan.md` section 4; that document is the plan and its current state.

**File uploads:**
- API: GCS signed upload URLs are generated in the receipts service (/api/src/services/receipts/receipts.ts)
- Frontend: See `components/Expense/ExpenseForm/UploadReciepts.tsx`
- - Bucket setup/CORS/public-read runbook: `docs/gcs-bucket-setup.md` (CORS config lives in `infra/gcs-cors.json`; `GOOGLE_CLOUD_*` vars must be in the **root** `.env`, not `api/.env`)

**Emissions calculations:**
- CO2 factors stored in Sector model
- Calculations handled in expense service (/api/src/services/expenses/expenses.ts)

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (emelleby/rw-ecoExpense) via the gh CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-label vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one CONTEXT.md + docs/adr/ at the repo root. See `docs/agents/domain.md`.
