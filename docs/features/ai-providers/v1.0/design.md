---
version: 1.0
status: approved
date: 2026-12-12
requires: requirements.md
---

# System Design: AI Providers (bring your own key)

One table, one API module, the app's first outbound integration (`integrations/ai/`, port and
adapters), a small encryption helper, and one settings page. No prompt is sent to a model in this
slice, so there is no mechanism, token budget or eval to choose (the `ai-engineer` concerns start
with the first AI feature); the port below is shaped so that slice can add a completion call
without changing what this one stores ([ADR-006](#key-decisions)).

## Architecture Overview

```mermaid
flowchart LR
  Web["apps/web<br/>/settings/ai<br/>features/ai-providers"] -->|"GET /ai/connections<br/>PUT /ai/connections/:provider<br/>POST .../check, PUT /ai/active<br/>DELETE /ai/connections/:provider"| API["apps/api<br/>modules/ai-connections"]
  API --> Box["lib/secret-box.ts<br/>AES-256-GCM"]
  API --> DB[("app.ai_connections")]
  API --> Port["integrations/ai<br/>AiProviderPort"]
  Port --> A["anthropic adapter"] -->|"GET /v1/models/:model"| AN["api.anthropic.com"]
  Port --> O["openai adapter"] -->|"GET /v1/models/:model"| OA["api.openai.com"]
  Port --> G["gemini adapter"] -->|"GET /v1beta/models/:model"| GG["generativelanguage.googleapis.com"]
  Later["later AI slices"] -.->|"getActiveConnection(userId)"| API
  Dom["packages/domain<br/>ai-providers.ts"] --- Web
  Dom --- API
```

The browser sends a key once (on save) and never receives it back. Only the API decrypts, and only
to call the provider.

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/ai-providers.ts` | `AI_PROVIDERS` (`anthropic`, `openai`, `gemini`, in card order) with display names; `AI_MODELS` (curated list per provider: `{ id, name, default? }`; Claude per [OQ-2](requirements.md#oq-2), OpenAI and Gemini filled at T-001 from current docs); `MODEL_ID_PATTERN` (`^[A-Za-z0-9._:/-]{1,100}$`); `AI_CHECK_STATUSES` (`connected`, `model_not_found`, `key_refused`, `rate_limited`, `unavailable`); strict `AiConnectionPut` (`{ apiKey?, model }`: key trimmed, 20-300, no white space) and `AiActivePut` (`{ provider }`); `keyHint(key)` (last four characters); the `AiConnection` type |
| Migration `*_ai_connections.sql` | `app.ai_connections` (below), RLS on, no policy |
| `apps/api/src/db/schema/ai-connections.ts` | Drizzle typing (covered by the drift test) |
| `apps/api/src/config/env.ts` | `AI_KEY_SECRET` (base64 of exactly 32 bytes): required when `NODE_ENV=production`, optional otherwise; `Config.aiKeySecret: Buffer \| undefined`. `AI_PROVIDERS` (`real` default, `fake` for E2E; `fake` refused in production) |
| `apps/api/src/lib/secret-box.ts` | `seal(secret, plaintext, aad)` -> `{ ciphertext, nonce, version: 1 }` and `open(...)` with Node `crypto` AES-256-GCM, 12-byte random nonce, 16-byte tag appended to the ciphertext, AAD = `ai-key:v1:<userId>:<provider>` ([NFR-001](requirements.md#nfr-001)); `open` throws a plain `SecretBoxError` with no detail |
| `apps/api/src/integrations/ai/` | `ai-provider.port.ts` (`AiProviderPort.checkKey({ apiKey, model, signal }) -> AiCheckStatus`), `anthropic.adapter.ts`, `openai.adapter.ts`, `gemini.adapter.ts` (plain `fetch`, fixed base URL constants, `redirect: 'error'`, `AbortSignal.timeout(10_000)`), `fake.adapter.ts` (scripted statuses), `contract.ts` (the shared suite each adapter runs against a stubbed `fetch`), `index.ts` (`aiProvidersFor(fetchImpl)`). The only place that talks to an AI host |
| `apps/api/src/modules/ai-connections/` | `ai-connections.routes.ts` -> `ai-connections.service.ts` -> `ai-connections.repository.ts`; `check-limiter.ts` (10 checks per user per rolling minute, in memory); the exported `getActiveConnection(deps, userId)` for later slices ([FR-009](requirements.md#fr-009)) |
| `AppDeps` | `aiProviders: Record<AiProvider, AiProviderPort>` (tests pass fakes) and `now` (already there) |
| `lib/logger.ts` | Adds `apiKey`, `ciphertext` and `nonce` to `SECRET_KEYS`; outbound adapters log only provider, status class and duration |
| `apps/web/src/features/ai-providers/` | `ai-routes.tsx` (`aiSettingsRoute(api)`), `ProviderCard`, `ConnectDialog` (key + model), `ModelPicker`, `CheckStatus`, `RemoveConnectionDialog`, `ai-data.ts` (loader and action), `ai-model.ts`; catalogue `ai` (en, th) |
| Web wiring | `/settings` (redirects to `/settings/ai`) and `/settings/ai` inside the `app` route, crumb "Settings › AI"; `nav-user.tsx` gains a **Settings** item (`SettingsIcon`) linking to `/settings/ai` |

## Data Model

```
app.ai_connections
  id              uuid pk default gen_random_uuid()
  user_id         uuid not null
  provider        text not null check (provider in ('anthropic','openai','gemini'))
  model           text not null check (model ~ '^[A-Za-z0-9._:/-]{1,100}$')
  key_ciphertext  bytea not null               -- AES-256-GCM output with the 16-byte tag
  key_nonce       bytea not null check (octet_length(key_nonce) = 12)
  key_version     smallint not null default 1  -- which server secret sealed it (rotation later)
  key_hint        text not null check (char_length(key_hint) = 4)
  is_active       boolean not null default false
  check_status    text check (check_status in
                    ('connected','model_not_found','key_refused','rate_limited','unavailable'))
  checked_at      timestamptz
  created_at      timestamptz not null default now()
  updated_at      timestamptz not null default now()
  unique (user_id, provider)
  check ((check_status is null) = (checked_at is null))

unique index ai_connections_one_active on app.ai_connections (user_id) where is_active

alter table app.ai_connections enable row level security;   -- no policy
```

- There is no foreign key to `auth.users`, as with the app's other tables; rows are scoped by
  `user_id` in every query.
- "Active" is a flag with a partial unique index, so removing the active row leaves none active
  ([FR-007](requirements.md#fr-007)) with no second write.
- The key hint is stored in clear: four characters cannot rebuild a key and the card must show it
  without decrypting.

## Check flow

```mermaid
sequenceDiagram
  participant W as Web
  participant S as API service
  participant D as app.ai_connections
  participant P as Provider adapter
  W->>S: PUT /ai/connections/openai { apiKey, model }
  S->>S: validate (AiConnectionPut), limiter.take(userId)
  S->>S: seal(apiKey, aad)
  S->>D: upsert row (check_status null), first row -> is_active
  S->>P: checkKey({ apiKey, model }) (10 s)
  P-->>S: connected | model_not_found | key_refused | rate_limited | unavailable
  S->>D: update check_status, checked_at
  S-->>W: 200 AiConnection (no key)
```

Adapter mapping (all three alike): `GET <base>/models/<model>` with the key in a header
(`x-api-key` plus the pinned `anthropic-version` for Anthropic, `Authorization: Bearer` for OpenAI,
`x-goog-api-key` for Gemini, never a query parameter). 200 -> `connected`; 404 -> `model_not_found`;
401 or 403 -> `key_refused`; 429 -> `rate_limited`; 5xx, time-out, network or redirect ->
`unavailable`; any other status -> `unavailable` with the status class logged. The model id is
URL-encoded; Gemini ids are sent as `models/<id>` (a leading `models/` typed by the investor is
accepted and stored without it). The response body is read only for its status and dropped.

## API Contracts

All routes need a bearer token, act only on the caller's rows, return RFC 7807 problems with
`requestId`, and never return or log a key. When `AI_KEY_SECRET` is not set, every write answers
`503 ai_unavailable` and `GET /ai/connections` answers `{ available: false, connections: [] }`.

```ts
type AiConnection = {
  provider: 'anthropic' | 'openai' | 'gemini'
  model: string
  keyHint: string                    // last four characters
  active: boolean
  check: { status: AiCheckStatus; checkedAt: string } | null
  createdAt: string
  updatedAt: string
}
```

### List connections

- **Method / Path** — `GET /ai/connections`
- **Response 200** — `{ available: boolean, connections: AiConnection[] }` in `AI_PROVIDERS` order
  (only saved ones).

### Save a connection

- **Method / Path** — `PUT /ai/connections/{provider}`
- **Request** — `{ apiKey?: string, model: string }`. `apiKey` is required when the provider has
  no saved connection; absent = keep the saved key and change the model.
- **Response 200** — `AiConnection` after the check ([FR-004](requirements.md#fr-004),
  [FR-005](requirements.md#fr-005)); the first saved connection is active.
- **Errors** — 400 `validation_failed` (paths `apiKey`, `model`, unknown keys; `provider` in the
  path), 400 `api_key_required`, 429 `too_many_checks` with `Retry-After`, 503 `ai_unavailable`.
  A provider failure is never an error status here: it is the saved `check.status`.

### Check again

- **Method / Path** — `POST /ai/connections/{provider}/check`
- **Response 200** — `AiConnection` with the new check.
- **Errors** — 404 `not_found` (not saved), 429 `too_many_checks`, 503 `ai_unavailable`, and
  500 `ai_key_unreadable` if the stored key cannot be decrypted (wrong secret): the card asks the
  investor to enter the key again.

### Choose the active provider

- **Method / Path** — `PUT /ai/active` with `{ provider }`
- **Response 200** — `{ connections: AiConnection[] }` (one transaction: clear, then set).
- **Errors** — 400, 404 `not_found` (not saved).

### Remove

- **Method / Path** — `DELETE /ai/connections/{provider}`
- **Response 204** (idempotent: 204 also when not saved).

### For later slices (no route)

`getActiveConnection(deps, userId): Promise<{ provider, model, apiKey } | null>` decrypts the active
row in memory for one request. Later slices call it from their own service; it is exported from the
module's `index.ts` and covered by a test here.

## Web

- **Route** — `/settings/ai` (`aiSettingsRoute(api)`, lazy): loader `GET /ai/connections`; action
  intents `save | check | activate | remove` (JSON bodies through `useFetcher`), returning
  `AiActionResult` by intent. `/settings` redirects to `/settings/ai`.
- **Page** — `PageHeader` "AI providers", the notice of [FR-010](requirements.md#fr-010), then three
  `ProviderCard`s. A card shows Not connected (Connect) or the connection: model name (or the
  custom id), `••••` + hint, `CheckStatus` badge with the time, Active badge or "Use this provider",
  and actions Test connection, Change, Remove. With `available: false` the cards are replaced by an
  alert ("AI setup is not available on this server").
- **ConnectDialog** — provider name in the title; API key (`type="password"`, show/hide toggle,
  `autocomplete="off"`, `spellcheck=false`; on Change it is empty and optional with the hint "Leave
  empty to keep the saved key ••••1a2b"), `ModelPicker` (`Select` of `AI_MODELS[provider]` plus
  "Other model id…" that reveals an input checked by `MODEL_ID_PATTERN`), Save. While saving the
  button says "Checking…" (up to 10 s). The key field is cleared from state as soon as the request
  is sent and when the dialog closes; it is never placed in the router's form data history
  (JSON body through the fetcher, not a URL).
- **Check result** — after save or Test connection, the card's badge updates and a toast says the
  result; `key_refused` adds a "Needs attention" line with Change.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: How a key is checked | A one-token completion; list all models; fetch the chosen model | `GET /models/{model}` on each provider | No prompt and no tokens ([FR-004](requirements.md#fr-004)); one small request answers both "is the key good" and "does the model exist" |
| ADR-002: Encryption | Postgres `pgcrypto`; Supabase Vault; app-level AES-256-GCM | App-level AES-256-GCM in `lib/secret-box.ts`, secret in `AI_KEY_SECRET` | The database never sees plaintext or the secret (a dump reveals nothing, [NFR-001](requirements.md#nfr-001)); no host-specific feature, so Postgres stays swappable; AAD binds a ciphertext to its user and provider; `key_version` leaves room for rotation |
| ADR-003: HTTP client | The three vendor SDKs; plain `fetch` | Plain `fetch` in adapters | One GET per provider needs no SDK; no new dependency; uniform time-out, redirect refusal and status mapping. A later slice that sends prompts may move an adapter to its SDK behind the same port |
| ADR-004: Active provider | A column in `user_settings`; a flag with a partial unique index | Flag + partial unique index | Deleting the active row leaves none active by itself; one table to read in `getActiveConnection` |
| ADR-005: Check rate limit | `@fastify/rate-limit`; in-memory window per user | In-memory rolling window in the module | The API runs as one process in v1; a plugin is heavier than one route group needs. Moves to a shared store if the API is scaled out |
| ADR-006: Port shape for later slices | Generic "LLM client" now; only `checkKey` now | `AiProviderPort` with `checkKey` only; later slices add methods (and the `ai-engineer` decisions: mechanism, budget, eval) | Nothing here sends a prompt; designing a completion API without a use and an eval would be guessing. The stored connection (provider, model, key) is what later slices need, and it does not change |
| ADR-007: Missing secret | Refuse to start everywhere; refuse in production, degrade elsewhere | Production: config error at start. Development and test: AI routes 503, the page says setup is unavailable | Production must not silently lose the feature; developers and the existing test suites do not need a secret |

## Dependencies

- **Anthropic, OpenAI, Google Gemini APIs** — the investor's own accounts; only the models
  endpoints are called in this slice.
- **Node `crypto`** (built in) — AES-256-GCM.
- No new package.

## Risks and notes for the plan

- **Provider quirks.** A provider may answer 400 for a malformed model id or 404 for a key without
  access to that model. The adapters map statuses as above and the contract suite pins each
  provider's recorded answers; a live smoke check (`pnpm test:ai-live`, reading keys from the
  developer's environment, not in the gate) confirms them once per release.
- **Anthropic version header.** The adapter pins one `anthropic-version` value, checked against the
  current docs at T-002.
- **Secret handling in development.** `apps/api/.env.example` documents generating
  `AI_KEY_SECRET` (`openssl rand -base64 32`); `scripts/e2e-servers.mjs` sets a fixed test secret
  for the E2E servers. E2E never calls a real provider: the E2E API runs with
  `AI_PROVIDERS=fake` (test-only, refused in production by config) so checks return scripted
  statuses chosen by the key text (for example a key ending `fail` is refused).
- **Losing the secret** makes every stored key unreadable (`ai_key_unreadable`); the investor
  re-enters keys. Documented in `supabase/README.md`'s hosted checklist next to the auth settings.
