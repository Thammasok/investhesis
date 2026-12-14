---
version: 1.1
status: approved
date: 2026-12-14
requires: requirements.md
---

# System Design: AI Providers v1.1 (zero-setup dev secret)

v1.1 adds one dev-time step before the API's dev process starts and one start-up warning. The
database, the routes, the sealing code (`lib/secret-box.ts`), the web and the catalogues stay as
built in v1.0 ([design](../v1.0/design.md)).

## Architecture Overview

```mermaid
flowchart LR
  dev["pnpm dev / pnpm dev:api<br/>(apps/api script dev)"] --> gen["scripts/ai-dev-secret.mjs<br/>(thin I/O shell)"]
  gen --> plan["scripts/lib/dev-secret.ts<br/>planDevSecret (pure)"]
  gen -- "make once, 0600,<br/>temp + link" --> file[("apps/api/.env.dev-secrets<br/>git-ignored")]
  dev --> node["node --watch<br/>--env-file-if-exists=.env.dev-secrets<br/>--env-file-if-exists=../../.env<br/>--env-file-if-exists=.env<br/>src/main.ts"]
  file --> node
  node --> cfg["config/env.ts loadConfig<br/>(unchanged rule)"]
  cfg --> warn["startupWarnings(config)<br/>FR-105"]
  prod["node dist/main.js<br/>(production start)"] --> cfg
```

