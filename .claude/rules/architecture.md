# Architecture and data rules

Loaded every session. The non-negotiable rules of Investhesis. Details, commands and per-feature notes
are in `CLAUDE.md` and `docs/overview/code-map/`; the product brief (`Multi-Market Stock Watchlist Brief.md`)
is the source of truth for what to build.

## Architecture

- **API-first.** One TypeScript API (`apps/api`, Node 24+, Fastify 5) is the only thing that touches the
  database. The web app (`apps/web`, a Vite React SPA) is a client of it and never reads the database
  or the Supabase Data API.
- **Postgres behind our own interface.** Supabase Postgres, reached only through Drizzle on `pg` with
  `DATABASE_URL`, on a direct or session-pooler connection (never the transaction pooler).
- **The Supabase CLI owns the schema.** All DDL is SQL in `supabase/migrations/`. Drizzle is for queries
  only: typings are hand-written in `apps/api/src/db/schema/` and checked by the drift test. No
  drizzle-kit migrations.
- All application tables live in the **`app` schema**, with RLS on and no policy, so only the API's
  owner role reads them.
- **Every row belongs to a user.** Every business table carries `user_id`; every query is scoped by
  `identity.userId` in the repository; another user's row is `404 not_found`. Tests must prove one
  user never sees another user's rows. v1 is single-user per account: no tenants or memberships.
- **Auth is Supabase Auth**, sign-up closed. The API verifies access tokens (JWKS) behind
  `IdentityResolver`; `AUTH_MODE=mock` is for development and tests and is refused in production.
- **Shared rules live in `packages/domain`** (vocabulary, Zod schemas, decimal helpers, grouping): no I/O,
  only Zod, erasable TypeScript. The API and the web both validate with it; do not duplicate a rule.
- **Third-party services go behind a port** in `apps/api/src/integrations/`: one adapter per vendor, a
  fake, and a shared contract suite. The vendor SDK is imported only there.
- **The OpenAPI spec is the contract.** The API generates it (Zod + `@fastify/swagger`) and serves it at
  `/openapi.json`.
- **The stack is settled** (owner decision, 2026-11-21): React + Vite SPA, Fastify, Supabase Postgres,
  Drizzle. A request that needs another stack (SSR, another database, another language) goes to the
  owner first.

## Data and privacy

- **Shares, cost and holdings never go to a third party**, the data provider included, and never reach
  a log line: amounts, notes, names and keys are redacted in `apps/api/src/lib/logger.ts`.
- **Decimals are strings.** Money, shares and rates are `numeric` in the database and decimal strings
  in the API and the web; use the domain's exact helpers, never floats.
- **Markets are first-class:** market, exchange and currency are stored per stock, and a market's own
  taxonomy is stored beside the unified lens value, never instead of it.
- **Auto against manual values are tracked per field**, so a refresh never overwrites the investor's
  own entry.
- **A provider failure never blocks saving.** The stock keeps its last values.
- **Canonical data does not change with the UI language:** requests, addresses, files and sort order
  are the same in Thai and English.

## Open questions

The questions the brief leaves open (for example the data provider of each market) are the
owner's to answer. Do not settle one in code; ask first. Answers already given are in `CLAUDE.md`
and the feature documents.
