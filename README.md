# Investhesis

A personal, account-backed web app for one investor to track US and Thai (SET/mai) stocks. Each
stock is classified on the same set of lenses, so you can see where a portfolio is concentrated:
groups at or above a threshold (40 % by default) are flagged.

The product brief is [`Multi-Market Stock Watchlist Brief.md`](./Multi-Market%20Stock%20Watchlist%20Brief.md).
Feature plans (requirements, design, dev plan, test cases and reports) are under
[`docs/features/`](./docs/features).

## Features

- **Stocks and lists:** add and edit stocks across markets (US/TH), group them in lists, CSV/XLSX import with a preview.
- **Search, filter and export:** filters and search kept in the address, CSV and clipboard export, full JSON/CSV backup.
- **Positions:** a buy/sell trade log per stock, several portfolios with their own currency, a portfolio weights ring.
- **Concentration:** group by any lens, by count or by value at cost (USD converted at a saved rate).
- **Value chains:** managed chains with Upstream / Midstream / Downstream stages, shown as lanes or a graph.
- **Research:** a dated thesis log, stock relations (suppliers, customers, competitors), notes, financial statements, CEO history.
- **Thai and English UI**, light and dark theme.

## Stack

A pnpm workspace:

| Package | What it is |
|---|---|
| `apps/web` (`@investhesis/web`) | React 19 + TypeScript SPA on Vite, Tailwind v4, shadcn/ui, React Router |
| `apps/api` (`@investhesis/api`) | Fastify 5 + TypeScript API, Zod, Drizzle on `pg`, OpenAPI at `/openapi.json` |
| `packages/domain` (`@investhesis/domain`) | Shared vocabulary and rules (Zod schemas, exact decimal helpers, grouping) |

The database is Supabase (Postgres); only the API talks to it. Sign-in is Supabase Auth (email and
password). Public sign-up is closed: accounts are created by the owner (see
[`supabase/README.md`](./supabase/README.md)).

## Requirements

- Node **26.14.0** (`.nvmrc`)
- pnpm 12 (`corepack enable`)
- Docker (for local Supabase)

## Getting started

```sh
pnpm install

# Environment files (git-ignored)
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env   # sets VITE_AUTH_MODE=mock

# Local Supabase (Docker) and schema
pnpm db:start
pnpm db:reset

# Web on http://localhost:5173, API on http://localhost:3000
pnpm dev
```

Auth modes:

- `mock` (development and tests): every request runs as one user. Set `AUTH_MODE=mock` and
  `MOCK_USER_ID` in `apps/api/.env`, and `VITE_AUTH_MODE=mock` in `apps/web/.env`. Refused in production.
- `supabase` (default): real sign-in. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`
  (from `supabase status`), and create an account through Studio or the Admin API.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` / `dev:web` / `dev:api` | Start the dev servers |
| `pnpm lint` | oxlint across the workspace, `e2e/` and `scripts/` |
| `pnpm typecheck` | `tsc -b`, including `e2e/` |
| `pnpm test` | Vitest for domain, API and web, then the e2e-lib tests |
| `pnpm build` | Production build |
| `pnpm test:quick [ref]` | Tests related to the changes since `ref` (default `main`) |
| `pnpm test:e2e` | Playwright suite (first run: `pnpm exec playwright install chromium`) |
| `pnpm test:supabase` | Checks of the local Supabase settings and database |
| `pnpm db:start` / `db:stop` / `db:reset` | Manage the local Supabase stack |

## Full test gate

Run from the repo root, in order:

```sh
pnpm db:start && pnpm db:reset
pnpm test:supabase
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

Do not run the unit suites while an E2E run is active: they refuse to start (exit code 3) while
`e2e/.output/e2e-run.lock` is held.

## Deployment

Production releases run only when a version tag `vX.Y.Z` is pushed
(`.github/workflows/deploy.yml`): migrations and Auth settings go to Supabase, and the API and web
images go to DigitalOcean App Platform (`.do/app.yaml`). Setup, secrets, releasing and rollback are
in [`docs/overview/runbooks/deploy.md`](./docs/overview/runbooks/deploy.md).

## Repository layout

```
apps/web/          React SPA
apps/api/          Fastify API
packages/domain/   Shared domain rules
supabase/          Migrations, config and seed
e2e/               Playwright specs and helpers
scripts/           Dev, database and report scripts
docs/features/     Per-feature plans and test reports
```

More detail for contributors and agents is in [`CLAUDE.md`](./CLAUDE.md).