The production start command (`node dist/main.js`) passes no `--env-file`, so it can never read
the generated file ([FR-104](requirements.md#fr-104)).

## Components

| Component | Responsibility |
|-----------|----------------|
| `scripts/lib/dev-secret.ts` (new, pure) | `planDevSecret({ shellValue, envFiles, secretFile })` returns one of `use-shell`, `use-env-file` (names the file), `keep` (file holds a valid secret), `invalid` (file exists but holds no valid secret: message names the file and the fix), `create`. `isValidSecret(text)`: standard base64 that decodes to exactly 32 bytes, the same rule as `aiKeySecret` in `apps/api/src/config/env.ts`. `secretFileText(bytes)` returns `AI_KEY_SECRET=<base64>\n` plus a comment line saying what the file is and not to delete it. Uses `node:util` `parseEnv` to read file text. It does no I/O and never puts a secret in a returned message. |
| `scripts/ai-dev-secret.mjs` (new) | Reads `process.env.AI_KEY_SECRET`, the text of `.env` (repo root), `apps/api/.env` and `apps/api/.env.dev-secrets` (each if present), calls `planDevSecret`, and on `create` writes the file safely ([ADR-103](#key-decisions)). Prints one line per outcome (`made apps/api/.env.dev-secrets`, `keeping ...`, `AI_KEY_SECRET set in ...`, or the `invalid` warning) and never the value. Always exits 0, so a problem with the secret never blocks `pnpm dev` ([FR-102](requirements.md#fr-102)). No nested `pnpm`, no `openssl` ([NFR-104](requirements.md#nfr-104)). |
| `apps/api/package.json` `dev` | `node ../../scripts/ai-dev-secret.mjs && node --watch --env-file-if-exists=.env.dev-secrets --env-file-if-exists=../../.env --env-file-if-exists=.env src/main.ts` ([FR-101](requirements.md#fr-101), [FR-103](requirements.md#fr-103)). |
| `apps/api/src/config/startup-warnings.ts` (new) | `startupWarnings(config): { msg, fields }[]`. It returns the AI-secret warning when `aiKeySecret` is unset and `nodeEnv !== 'production'` ([FR-105](requirements.md#fr-105)). The existing `AUTH_MODE=mock` warning moves here too, so both are tested in one place. `main.ts` logs each with `app.log.warn`. |
| `apps/api/.env.example`, `CLAUDE.md` | Docs ([FR-106](requirements.md#fr-106)). |

## Data Model

No database change. One local file:

```
apps/api/.env.dev-secrets   (git-ignored by `.env.*`; mode 0600 on POSIX)
# Made by scripts/ai-dev-secret.mjs for local development. Seals the AI keys saved on Settings › AI.
# Deleting it makes every saved key unreadable. Production sets AI_KEY_SECRET in its environment.
AI_KEY_SECRET=<base64 of 32 random bytes>
```

## API Contracts

No route changes. `503 ai_unavailable` without a secret and `500 ai_key_unreadable` for a key
sealed under another secret behave as in v1.0. The second is what the investor sees if the dev file
is deleted while keys are saved: the page already says "The saved key cannot be read. Enter the
key again."

## Precedence (FR-103)

From Node's documentation for `--env-file` (checked 2026-12-14 for Node 24+): when several
`--env-file` flags define the same variable, a later file overrides an earlier one, and a variable
already set in the process environment beats every file. With the flag order above, the result is:

| Source | Wins over |
|---|---|
| shell environment (`AI_KEY_SECRET=… pnpm dev:api`) | every file |
| `apps/api/.env` | repo-root `.env`, `.env.dev-secrets` |
| repo-root `.env` | `.env.dev-secrets` |
| `apps/api/.env.dev-secrets` | nothing |

The generator applies the same order *before* making a file. If the shell or either `.env` sets a
non-empty `AI_KEY_SECRET`, no file is made, so a secret set by hand is never shadowed and never
duplicated. An empty `AI_KEY_SECRET=` counts as unset, the same as `optional()` in `env.ts`. An
invalid value set by hand is not the generator's concern: `loadConfig` refuses it with its v1.0
message.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-101: Where the dev secret is made | (a) in the API at start-up (`main.ts` writes a file); (b) a script run by the `dev` command; (c) a `predev` hook; (d) in `db:start` with `db:keys` | (b) | (a) puts file writes and secret making in app code that also runs in production, and `process.env` is read only in `env.ts`. (c) pnpm does not run `pre*` hooks for user scripts by default. (d) Some `pnpm dev:api` runs never call `db:start` (the API starts without a database). (b) sits only on the dev path ([FR-104](requirements.md#fr-104)). |
| ADR-102: How the API reads it | (a) one more `--env-file-if-exists`, first in order; (b) a dotenv loader in `main.ts`; (c) the script appends to `apps/api/.env` | (a) | Node already does it and the precedence is documented. (b) breaks "the app never loads dotenv" (`.env.example`). (c) edits the owner's own file and could shadow or duplicate a value they set ([FR-103](requirements.md#fr-103)). |
| ADR-103: Writing the file | (a) `writeFileSync`; (b) write `…/.env.dev-secrets.<pid>.tmp` with mode `0600`, then `linkSync(tmp, target)`, then unlink tmp | (b) | `link` fails with `EEXIST` when the target exists, so two starts at once can never replace each other's secret ([FR-102](requirements.md#fr-102)). A crash mid-write leaves only a temp file, never a half-written target ([NFR-101](requirements.md#nfr-101)). On `EEXIST` the script re-reads and keeps the winner's file. The `mode` is ignored on Windows, which is accepted. |
| ADR-104: Secret validity rule kept twice | (a) import `loadConfig` into the script; (b) a small `isValidSecret` in `scripts/lib` plus a test that feeds the same fixtures to both | (b) | `loadConfig` validates every variable and needs a full env. A shared fixture table (valid, padded, unpadded, 31/33 bytes, URL-safe alphabet, spaces) keeps the two rules from drifting. |
| ADR-105: Where the warning lives | (a) inline in `main.ts`; (b) `startupWarnings(config)` | (b) | `main.ts` has no test. A pure function can be tested for "no secret value in the fields" ([NFR-101](requirements.md#nfr-101)). |

## Capacity

| Screen / endpoint | Pattern (performance-baseline) | Max size in this feature | Measured at | Headroom | Action |
|---|---|---|---|---|---|
| `pnpm dev:api` start | none (dev tooling, not in the baseline) | 3 small file reads, 32 random bytes, at most one write | n/a | budget 100 ms ([NFR-102](requirements.md#nfr-102)), expected under 10 ms | reuse; measured once in the T-001 report |
| AI routes, Settings › AI | v1.0 rows unchanged | unchanged | v1.0 | unchanged | none |

No baseline pattern is touched, so `docs/overview/performance-baseline.md` gets only a one-line
note at the feature gate.

## Security notes

- **Values stay out of output:** the script prints file names and outcomes, never values.
  `planDevSecret` messages are built only from file names, and a test checks every outcome's
  message against a sentinel secret.
- **Dev only, enforced twice:** the production `start` command reads no env file, and `env.ts`
  still refuses to start in production without `AI_KEY_SECRET`.
- **Git-ignore checked by a test:** `git check-ignore -q apps/api/.env.dev-secrets` must succeed,
  run in the e2e-lib suite ([NFR-101](requirements.md#nfr-101)).
- **Who can read the dev secret:** anyone who can read the owner's home folder. This is the same
  trust boundary as `supabase/signing_keys.json` and accepted for development only.

## Dependencies

- **Node 24+ `--env-file-if-exists` and `node:util` `parseEnv`**: both are already used or
  available (`.nvmrc` pins 26.14.0). No new package.
