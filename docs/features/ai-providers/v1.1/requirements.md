---
version: 1.1
status: approved
date: 2026-12-14
requires: ../v1.0/requirements.md
source: owner request 2026-12-14 ("user can set up the key on Settings › AI; today the web seems to need the AI key in the env file")
---

# Requirements: AI Providers v1.1 (zero-setup dev secret)

## Background

v1.0 already lets the investor paste their own Claude, OpenAI or Gemini key on **Settings › AI**
(`/settings/ai`). The only thing in an env file is `AI_KEY_SECRET`. That is the server secret that
seals every saved key ([v1.0 NFR-001](../v1.0/requirements.md#nfr-001)), not a provider key.
When it is unset, the AI routes answer 503 `ai_unavailable` and the page says "AI setup is not
available on this server". On a fresh checkout `apps/api/.env.example` leaves it commented out, so
the page does not work until the owner finds the variable, runs `openssl rand -base64 32` and
pastes the result. That made it look as if the AI key itself had to go in `.env`.

## Decisions taken for this slice

- **Zero-setup dev secret** (owner, 2026-12-14). In development the secret is made automatically
  and kept in a git-ignored file, the way `pnpm db:keys` makes `supabase/signing_keys.json`. In
  production the secret still comes only from the environment and is still required
  ([v1.0 NFR-001](../v1.0/requirements.md#nfr-001)). The investor's provider keys are still
  entered only on Settings › AI.

## Actors

- **Owner (developer)** — runs the app locally with `pnpm dev` / `pnpm dev:api`.
- **Investor** — uses Settings › AI as in v1.0; nothing changes for them on screen.

## Use Cases

### UC-101

**Run the app with AI setup working** — The owner clones the repo, copies `.env.example`, runs
`pnpm dev`, opens Settings › AI and connects a provider. No step mentions `AI_KEY_SECRET`.

### UC-102

**Keep saved keys across restarts** — The owner stops and starts the dev API many times; keys
saved earlier still decrypt and Test connection still works.

### UC-103

**Use an own secret** — The owner sets `AI_KEY_SECRET` (in `apps/api/.env` or the shell) and that
value is used, not the generated one.

## Functional Requirements

### FR-101

The system SHALL, when the API's dev command starts (`pnpm dev`, `pnpm dev:api`), make a
development AI secret if none exists. The secret is 32 random bytes from a CSPRNG, written as
`AI_KEY_SECRET=<base64>` to the git-ignored file `apps/api/.env.dev-secrets`, with file mode
`0600`. The file is read by the dev command like `.env`.

### FR-102

The system SHALL never overwrite or rotate an existing `apps/api/.env.dev-secrets`, since a new
secret makes every saved key unreadable. A file that exists but holds no valid secret (empty,
not base64, not 32 bytes) is left alone and reported with one clear line naming the file and how
to fix it (delete it to make a new one, which loses saved keys). The dev command still starts.

### FR-103

The system SHALL let an explicitly set `AI_KEY_SECRET` win, in this order: the shell's environment,
then `apps/api/.env`, then `apps/api/.env.dev-secrets`. When `AI_KEY_SECRET` is already set in the
shell or in `apps/api/.env`, no file is made.

### FR-104

The system SHALL keep production unchanged: the generator never runs outside the dev command,
`NODE_ENV=production` still requires `AI_KEY_SECRET` from the environment and refuses to start
without it ([v1.0 NFR-001](../v1.0/requirements.md#nfr-001)), and the production start command
does not read `.env.dev-secrets`.

### FR-105

The system SHALL log one warning when the API starts without a secret outside production (for
example `node src/main.ts` run directly): `AI_KEY_SECRET is not set: the AI routes answer 503`,
with how to set it. The log line never holds a secret value.

### FR-106

The system SHALL document the change: `apps/api/.env.example` says the dev secret is made
automatically and when to set one by hand (production, or sharing a database between machines),
and `CLAUDE.md` names the file and the command that makes it.

## Non-Functional Requirements

### NFR-101

**Secret handling** — The secret value never appears in a log line, console output, error
message, test snapshot or committed file. `apps/api/.env.dev-secrets` is git-ignored (already
covered by `.env.*` in `.gitignore`; a test proves it) and written with mode `0600` on POSIX.
A write fails safe: a partial file is never left behind (write a temp file, then rename).

### NFR-102

**Start-up cost** — Making or finding the secret adds under 100 ms to the dev command's start
(one file check and at most one 32-byte random read). No pattern in
`docs/overview/performance-baseline.md` is touched: no screen, route or query changes.

### NFR-103

**Tests unchanged** — Vitest (`test/env.ts` `baseEnv`) and the E2E servers
(`scripts/e2e-servers.mjs`, `AI_TEST_SECRET`) keep passing their own secret and never read or
write `.env.dev-secrets`. A run of the gate leaves no such file behind.

### NFR-104

**Cross-platform** — The generator is a plain Node script (no `openssl`, no nested `pnpm`), like
`scripts/db-start.mjs`, so it works on macOS, Linux and Windows.

## Constraints

- Stack and conventions as in `CLAUDE.md`. `process.env` is still read only in
  `apps/api/src/config/env.ts`; the generator runs before the API process, as part of the dev
  command, not inside the app.
- No change to the database, the API routes, the web or the `ai` catalogues.
- No secrets manager in v1.1 (same as v1.0).

## Out of Scope

- Removing the server secret altogether (for example Supabase Vault or pgsodium). It would break
  v1.0's rule that a database dump alone reveals no key.
- Rotation of the secret or re-sealing saved keys under a new one.
- A UI that shows or edits the server secret.
- Making the secret for hosted environments (CI, staging, production): they set
  `AI_KEY_SECRET` themselves.

## Open Questions

### OQ-101

Resolved (owner, 2026-12-14): `apps/api/.env.dev-secrets`, read by the API's dev command next to
`.env`.

### OQ-102

Resolved (owner, 2026-12-14): no. `pnpm db:reset` leaves the dev secret alone; the file is made
once and never touched again.
