---
version: 1.0
status: active
date: 2026-12-13
requires: dev-plan.md
---

# Test Cases: AI Providers (bring your own key)

Designed for T-006 and automated in T-007. Sources: [requirements.md](requirements.md) (FR-001..FR-011, NFR-001..NFR-005),
[design.md](design.md), [ux-design.md](ux-design.md) and [dev-plan.md](dev-plan.md). The cases `TC-U-2900..2912`
(domain, config, secret box, adapters), `TC-A-2900..2911` (API and database) and `TC-U-2913..2919` (web) are the TDD
contracts inside the dev plan (T-001..T-005). They are **not repeated here**; the first table of "Traceability" maps them.
This file adds `TC-U-2920..2942` (23), `TC-A-2920..2951` (32), `TC-C-2920..2950` (31) and `TC-E-2920..2946` (27), 113 cases.
Every test title starts with its id; the same number with another letter is another case. Priority: P1 smoke or a stated
requirement, P2 regression, P3 edge.

Note on ids: the plan numbers its web cases `TC-U-2913..2919`. This file keeps `TC-U` for pure functions, domain rules, the
secret box, config and the adapters on a stubbed `fetch`, and `TC-C` for anything rendered in jsdom with `StubApi`, as the
sibling slices do. The adapter contract suite (`contract.ts`) is `TC-U`.

## Step 0: System under test

| Part | What it is | Boundary and oracle |
|---|---|---|
| Domain | `packages/domain/src/ai-providers.ts` (`AI_PROVIDERS`, `AI_MODELS`, `MODEL_ID_PATTERN`, `AI_CHECK_STATUSES`, `AiConnectionPut`, `AiActivePut`, `keyHint`), messages | pure; Vitest; no I/O |
| Config and secret box | `config/env.ts` (`AI_KEY_SECRET`, `AI_PROVIDERS`), `lib/secret-box.ts` (`seal`, `open`, `SecretBoxError`) | pure with Node `crypto`; `loadConfig(baseEnv + overrides)` |
| Integration | `integrations/ai/` (port, three adapters, fake, `contract.ts`, `aiProvidersFor`) | stubbed `fetch` recording requests; fake timers; no real provider in the gate |
| Database | `app.ai_connections`, CHECKs, partial unique index, RLS on and no policy, migration `*_ai_connections.sql` | SQL as the owner role; `scripts/ai-connections-integration.test.ts`; drift test |
| API | `modules/ai-connections` (5 routes, `check-limiter.ts`, `getActiveConnection`), `lib/logger.ts` redaction, OpenAPI | `buildTestApp` on the real database with `deps.aiProviders` stubs, `appFor(other)`; supabase-mode tokens for auth cases; injected `now` |
| Web | `features/ai-providers/` (page, `ProviderCard`, `ConnectDialog`, `ModelPicker`, `CheckStatus`, `RemoveConnectionDialog`, `ai-data.ts`, `ai-model.ts`), `nav-user.tsx` Settings item, catalogue `ai` | `renderApp(path, StubApi)`; `mediaAt(width)` |
| Whole app | the same through a browser, the API with `AI_PROVIDERS=fake`, and the database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back; the fake reads the key's last word |

Out of the SUT: the provider services themselves (only the manual `pnpm test:ai-live` touches them, not in the gate), Radix
Dialog, Select and Alert internals, the account and theme menu rows other than Settings, any AI feature (none exists in v1.0).

**Inputs:** an API key, a model id, a provider path segment, a bearer token, the injected clock, provider answers (status,
body, delay, redirect, network failure), `AI_KEY_SECRET`, `AI_PROVIDERS`. **Outputs:** the saved row, the `AiConnection`
responses, requests sent to a provider host (method, URL, headers), log lines, the page, focus, announcements, toasts.
**Invariants:** the stored key is ciphertext only; a response, log line, problem body, backup or address never holds a key or
more than its last four characters; the only outbound hosts are the three fixed ones, reached only by the API; at most one
active row per investor; a provider failure is saved, never an error status; an investor reads only their own rows.

## Step 1: Business flow

1. **Connect** (UC-001): Account menu, Settings, Connect, key and model, Save and check, card shows the result.
2. **Choose active** (UC-002): Use this provider moves the Active badge; the first saved connection is active.
3. **Check again** (UC-003): Test connection updates the status and time.
4. **Change or remove** (UC-004): replace the key, change only the model, remove after confirmation (no Undo).
5. **Later slices** (FR-009): `getActiveConnection` returns the decrypted key in memory or `null`.
6. Exceptions: key refused, model not found, rate limited, provider down or slow (10 s), redirect from a provider, 429 from our
   limiter, no server secret, wrong server secret, another investor's id, session ended, load failure, save closed mid-check.

### Decision table: provider answer to saved status (oracle for `TC-U-2909`, `TC-U-2936`, `TC-A-2923`)

| Provider answer | Saved `check.status` | Card text and icon | Extra line |
|---|---|---|---|
| 200 | `connected` | Connected, `text-primary` icon | none |
| 404 | `model_not_found` | Model not found, muted icon | "The key works, but this model was not found. A custom id may still work." |
| 401, 403 | `key_refused` | Key refused, `text-destructive` icon | "Needs attention" with Change |
| 429 | `rate_limited` | Rate limited, muted icon | "The provider is limiting requests. Try again later." |
| 5xx, time-out, network, redirect, any other status | `unavailable` | Provider unavailable, muted icon | "Could not reach the provider. Try again later." |
| (row saved, check not finished) | `null` with `checkedAt` `null` | Not checked yet | none |

### Decision table: who is active (oracle for `TC-A-2927`, `TC-A-2928`, `TC-A-2930`)

| Event | Saved before | Active after |
|---|---|---|
| first save of an investor | none | that provider |
| save of a second or third provider | one active | unchanged |
| save to an existing row (key or model change) | any | unchanged |
| `PUT /ai/active` of a saved provider | any | exactly that one |
| delete of the active row | active + others | none (the app does not pick) |
| delete of an inactive row | active + others | unchanged |
| save of a new provider while rows exist but none is active | others, none active | none (the rule is "no other saved connection"; pin the built result) |

### State transition of the Connect / Change dialog (oracle for `TC-C-2928`, `TC-C-2929`, `TC-C-2931`)

| From | Event | To | Effect |
|---|---|---|---|
| closed | Connect or Change | open | focus on the key field; key state empty |
| open | Save, invalid | open | field problem, focus on the first invalid field, no request |
| open | Save, valid | saving | one request; key state cleared at once; "Checking…" `aria-disabled`; fields read-only |
| saving | Cancel, Esc or X | closed | request continues; card updates when it answers |
| saving | answer 200 | closed | card shows the result; toast; focus to the opener or Test connection |
| saving | answer 400, 429, 503, 500, network | open | problem alert or field problem; model kept; key empty |
| open | Cancel, Esc, X | closed | key state cleared; focus returns to the opener |

## Step 2: Field specification (boundaries)

| Field | Rule | Boundary values used |
|---|---|---|
| apiKey | trimmed; 20-300 characters; no inner white space | 19, 20, 299, 300, 301 characters; `"  k  "` padded; NBSP ` `, em space ` `, tab, LF inside; whitespace only; `null`; number; absent |
| model | `^[A-Za-z0-9._:/-]{1,100}$`, a leading `models/` removed | `""`, 1, 100, 101 characters; `"models/x"`, `"models/"`, `"models/models/x"`, `"MODELS/x"`; `.`, `..`, `../../x`, `a b`, `<script>`, `модель`, `x\n` |
| provider (path and body) | `anthropic`, `openai`, `gemini` | `azure`, `ANTHROPIC`, `""`, `anthropic%2F..`, `null`, `1` |
| keyHint | last four characters of the trimmed key | 20 characters, keys ending `0-ok`, `-ok`, a key ending in an astral character |
| check time-out | 10,000 ms | 9,999 and 10,000 ms; caller abort |
| checks per user | 10 per rolling 60 s | 9th, 10th, 11th; 59,999 and 60,000 ms after the first |
| `Retry-After` | whole seconds, 1..60 | 1, 20, 60; absent; `abc` |
| `AI_KEY_SECRET` | base64 of exactly 32 bytes | 0, 16, 31, 32, 33 bytes; base64url; padded and unpadded; not base64 |
| `key_nonce` / `key_hint` | 12 bytes / 4 characters | 11, 12, 13 bytes; 3, 4, 5 characters |
| page budget | 1 s p95 | measured in jsdom (500 ms) and the browser (1,000 ms) |

## Step 3: Scenarios and test cases

Mocks: `TC-U` a stub `fetch` recording requests, fake timers, no network; `TC-A` the real database through `buildTestApp`
with `deps.aiProviders` set to a scripted port (statuses, delays, throws) and an injected `now`; `TC-C` `StubApi` scripted per
route (`"GET /ai/connections"`, `"PUT /ai/connections/:provider"`, `"POST /ai/connections/:provider/check"`,
`"PUT /ai/active"`, `"DELETE /ai/connections/:provider"`) and `aiServer`, a stub that answers the routes like the API;
`TC-E` the real stack with `AI_PROVIDERS=fake`, `route.fulfill` or `route.abort` or a `route` delay only where a row says so.
Fake keys end with a word that picks the status: `-ok`, `-nomodel`, `-fail`, `-limit`, `-down`. Level column: Unit, Contract
(the adapter suite), API, DB, Component, E2E.

### Domain, config, secret box and adapters (`TC-U-2920..2942`)

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|
| TC-U-2920 | Unit | key boundaries and white space | `AiConnectionPut` with model `m`; keys of 19, 20, 300 and 301 characters; `" KEY "` padded to 20; a key with inner NBSP, inner ` `, inner LF; `"    "`; `""`; `null`; `12345678901234567890` (number) | 20 and 300 pass; 19 and 301 fail at `apiKey`; NBSP and other Unicode white space at the ends are trimmed (pinned: `trim()` rule); inner white space of any kind fails with the "no spaces" message; blank, empty, `null` and number fail at `apiKey`; no failure message contains the key text | none | FR-002, NFR-002 | P1 |
| TC-U-2921 | Unit | model edge cases | `AiConnectionPut` with no key; models of 1 and 100 characters, 101; `"models/"`, `"models/models/x"`, `"MODELS/x"`, `"."`, `".."`, `"../../x"`, `"a b"`, `"x\n"`, `"модель"`, `"org/model:v2"` | 1 and 100 pass; 101 fails; `"models/"` alone fails (empty after the strip); only one leading `models/` removed (the second stays and passes); upper-case `MODELS/` is not removed; ids made only of dots (`"."`, `".."`, `"..."`, `"models/.."`) fail at `model` (R-1 fixed in T-001); `a.`, `.a`, `a..b` pass; the rest fail at `model` | none | FR-002 | P1 |
| TC-U-2922 | Unit | `keyHint` and what it leaks | `keyHint` of `"sk-ant-api03-xyz1a2b"`, a 20-character key, a key ending `"0-ok"`, a key ending in an astral character, a 4-character string, `""` | last four code points (or "characters" as built, pinned for the astral case); always 4 characters for a valid key; never contains any earlier character; the 4-character string returns itself; `""` does not throw | none | FR-002, NFR-002 | P2 |
| TC-U-2923 | Unit | `AiActivePut` matrix | `{provider:'openai'}`, `{}`, `{provider:null}`, `{provider:'ANTHROPIC'}`, `{provider:'azure'}`, `{provider:'openai', extra:1}`, `"openai"` | only the first passes; the rest fail at `provider` or the extra key (unknown key refused) | none | FR-007 | P2 |
| TC-U-2924 | Unit | messages and wording | every AI issue message in `messages.ts` (key required, too short, too long, spaces, model pattern, provider) | each is in the one map; the web `ruleOf` inverts each to a rule and parameters; `validationText` words each in English and Thai with no English left in Thai | none | FR-002, FR-011 | P2 |
| TC-U-2925 | Unit | curated list quality and purity | `AI_PROVIDERS`, `AI_MODELS`, source of `ai-providers.ts` | model ids unique per provider; display names non-empty; each provider's key-page URL is `https` on a host of that provider; no `enum`, `namespace` or parameter properties; imports only Zod and sibling `.ts` files; `AI_CHECK_STATUSES` is exactly the five statuses in the decision table, in that order | none | FR-003, FR-004 | P2 |
| TC-U-2926 | Unit | seal and open edge payloads | 32-byte secret; plaintexts `""`, 1 character, 300 characters, Thai text, an astral character; 1,000 seals of one plaintext | each opens to its plaintext; ciphertext length is plaintext bytes + 16; all 1,000 nonces distinct; `version` is 1 | none | NFR-001 | P1 |
| TC-U-2927 | Unit | malformed boxes and secrets | `open` with a ciphertext of 0, 15 and 16 bytes; a 11-byte and a 13-byte nonce; last tag byte flipped; `seal` and `open` with a 31-byte and 33-byte secret | `SecretBoxError` each time, never a native `crypto` error or an empty string; the message is one constant text with no secret, key, AAD or plaintext; `error.cause` is not set | none | NFR-001 | P1 |
| TC-U-2928 | Unit | config variants of both variables | `loadConfig` with `AI_PROVIDERS` unset, `real`, `fake`, `FAKE`, `mock`, `""`; secret of 31, 32, 33 bytes, base64url form, with and without padding, with a trailing newline; in `development` and in `production` | unset gives `real`; `fake` is allowed outside production and refused in production; unknown values fail naming `AI_PROVIDERS`; exactly 32 decoded bytes pass (padded or not as built, pinned); other lengths fail naming `AI_KEY_SECRET`; no message or `Config` dump contains the secret text; `Config` stays frozen and `aiKeySecret` is a `Buffer` | none | NFR-001, NFR-003 | P1 |
| TC-U-2929 | Contract | headers and method (each adapter) | recording stub; `checkKey({ apiKey: 'KEY-SENTINEL-1234567890', model: 'm' })` | method `GET`; no body; the key appears in exactly one header with the documented name and format and nowhere else (not in the URL, not in another header, not in `cookie`); `anthropic-version` equals the pinned constant; `credentials` is not `include`; no `referer` or user data headers beyond a fixed `user-agent` | stub fetch | NFR-002, NFR-003 | P1 |
| TC-U-2930 | Contract | host is fixed whatever the model says | models `"evil.test/x"`, `"//evil.test"`, `"@evil.test"`, `"x?y=1#z"`, `"..%2F..%2Fx"`, `"a/../b"` on each adapter | the request origin is always the adapter's own constant; the model stays inside one encoded path segment (`encodeURIComponent`); no `?` or `#` from the model reaches the URL as syntax; exactly one request | stub fetch | NFR-003 | P1 |
| TC-U-2931 | Contract | dot-segment models | model `".."` handed straight to each adapter (the domain now refuses it, so this is defence in depth) | the built URL path starts with the adapter's `/models/` prefix and has no dot-segment after `new URL()` normalisation, **or** the adapter answers `model_not_found` without a request; if the built request normalises to `/v1/` or `/v1beta/` the case is pinned with `test.fail` and finding F-AI-1 | stub fetch | NFR-003 | P1 |
| TC-U-2932 | Contract | redirects are refused | stub answering 301, 302, 307 and 308 with a `Location` to `https://evil.test/`; stub that rejects with the redirect `TypeError` | `redirect` option is `'error'`; result `unavailable` for each; the stub saw one request, never a second to `evil.test`; the key is not in any log line | stub fetch, log stream | NFR-003, NFR-002 | P1 |
| TC-U-2933 | Contract | time-out boundary and abort | fake timers; stub answering after 9,999 ms and after 10,000 ms; a caller `signal` aborted at 2 s; a stub that rejects with `AbortError` | 9,999 ms gives `connected`; 10,000 ms gives `unavailable` with the stub signal aborted; a caller abort gives `unavailable` and clears the timer (no timer left pending); no unhandled rejection | stub fetch, fake timers | NFR-003 | P1 |
| TC-U-2934 | Contract | the body is read for nothing | stub answering 200 with a never-ending stream, 401 with an HTML page holding the key text, 200 with invalid JSON, 500 with 5 MB | status decides alone; the body is cancelled or dropped (the stream's `cancel` ran or the adapter did not read past the status); `connected` for the invalid JSON; no body text in the result or any log line | stub fetch, log stream | NFR-002, FR-004 | P1 |
| TC-U-2935 | Contract | statuses outside the table | stub answering 100-class not possible, 201, 202, 204, 400, 402, 408, 409, 418, 451, 599 on each adapter | 200 alone is `connected`; the others are `unavailable` (201, 202 and 204 pinned as built); the log line carries the status class only | stub fetch, log stream | FR-004 | P2 |
| TC-U-2936 | Contract | all three adapters give the same table | the contract suite run over `[anthropic, openai, gemini]` with the statuses of the decision table plus `fetch` rejecting with `TypeError('fetch failed')` and with a DNS error | the same mapped status for every adapter and input; a rejected `fetch` is `unavailable`; the suite is the single place that defines the table (each adapter file only calls it) | stub fetch | FR-004 | P1 |
| TC-U-2937 | Unit | limiter windows | `check-limiter.ts` with a steered clock: 10 `take` calls at 0 s; an 11th; one at 59,999 ms; one at 60,000 ms; other user; a call after 5 minutes idle | the first 10 pass; the 11th is refused with `retryAfter` = whole seconds until the oldest take leaves the window (1..60, rounded up); 59,999 ms is still refused; 60,000 ms passes; users are independent; an idle user's entry is dropped (the map does not grow with idle users) | steered clock | NFR-003 | P1 |
| TC-U-2938 | Unit | fake adapter extras | the fake with keys ending `-OK`, `-ok ` (no, trimmed upstream), `-nomodel`, a key with no known last word, a key of one word, any model | the matching status for the five words (case as built, pinned); an unknown last word gives `connected` or `unavailable` as built (pinned and written in the fake's header comment); never calls `fetch`; never logs the key; deterministic across calls | none | FR-004 | P3 |
| TC-U-2939 | Unit | static fence on hosts and `fetch` | sources of `apps/api/src`, `apps/web/src`, `packages/domain/src` | the strings `api.anthropic.com`, `api.openai.com`, `generativelanguage.googleapis.com` appear only under `integrations/ai/` (and in tests, docs and the oxlint config); `fetch(` and `http` clients are used in `integrations/ai/` only for AI; the oxlint rule exists in the config; the web has no provider host and no key-page URL outside `AI_PROVIDERS` | none | NFR-003 | P1 |
| TC-U-2940 | Unit | card model (`ai-model.ts`) | connections lists: none; one active; two saved, none active; refused; a custom model id; `available: false` | cards always in `AI_PROVIDERS` order; `noActive` true only when something is saved and nothing is active; `needsAttention` true only for `key_refused`; a custom id is flagged (`custom: true`) and a curated id gives its display name; unknown provider rows from the server are ignored, not rendered | none | FR-001, FR-005, FR-007 | P1 |
| TC-U-2941 | Unit | result wording and time | `describeCheck(status)` for the five statuses and `null`; `checkedAt` `2026-12-12T07:05:00Z` in `Asia/Bangkok` and `UTC`; Thai | each status maps to its catalogue keys, icon name and tone (the decision table); `null` is "Not checked yet"; the time is shown through `formatInstantDay` plus the time in the browser zone, with the CE year and Thai month in Thai; an invalid ISO string shows nothing and does not throw | none | FR-001, FR-004, FR-011 | P2 |
| TC-U-2942 | Unit | action result mapping (`changeAi`) | scripted client per intent `save, check, activate, remove`; answers 400 (path `apiKey`, path `model`), 404, 429 with `Retry-After` 20, with none, with `abc`, with 0 and 61, 500 `ai_key_unreadable`, 500 generic, 503 `ai_unavailable`, status 0 `network_error`, 401; an unknown intent | field problems keep their path; 404 is "no longer exists"; 429 gives `seconds` 20, and a generic wait text when the header is missing or not a whole number, and clamps to 1..60; `ai_key_unreadable` gets the "enter the key again" result; 503 gives the unavailable result; network and 5xx are generic; a 401 returns nothing (the client handles it); an unknown intent throws; the API `detail` is never in a result | scripted client | FR-004, FR-006, FR-008 | P1 |

### Database and API (`TC-A-2920..2951`)

`buildTestApp(userId)`, `appFor(otherId)`, `seedStock` not needed; a new helper `apps/api/test/ai.ts` (`scriptedProviders`,
`seedConnection`, `sealFor`, `SECRET_A`, `SECRET_B`). Each file uses its own random user ids. The app is built with a fixed
`aiKeySecret` unless a row says otherwise and `now` steered.

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|
| TC-A-2920 | API | list shape and order | investor with gemini saved first, then anthropic; GET | `{ available: true, connections }` in `AI_PROVIDERS` order (anthropic, gemini); each item has exactly `provider, model, keyHint, active, check, createdAt, updatedAt`; no `apiKey`, `key`, `ciphertext`, `nonce`, `version`, `userId`, `id`; ISO times; an investor with none gets `[]` | scripted providers | FR-001, NFR-002 | P1 |
| TC-A-2921 | API | PUT validation matrix | investor with no rows; keys of 19, 20, 300, 301 characters, `"a b…"`, `""`, `null`, number; models `""`, 101 characters, `"has space"`, `"<script>"`; extra key `baseUrl`; `provider` path `azure`, `ANTHROPIC`; empty body | 400 `validation_failed` with the path (`apiKey`, `model`, the extra key; `provider` for the path); 20 and 300 accepted; no row written, no adapter call and **no limiter token used** by a 400 (pinned: validation runs before `take`); the problem body never contains the submitted key | scripted providers | FR-002, NFR-002 | P1 |
| TC-A-2922 | API | what is checked and stored | PUT `{ apiKey: "  KEY-SENTINEL-abcdefghij-ok  ", model: "models/gemini-x" }` on gemini | the adapter receives the trimmed key and model `gemini-x`; the row stores model `gemini-x`, hint of the trimmed key; `key_version` 1; one adapter call | scripted providers | FR-002 | P1 |
| TC-A-2923 | API | each status is saved and shown | five PUTs (one per status) and five POST `.../check`, `now` steered per call | `check.status` equals the decision table and `check.checkedAt` equals `now()` for each; GET returns the same; `createdAt` unchanged by a check; `updatedAt` as built (pinned: moves on a key or model change, and whether a re-check moves it is written in the test) | scripted providers | FR-004, FR-005 | P1 |
| TC-A-2924 | API | key change and model-only change touch the right columns | connected anthropic; read `key_ciphertext`, `key_nonce`, `key_hint`; PUT `{model}` only; then PUT `{apiKey: new, model}` | model-only: ciphertext, nonce and hint bytes unchanged; the adapter was called once with the decrypted **old** key and the new model; key change: new nonce, new ciphertext, new hint, adapter called with the new key; each answers 200 with a fresh `check` | scripted providers | FR-006 | P1 |
| TC-A-2925 | API | replacing a key keeps position | anthropic active, openai saved; replace the anthropic key; change the openai model | anthropic stays active, openai stays inactive; `createdAt` unchanged, `updatedAt` moved; a replaced key that now answers `connected` clears the refused status | scripted providers | FR-006, FR-007 | P2 |
| TC-A-2926 | API | refused key is flagged then repaired | PUT with a key the stub refuses; GET; PUT a good key | `check.status` `key_refused` and the row exists after the first; `connected` after the second; the same row (one `id`, one pair user and provider) | scripted providers | FR-005 | P1 |
| TC-A-2927 | API | first saved connection is active, later ones are not | investor with none; PUT openai; PUT anthropic; DELETE both; PUT gemini; with openai saved and none active PUT anthropic | openai active, anthropic not; after deleting both, gemini is active; when rows exist and none is active a new save is not active (pinned; see decision table) | scripted providers | FR-007 | P1 |
| TC-A-2928 | API | `PUT /ai/active` matrix | rows anthropic (active) and openai; bodies `{provider:'openai'}`, the same again, `{}`, `{provider:'azure'}`, `{provider:'gemini'}` (not saved), another investor's saved provider, no token | 200 `{ connections }` with exactly one `active: true` (openai), idempotent on repeat; 400 for the bad bodies; 404 `not_found` for unsaved and for another investor's; 401 with no token; nothing changed by a failing call | scripted providers | FR-007 | P1 |
| TC-A-2929 | API | active switch is one transaction | injected repository fault between "clear" and "set"; 10 parallel `PUT /ai/active` alternating two providers | after the fault: 500 problem body, the previous provider is still active; after the race: exactly one active row, no unique-violation 500 | repository seam | FR-007 | P1 |
| TC-A-2930 | API | remove | rows anthropic (active), openai; DELETE openai; DELETE openai again; DELETE anthropic; GET; SQL | 204 each time (idempotent); after the active is removed none is active; SQL finds no row and the sentinel key bytes in no column of the investor's rows; other investors' rows untouched | scripted providers | FR-008, FR-007 | P1 |
| TC-A-2931 | API | check route | saved and not saved provider; steered statuses; `POST .../check` for `azure` | saved: 200 with the new status and `checkedAt`; not saved: 404 `not_found`; `azure`: 400; a refused key stays saved; the adapter receives the decrypted key and stored model | scripted providers | FR-004 | P1 |
| TC-A-2932 | API | a provider failure is data, not an error | adapters answering each status and one that **throws** an unexpected error; PUT and check | 200 with the status for the five; for the throwing adapter the answer is 200 `unavailable` or 500 `problem+json` with no detail (pinned as built) and the saved key is kept; never a 502 or a leaked message | scripted providers | FR-005, NFR-002 | P1 |
| TC-A-2933 | API | the row is saved before the check | adapter that hangs; adapter that throws after the row is written; injected fault in "update status" | the row exists with `check_status` and `checked_at` both `null` (allowed by the CHECK) and GET shows `check: null`; the next check fills it; no row with only one of the two set | scripted providers, repository seam | FR-005 | P2 |
| TC-A-2934 | API | limiter through the routes | one investor, `now` steered; 10 mixed PUT and POST check; an 11th; 400s, GETs, `PUT /ai/active` and DELETEs in between; 15 parallel checks; another investor; 61 s later | the 10 count, the 11th is 429 `too_many_checks` with `Retry-After` (integer 1..60) and `requestId` in the problem; 400s, GETs, active and delete calls use no token; exactly 10 of 15 parallel calls pass; another investor is unaffected; 200 again after the window | scripted providers, steered clock | NFR-003 | P1 |
| TC-A-2935 | API | authentication on every route | the 5 routes and `GET /exports/backup.json` with no token, a malformed token, an expired token, a wrong audience, an anonymous token | 401 `unauthenticated` with `WWW-Authenticate: Bearer` and `requestId`; no adapter call; a JWKS outage with no key is 503 `auth_unavailable`; OpenAPI declares `bearerAuth` on all 5 | supabase-mode tokens | NFR-002 | P1 |
| TC-A-2936 | API | privacy between investors | A has anthropic (active) and openai; B has none; B calls GET, POST check, PUT active, PUT `/ai/connections/anthropic` with B's own key, DELETE `/ai/connections/anthropic` | B sees `[]`; check 404; active 404; B's PUT creates **B's own** row and does not touch A's; B's DELETE removes only B's; A's rows, active flag, check and hint unchanged; both investors may be active on the same provider | scripted providers | NFR-002 | P1 |
| TC-A-2937 | API | ciphertext is bound to its owner | copy A's anthropic row (ciphertext, nonce) into B's anthropic row with SQL; copy A's anthropic ciphertext into A's openai row | POST check as B and as A on openai: 500 `ai_key_unreadable`; no adapter call; no plaintext in the answer | scripted providers | NFR-001 | P1 |
| TC-A-2938 | API | nothing readable in the database | sentinel key `KEY-SENTINEL-abcdefghij-ok` saved by two investors on two providers; read every column of `app.ai_connections` as text, and a `pg_dump --data-only` of the schema if available | the sentinel and any 8-character slice of it are in no column and not in the dump; `key_ciphertext` length is key bytes + 16; every `key_nonce` is distinct and 12 bytes; `key_hint` equals the last four characters | scripted providers | NFR-001 | P1 |
| TC-A-2939 | API | no server secret | app built with `aiKeySecret` undefined; GET, PUT, POST check, PUT active, DELETE; then `GET /health`, `GET /ready`, `GET /stocks` | GET 200 `{ available: false, connections: [] }` (even when rows exist from another run: still empty, no decryption); PUT, POST check and PUT active answer 503 `ai_unavailable`; DELETE answers 204 (it decrypts nothing; R-3 decided in T-004); the rest of the app is unaffected | scripted providers | NFR-001 | P1 |
| TC-A-2940 | API | unreadable key behaviour | row sealed under S1, app under S2; check, model-only PUT, PUT with a new key, GET, `getActiveConnection` | check and model-only PUT: 500 `ai_key_unreadable` with no detail and no ciphertext in the body; GET still 200 listing the hint (it never decrypts); PUT with a new key reseals under S2 and answers 200 with a check; `getActiveConnection` throws an error carrying the same code | scripted providers | FR-009, NFR-001 | P1 |
| TC-A-2941 | API | `getActiveConnection` states | nothing saved; active anthropic; active removed; switched to openai; key replaced; another investor | `null` when none saved and after the active is removed; the decrypted key of the current active row (new key after a replace); another investor gets their own or `null`; the call performs no outbound request and writes no row; the module's `index.ts` exports it and no route's response schema carries the key | scripted providers | FR-009 | P1 |
| TC-A-2942 | API | nothing secret in the logs, every path | log stream; sentinels `KEY-SENTINEL-abcdefghij-ok` and a provider body echoing it; run save, check, a 400, a 401, a 429, an unreadable key (500), a throwing adapter, remove; request headers carry the bearer token | no line contains the sentinel, its slices, the provider body or the bearer token in any field (`apiKey`, `err`, `req.body`, `url`, `msg`); outbound lines hold provider, status class and duration only; pg errors carry no `detail` or `where`; the request id is present | log stream | NFR-002 | P1 |
| TC-A-2943 | API | problem bodies stay ours | adapters returning provider text that includes the key and "invalid x-api-key"; PUT and check for each status | the response body is an `AiConnection` or an RFC 7807 problem written by the API; neither contains provider text; `detail` of every problem has no key; content type `application/json` or `application/problem+json` | scripted providers | NFR-002 | P1 |
| TC-A-2944 | API | backups and exports carry nothing of this slice | investor with three connections; `GET /exports/backup.json` and `backup.csv` | no field, header or text with `apiKey`, `ciphertext`, `nonce`, `keyHint`, `ai`, or the sentinel; `formatVersion` and the column list are those of the version before this slice (no change); the files parse with the current `Backup` schema | scripted providers | NFR-002 | P1 |
| TC-A-2945 | API | outbound requests are only the three hosts | a recording `fetch` behind the real adapters (`deps.aiProviders = aiProvidersFor(config, spy)`); PUT, check, models `"evil.test/x"` and `".."`; GET, active, DELETE, a 400 PUT, a 429 | every recorded URL is `https` on one of the three hosts, the one of the provider in the path; exactly one request per accepted save or check; none for GET, active, DELETE, 400, 429, 503 and 404 | recording fetch | NFR-003 | P1 |
| TC-A-2946 | API | key travels in one header only | same spy; the sentinel key on each provider | the sentinel is in exactly one header of exactly one request per provider, with the documented name; not in the URL, body or any other header | recording fetch | NFR-002, NFR-003 | P1 |
| TC-A-2947 | API | same-provider races | 5 parallel first PUTs to one provider; PUT and DELETE in parallel; two PUTs with different models | one row for the pair (user, provider) and one active row; no 500; the delete wins or loses cleanly (row there with the last write, or none); the last PUT's model is one of the two | scripted providers | FR-007, FR-008 | P2 |
| TC-A-2948 | API | request shape errors | PUT with no body, `text/plain`, invalid JSON, a 2 MB body, `null`; DELETE with a body | 400 or 413 as the framework answers, problem body with `requestId`, never 500, nothing written; a key near 300 characters passes the body limit | scripted providers | FR-002 | P2 |
| TC-A-2949 | DB | constraints without the API | SQL as owner: model `""` / 101 characters / `"a b"`; `key_hint` of 3 and 5; nonce of 11 and 13 bytes; `check_status` `'bogus'`; status set with `checked_at` null and the reverse; second row for (user, provider); two active rows for one user; two users each active; many inactive rows; null `key_ciphertext`; defaults | the first group fail with `check_violation`; null ciphertext `not_null_violation`; the duplicate pair and the second active row `unique_violation`; two users active and many inactive rows pass; defaults `is_active` false, `key_version` 1, times set; `updated_at` is not touched by a trigger | none | NFR-001, FR-007 | P1 |
| TC-A-2950 | DB | exposure, RLS and migration (`scripts/ai-connections-integration.test.ts`) | local stack; the migration over a database holding stocks, lists, notes, financials; the Data API with the anon and a user key | RLS on and no policy; the Data API refuses read and write; `anon` and `authenticated` hold no privilege; other tables' row counts unchanged; the partial unique index and the table check names exist; migration timestamp sorts after the latest existing one; `pnpm db:reset` applies cleanly twice; the Drizzle drift test passes | none | NFR-002 | P1 |
| TC-A-2951 | API | timing (`ai-connections.timing.test.ts`, quiet pass) | 3 rows; instant scripted provider; a provider that hangs 10 s on a fake clock for the worst case | `GET /ai/connections` p95 under 100 ms (derived from the page's 1 s budget); `PUT` with an instant provider p95 under 150 ms; a hanging provider answers `unavailable` within 10.5 s and, meanwhile, `GET /stocks` answers in its normal time (the event loop is not blocked); p95 figures logged | scripted providers | NFR-004 | P2 |

### Web component (`TC-C-2920..2950`)

`renderApp(path, stub)`, `makeAiConnection` and `aiServer` (new in `features/ai-providers/cases-helpers.tsx`, with `aiA` =
dataset AI-A: anthropic active connected `1a2b`, openai `key_refused` `9xYz` with a custom id, gemini not saved). Fake timers
where a row names a time; `mediaAt(width)` for layout classes.

#### Page and cards

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|
| TC-C-2920 | Component | page frame | AI-A at `/settings/ai`; `/settings` | h1 "AI providers" (focused), tab title, lead text, the notice with the three statements of FR-010 (own account and terms, may be charged, never sends share counts, prices or cost amounts), breadcrumb "Settings › AI"; `/settings` redirects to `/settings/ai`; content `max-w-3xl` | StubApi | FR-001, FR-010 | P1 |
| TC-C-2921 | Component | card content per status | one case each: `connected`, `model_not_found`, `key_refused`, `rate_limited`, `unavailable`, `check: null`; a curated model; a custom id | badge text and icon colour class per the decision table; the extra line; `time` with `datetime`; curated shows the display name, custom shows the id with "(custom id)"; the key shows `••••` + hint with sr-only "API key ending in 1a2b"; no apiKey anywhere in the DOM | StubApi | FR-001, FR-004 | P1 |
| TC-C-2922 | Component | active, no-active and actions | AI-A; then none active with two saved; then one connected and active; then three not connected | Active badge on the active card; "Use this provider" only on connected inactive cards; the no-active line only when something is saved and nothing active; with none saved no line and three Connect buttons | StubApi | FR-001, FR-007 | P1 |
| TC-C-2923 | Component | page states | `available:false`; loader pending; loader rejects (500, network) then Retry succeeds | the unavailable Alert and no cards; skeleton of notice and three cards with `aria-busy`; load error Alert with Retry (revalidates once), never `RouteError`; the account menu and sidebar still work | StubApi | FR-001 | P1 |

#### Connect, Change and Remove

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|
| TC-C-2924 | Component | dialog structure | open Connect on Gemini | title with the provider; focus on the key; `type="password"`, `autocomplete="off"`, `spellcheck="false"`, `autocapitalize="none"`, `font-mono`; Show/Hide is a button named "Show key" with `aria-pressed` that flips the type; the hint links to the provider's key page (`target="_blank"`, `rel="noopener noreferrer"`); model select shows the default model; items are `AI_MODELS[gemini]` then "Other model id…" | StubApi | FR-002, FR-003 | P1 |
| TC-C-2925 | Component | model picker | pick another curated model; pick Other and type; go back to a curated one; Gemini Other `models/gemini-x`; boundaries 1, 100, 101 characters | the chosen curated id is sent; Other reveals a monospace input; typed id sent; going back hides the input and ignores the typed text; the typed `models/` prefix is sent as typed (the domain strips it); 101 characters shows the model problem and sends nothing | StubApi | FR-002, FR-003 | P1 |
| TC-C-2926 | Component | client validation | Save with empty key; 19 characters; key with an inner space; 301 characters; leading and trailing spaces around a valid key; Other with `has space`; Thai | no request for the first four and the model case; problems under the field, `aria-invalid`, described-by, focus on the first invalid field; a padded valid key is sent trimmed; messages in Thai come from the catalogue | StubApi | FR-002, FR-011 | P1 |
| TC-C-2927 | Component | the key is forgotten | type `KEY-SENTINEL-abcdefghij-ok`; Save; hold the answer; then 200; repeat with 429, 500, network; open the dialog again; close with Esc while typing | immediately after Save the input value is `''`; the sentinel is nowhere in `document.body`, `window.history.state`, `location`, `sessionStorage`, `localStorage`, the request URL or the fetcher form data (the body is JSON); not in the toast, the live region or the error alert; the failure paths keep the model and an empty key; a reopened dialog is empty; Esc clears it | StubApi (held answers) | FR-002, NFR-002 | P1 |
| TC-C-2928 | Component | saving state | Save; hold the answer; click Save again; press Esc | one PUT only; button "Checking…" with a spinner (`motion-reduce:animate-none`) and `aria-disabled`, still focusable; fields read-only; the dialog live region says "Checking the key with Anthropic…"; Esc closes and the request is not aborted; the card updates when the answer arrives | StubApi (held answer) | FR-004, NFR-004 | P1 |
| TC-C-2929 | Component | save outcomes | answers of each status; first connection | dialog closes; card shows the result; a toast per status (key refused adds "Needs attention" with Change); the first connection shows Active; focus goes to the card's Test connection (it replaced Connect) or the opener | StubApi | FR-004, FR-005 | P1 |
| TC-C-2930 | Component | save problems | answers 400 (path `apiKey`, path `model`), 429 with `Retry-After` 20, 429 without a header, 503, 500, network | field problems under the field; 429 Alert "Too many checks. Try again in 20 seconds." (generic wait text without the header); 503, 500 and network as Alerts above the buttons; the dialog stays open, model kept, key empty and focus on the key | StubApi | FR-002, NFR-003 | P1 |
| TC-C-2931 | Component | Change dialog | anthropic connected (curated) and openai (custom id); Change each; Save untouched; type a key | title "Change …"; hint "Leave empty to keep the saved key •••• 1a2b"; the model preselected (the curated item, or Other with the custom id filled); an untouched Save sends `{ model }` with no `apiKey` key (pinned: it re-checks); with a key typed it sends `{ apiKey, model }`; focus returns to the Change button after a re-read | StubApi | FR-006 | P1 |
| TC-C-2932 | Component | Test connection | each status; press twice quickly; `429`; the connection removed elsewhere (404); `ai_key_unreadable` | one POST; `aria-disabled` "Checking…" while busy; focus stays on the button; one announcement and one toast per result; 429 text with seconds; 404 "This connection no longer exists" and a re-read; unreadable key shows "Enter the key again" with Change | StubApi | FR-004 | P1 |
| TC-C-2933 | Component | Use this provider | AI-A with the second connection connected; press; failure 404; failure 500 | `PUT /ai/active`; busy `aria-disabled`; Active moves; toast and announcement "OpenAI is now the active provider"; focus on the new active card's h2 (`tabIndex=-1`); on failure an Alert or toast and a re-read, focus stays | StubApi | FR-007 | P1 |
| TC-C-2934 | Component | Remove | active and inactive connection; Cancel; confirm; 204 for an already-removed one; failure 500 | dialog text names the provider and adds "No provider will be active…" only for the active one; Cancel has initial focus; confirm button uses `SOLID_DESTRUCTIVE_LIGHT`; `DELETE` sent; no Undo toast and no Undo text anywhere; card Not connected and focus on its Connect; an already-removed one gives no error; failure keeps the dialog with a problem | StubApi | FR-008 | P1 |
| TC-C-2935 | Component | account menu | open the account menu | a Settings item with `SettingsIcon` after Account and before Sign out, a client link to `/settings/ai` that closes the menu; item order and Thai label "ตั้งค่า" (as in the catalogue) | StubApi | FR-001 | P2 |

#### Accessibility, keyboard, language and static checks

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|
| TC-C-2936 | Component | roles and announcements | AI-A | each card is a `section` named by its h2; status text says the status (never colour alone); one polite live region announcing each check result and active change **once** (not again after the re-read); the `dl` has terms and values; icons are `aria-hidden` | StubApi | NFR-005 | P1 |
| TC-C-2937 | Component | keyboard order and focus returns | `userEvent.tab()` through the page; open and close each dialog by keyboard | per card: Use this provider, Test connection, Change, Remove (or Connect); in the dialog: key, Show, provider link, model, custom id, Cancel, Save; focus trapped; Esc closes; focus returns to the opener found by a data attribute after the re-read; no keyboard trap | StubApi | NFR-005 | P1 |
| TC-C-2938 | Component | Thai in every state | `renderInThai` with AI-A, none, unavailable, load error, both dialogs, each error, each toast and announcement | `expectNoEnglish` passes (allowlist: Claude, Anthropic, OpenAI, Gemini, Google, model names, API); the notice states the same three facts; dates use the CE year and a Thai month | StubApi | FR-011 | P1 |
| TC-C-2939 | Component | language switch in place | open page and open Connect dialog; switch language | the text re-words with no request, no reload and no change to the typed model; the typed key (still in the field) is kept as typed until sent | StubApi | FR-011 | P3 |
| TC-C-2940 | Component | catalogue and literal scan | `ai` namespace en and th; `literal-scan.test.ts` over the folder | the same key set in both; no English literal in JSX text, `aria-label`, `placeholder`, `title`, `alt` or `toast*`; provider and model names are data, not literals (no allowlist entry added) | none | FR-011 | P1 |
| TC-C-2941 | Component | static scan of the web code | sources of `features/ai-providers/` | no `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`; no `dangerouslySetInnerHTML`; no `console.*`; no provider host; no `fetch` (only the api client); the key is not built into any URL, `navigate`, `setSearchParams` or router state | none | NFR-002, NFR-003 | P1 |
| TC-C-2942 | Component | requests are only the five routes | AI-A; open and close dialogs, switch language, change the query, save, check, activate, remove | requests are only the five; opening and closing dialogs, a language switch and a query change send nothing; each action causes one re-read of `GET /ai/connections`; no request to any other path | StubApi | NFR-004, NFR-002 | P2 |
| TC-C-2943 | Component | timing (a `TIMING_FILES` entry) | render `/settings/ai` with AI-A 20 times | first cards visible with p95 under 500 ms in jsdom (budget derived from the 1 s page budget); figures logged | StubApi | NFR-004 | P2 |
| TC-C-2944 | Component | layout classes | AI-A with `mediaAt(360)`, `mediaAt(640)`, `mediaAt(1280)` | `dl` stacked below `sm` and `grid-cols-[8rem_1fr]` from `sm`; actions `flex-wrap` and full width below `sm`; Active badge placement per ux-design; dialog buttons stacked below `sm`, Save first | StubApi | NFR-005 | P2 |
| TC-C-2945 | Component | colours and motion (class level) | AI-A | status text is `text-foreground` and the icon carries the tone class per ux-design; outline badge border `border-muted-foreground`; every spinner has `motion-reduce:animate-none`; no new colour token in the diff of `index.css` | none | NFR-005 | P2 |
| TC-C-2946 | Component | session ended | the action answers 401 (after refresh failure) | the api client's session-ended path runs; no toast, no inline error; the key field is empty | StubApi | NFR-002 | P2 |
| TC-C-2947 | Component | stale and duplicate data | the loader returns an unknown provider, two rows of one provider, a connection with `check` but a missing `checkedAt` | unknown row ignored, the duplicate shows once (first), the broken check shows "Not checked yet"; no exception, no `RouteError` | StubApi | FR-001 | P3 |
| TC-C-2948 | Component | two cards busy at once | press Test connection on two cards; Use this provider during a check | each card keeps its own busy state; a keyed fetcher per card and action; results land on the right card | StubApi (held answers) | FR-004, FR-007 | P2 |
| TC-C-2949 | Component | the card updates after a closed save | Save, Esc at once, answer arrives (status `key_refused`) | the card shows Key refused with the toast; focus is not stolen from where the user is now | StubApi (held answer) | FR-004, FR-005 | P2 |
| TC-C-2950 | Component | route table | `routes` of `router.tsx` | `/settings` redirect and `/settings/ai` exist inside the `app` route, lazy, with `handle.crumb`; an unknown `/settings/x` is the not-found page; the sidebar nav list is unchanged | none | FR-001 | P3 |

### End to end (`TC-E-2920..2946`)

Real stack in supabase mode with `AI_PROVIDERS=fake` and a fixed `AI_KEY_SECRET` (set by `e2e-servers.mjs`), a fresh admin-created
user per test, `e2e/lib/ai.ts` (`seedAiA` = dataset AI-A, `AI_STATES`, locators, `apiAs` helpers `aiConnections`,
`saveAiConnection`, `checkAi`, `setActiveAi`, `removeAi`). Fake keys end `-ok`, `-nomodel`, `-fail`, `-limit`, `-down`. Sentinel
key `KEY-SENTINEL-e2e-0000000000-ok`. The a11y walkers leave out axe's `color-contrast` (owner decision 2026-12-07).

| ID | Level | Scenario | Preconditions and input | Expected output | Mock | Covers | P |
|---|---|---|---|---|---|---|---|
| TC-E-2920 | E2E | connect Claude from the menu | fresh user; Account menu, Settings, Connect on Claude, key `sk-ant-e2e-0000000000-ok`, default model, Save and check | the page opens at `/settings/ai`; the card shows Connected, "•••• 0-ok", Active, a checked time; a toast; a reload shows the same; `apiAs.aiConnections` returns the item with `keyHint` `0-ok` and no key field | none | FR-001, FR-002, FR-004, FR-007 | P1 |
| TC-E-2921 | E2E | three providers and the active switch | connect OpenAI and Gemini; Use this provider on OpenAI; Remove OpenAI; then Use on Gemini | cards in order Claude, OpenAI, Gemini; only the first is Active at first; Active moves with each action and survives a reload; after removing the active one the no-active line shows and no card is Active; the API agrees | none | FR-001, FR-007, FR-008 | P1 |
| TC-E-2922 | E2E | each check result on the card | connect with keys ending `-nomodel`, `-fail`, `-limit`, `-down`; then Change with a key ending `-ok` | the card text and extra line per the decision table; `-fail` shows "Needs attention" and a Change button; the repaired key shows Connected and removes the attention line | none | FR-004, FR-005, FR-006 | P1 |
| TC-E-2923 | E2E | Test connection | saved connection; press; read `checkedAt` through the API before and after | the time changes and the card shows the new time; focus stays on Test connection; a toast and the announcement | none | FR-004 | P1 |
| TC-E-2924 | E2E | change only the model | connected Claude; Change, pick another curated model, then Other with `my-model:v1`; leave the key empty | the API shows the new model and the same `keyHint`; the card shows the display name, then "my-model:v1 (custom id)" | none | FR-002, FR-003, FR-006 | P1 |
| TC-E-2925 | E2E | remove | connected; Remove, confirm | the card is Not connected; the API list has no item; `apiAs.removeAi` again returns 204; SQL finds no row for the user; no Undo toast; focus on Connect | none | FR-008 | P1 |
| TC-E-2926 | E2E | limiter in the browser | fresh user; ten checks through `apiAs.checkAi`; press Test connection | the page shows "Too many checks. Try again in N seconds." with N from 1 to 60; another fresh user is not limited; after the window a check works (steered by waiting only if under 5 s remain, else asserted by the API) | none | NFR-003 | P2 |
| TC-E-2927 | E2E | unavailable and load error | `route.fulfill` `{ available: false, connections: [] }`; then `route.abort` on `GET /api/ai/connections`, then unroute and press Retry | the unavailable Alert and no cards; the load error Alert and Retry that restores the cards; the rest of the app (sidebar, stocks) works in both | route mocks | FR-001 | P1 |
| TC-E-2928 | E2E | no key in any network response or request URL | run connect, change, test, activate, remove with the sentinel key; record every request and response of `/api/ai/*` | the sentinel appears only in the body of the one save request; no URL, header (apart from the bearer), response body or response header contains the sentinel or any 8-character slice; no response has a field named `apiKey`, `key`, `ciphertext`, `nonce` | none | NFR-002 | P1 |
| TC-E-2929 | E2E | no key in the browser after use | same flow; then inspect | `localStorage`, `sessionStorage`, IndexedDB, cookies, `history.state`, `document.title`, the address, the whole DOM text (also with the dialog closed and after reopening Change) contain no key text; the key input is empty after every send; a screenshot of the open dialog shows dots, not text | none | NFR-002 | P1 |
| TC-E-2930 | E2E | the browser never calls a provider | `page.on('request')` across every flow, Thai and English | no request to `api.anthropic.com`, `api.openai.com` or `generativelanguage.googleapis.com`, nor to any host other than the app and API origins (plus fonts as already allowed); the production build's web chunks contain no provider host (build scan in `TC-U-2939`) | none | NFR-003 | P1 |
| TC-E-2931 | E2E | API logs hold no key | the API log of the whole run (`zz-api-logs` scan gains the AI sentinels) | no line contains `KEY-SENTINEL-e2e` or any slice; outbound check lines carry provider, status class and duration only | none | NFR-002 | P1 |
| TC-E-2932 | E2E | privacy between investors | A connects Claude; B signs in; B calls the API for A's provider routes | B's page shows three Not connected and no Active; `apiAs(B)` check, active and list never show A's data (404 or empty); B connecting Claude does not change A's card | none | NFR-002 | P1 |
| TC-E-2933 | E2E | keyboard only | no pointer (`trackPointer`); menu, Settings, Connect with Enter, type key, Show with Space, model by arrows, Save with Enter; Test connection; Use this provider; Change then Esc; Remove then confirm | every step reachable with Tab, Shift+Tab, Enter, Space, Esc and arrows; focus lands per ux-design after each action (opener, Test connection, the new Active h2, Connect); no keyboard trap; no focus lost to `body` | none | NFR-005 | P1 |
| TC-E-2934 | E2E | axe on `AI_STATES` (`ai-a11y`, `stateTests`) | states: none, mixed (active, refused, not connected), no active, unavailable, load error, connect empty, connect with errors, connect saving (PUT held by a route delay), connect custom id, change, remove, account menu; variants light, dark, Thai light, Thai dark | zero axe violations at WCAG 2.2 AA (without `color-contrast`) for each of the 12 states x 4 variants; modal states disable `aria-hidden-focus` as the other walkers do; the saving state is `fresh` | route delay for one state | NFR-005, FR-011 | P1 |
| TC-E-2935 | E2E | measured icon contrast | mixed state in light and dark | the connected (`primary`), refused (`destructive`) and muted icons measure at least 3:1 against `card`; status text measures AA against `card` (skipped or pinned with a finding id while the palette decision of 2026-12-07 stands, as the other measured blocks) | none | NFR-005 | P2 |
| TC-E-2936 | E2E | 360 px | every `AI_STATES` entry at 360 x 800 in light and Thai light | no horizontal page scroll (`scrollWidth <= clientWidth`), cards and dialog inside the viewport, every button reachable and at least 24 x 24 CSS px, dialog buttons stacked | none | NFR-005 | P1 |
| TC-E-2937 | E2E | widths 640, 768 and 1024 with the sidebar open | mixed state; widths 639, 640, 768, 1024 | no page overflow at any width; the `dl` switches from stacked to two columns at 640; cards stay `max-w-3xl`; the account menu opens fully inside the viewport | none | NFR-005 | P2 |
| TC-E-2938 | E2E | the flow in Thai | switch to Thai on the page; connect, check, activate and remove in Thai; a failed check; a 429 | every text, toast, announcement and error is Thai (`englishLeaks` allowlist: product and model names, API); dates show CE year and Thai month; the request bodies and the API data are identical to the English run | none | FR-011 | P1 |
| TC-E-2939 | E2E | slow save | `route` delays `PUT /api/ai/connections/*` by 3 s; Save; press Save again; Esc; wait | one PUT only; "Checking…" and the announcement while waiting; after Esc the card updates when the answer arrives; no second request | route delay | FR-004, NFR-004 | P2 |
| TC-E-2940 | E2E | page speed (`ai-perf`, `FINAL_SPECS`) | AI-A; 20 navigations to `/settings/ai` from the app shell | p95 from navigation to the first card visible under 1,000 ms; figures logged | none | NFR-004 | P2 |
| TC-E-2941 | E2E | session ended mid-use | open the page; clear the session (sign out in another tab); press Test connection | redirected to sign-in with `next=/settings/ai` (a path only, no key); after signing in the page opens; the API call made no provider request with a stale key | none | NFR-002 | P2 |
| TC-E-2942 | E2E | history and reload | connect, press Back, Forward, reload, and restore from the back/forward cache | the dialog is closed and the key field is never repopulated; the cards show the saved state | none | NFR-002 | P3 |
| TC-E-2943 | E2E | entry points | signed in: click Settings in the account menu; open `/settings`; open `/settings/ai` signed out | menu link lands on `/settings/ai` with the breadcrumb; `/settings` redirects; signed out goes to sign-in and returns to `/settings/ai` after sign-in | none | FR-001 | P1 |
| TC-E-2944 | E2E | the rest of the app still works | after the change: Account, Language, Theme and Sign out in the menu; sidebar links; the stocks page | each works as before; the menu order is Account, Settings, Sign out; the sidebar nav is unchanged | none | FR-001 | P2 |
| TC-E-2945 | E2E | backup has nothing of this slice | connect two providers; download `/exports/backup.json` and `backup.csv` through the app | files parse with the current schema; no AI field and no sentinel; the version and the CSV columns are those of the previous release | none | NFR-002 | P1 |
| TC-E-2946 | E2E | notice and key-page link | open the page and the Connect dialog | the notice states the three facts of FR-010 in English and in Thai; the key-page link opens a new tab with `rel` `noopener noreferrer` and an `https` address of the provider (the new page is not loaded: the request is aborted) | route abort | FR-010, FR-002 | P2 |

## Step 4: Test data

| Name | Content | Used by |
|---|---|---|
| AI-A | anthropic active, connected, hint `1a2b`, `claude-sonnet-5-5`; openai `key_refused`, hint `9xYz`, custom id `my-gpt:v1`; gemini not saved | `TC-C-2920..2923`, `TC-C-2936..2950`, `TC-E-2921`, `TC-E-2934`, `TC-E-2936` |
| Sentinel key | `KEY-SENTINEL-abcdefghij-ok` (API), `KEY-SENTINEL-e2e-0000000000-ok` (E2E), `AIza-test-0000000000-ok` (Gemini form) | privacy and log cases |
| Fake suffixes | `-ok connected`, `-nomodel model_not_found`, `-fail key_refused`, `-limit rate_limited`, `-down unavailable` | `TC-A` and `TC-E` |
| Secrets | `SECRET_A` and `SECRET_B` (32 random bytes each, base64), a 31-byte and a 33-byte one | `TC-U-2926..2928`, `TC-A-2937`, `TC-A-2939..2940` |
| Provider answers | statuses 200, 201, 204, 301, 302, 307, 308, 400, 401, 403, 404, 408, 429, 451, 500, 503, 599; bodies that echo the key; hanging; reject | contract suite, `TC-A-2943` |
| Models | `claude-sonnet-5-5`, `claude-opus-5-5`, `claude-haiku-5-5`, the curated OpenAI and Gemini ids, `my-model:v1`, `org/model:v2`, the edge ids of Step 2 | domain, API, web |

## Boundaries (acceptance criterion of T-007)

Each row of the Step 2 table has a case on both sides of the edge: key 19/20 and 300/301 (`TC-U-2920`, `TC-A-2921`,
`TC-C-2926`), model 100/101 (`TC-U-2921`, `TC-C-2925`), secret 31/32/33 bytes (`TC-U-2928`), nonce 11/12/13 and hint 3/4/5
(`TC-A-2949`), time-out 9,999/10,000 ms (`TC-U-2933`), checks 10/11 and 59,999/60,000 ms (`TC-U-2937`, `TC-A-2934`),
`Retry-After` 1..60 (`TC-U-2942`), 360 px and 640 px (`TC-E-2936`, `TC-E-2937`).

## Traceability

### Cases already in the dev plan

| Plan id | Task | Covers |
|---|---|---|
| TC-U-2900 | T-001 | FR-003 |
| TC-U-2901 | T-001 | FR-002 |
| TC-U-2902 | T-001 | FR-002 |
| TC-U-2903 | T-001 | FR-002, FR-007 |
| TC-U-2904 | T-001 | FR-002 |
| TC-U-2905 | T-002 | NFR-001, NFR-003 |
| TC-U-2906 | T-002 | NFR-001 |
| TC-U-2907 | T-002 | NFR-001 |
| TC-U-2908 | T-003 | NFR-003, NFR-002 |
| TC-U-2909 | T-003 | FR-004 |
| TC-U-2910 | T-003 | NFR-003 |
| TC-U-2911 | T-003 | NFR-002 |
| TC-U-2912 | T-003 | FR-004 (fake) |
| TC-A-2900 | T-004 | FR-002, FR-004, FR-007 |
| TC-A-2901 | T-004 | NFR-001 |
| TC-A-2902 | T-004 | FR-005 |
| TC-A-2903 | T-004 | FR-006 |
| TC-A-2904 | T-004 | FR-007, FR-008 |
| TC-A-2905 | T-004 | NFR-003 |
| TC-A-2906 | T-004 | NFR-002 |
| TC-A-2907 | T-004 | NFR-001 |
| TC-A-2908 | T-004 | NFR-001, FR-009 |
| TC-A-2909 | T-004 | FR-009 |
| TC-A-2910 | T-004 | NFR-002 |
| TC-A-2911 | T-004 | NFR-001, FR-007 |
| TC-U-2913 | T-005 | FR-001, FR-007 |
| TC-U-2914 | T-005 | FR-002, FR-004, NFR-002 |
| TC-U-2915 | T-005 | FR-002 |
| TC-U-2916 | T-005 | FR-006 |
| TC-U-2917 | T-005 | FR-004, NFR-003, NFR-005 |
| TC-U-2918 | T-005 | FR-007, FR-008 |
| TC-U-2919 | T-005 | FR-001 |

### Requirement to cases

| Requirement | Cases (plan cases first, then this file) |
|---|---|
| FR-001 page and cards | TC-U-2913, TC-U-2919; TC-U-2940, TC-U-2941, TC-A-2920, TC-C-2920..2923, TC-C-2935, TC-C-2947, TC-C-2950, TC-E-2920, TC-E-2921, TC-E-2927, TC-E-2943, TC-E-2944 |
| FR-002 key and model | TC-U-2901..2904, TC-U-2914, TC-U-2915; TC-U-2920..2922, TC-U-2924, TC-A-2921, TC-A-2922, TC-A-2948, TC-C-2924..2927, TC-C-2930, TC-E-2920, TC-E-2924, TC-E-2946 |
| FR-003 curated list | TC-U-2900; TC-U-2925, TC-C-2924, TC-C-2925, TC-E-2924 |
| FR-004 check on save and test | TC-U-2909, TC-U-2912, TC-U-2914, TC-U-2917; TC-U-2925, TC-U-2934..2936, TC-U-2938, TC-U-2941, TC-U-2942, TC-A-2923, TC-A-2931, TC-C-2921, TC-C-2928, TC-C-2929, TC-C-2932, TC-C-2948, TC-C-2949, TC-E-2920, TC-E-2922, TC-E-2923, TC-E-2939 |
| FR-005 saved when the check fails | TC-A-2902; TC-U-2940, TC-A-2923, TC-A-2926, TC-A-2932, TC-A-2933, TC-C-2929, TC-C-2949, TC-E-2922 |
| FR-006 replace key or model | TC-A-2903, TC-U-2916; TC-U-2942, TC-A-2924, TC-A-2925, TC-C-2931, TC-E-2922, TC-E-2924 |
| FR-007 active | TC-A-2904, TC-U-2903, TC-U-2913, TC-U-2918, TC-A-2900; TC-U-2923, TC-U-2940, TC-A-2925, TC-A-2927..2930, TC-A-2947, TC-A-2949, TC-C-2922, TC-C-2933, TC-C-2948, TC-E-2920, TC-E-2921 |
| FR-008 remove | TC-A-2904, TC-U-2918; TC-A-2930, TC-A-2947, TC-C-2934, TC-U-2942, TC-E-2921, TC-E-2925 |
| FR-009 server-side access | TC-A-2908, TC-A-2909; TC-A-2940, TC-A-2941 |
| FR-010 notice | TC-C-2920, TC-C-2938, TC-E-2946 |
| FR-011 English and Thai | TC-U-2924, TC-U-2941, TC-C-2926, TC-C-2938..2940, TC-E-2934, TC-E-2938, TC-E-2946 |
| NFR-001 encryption and secret | TC-U-2905..2907, TC-A-2901, TC-A-2907, TC-A-2908, TC-A-2911; TC-U-2926..2928, TC-A-2937..2940, TC-A-2949 |
| NFR-002 privacy and no leak | TC-U-2908, TC-U-2911, TC-A-2906, TC-A-2910, TC-U-2914; TC-U-2920, TC-U-2922, TC-U-2929, TC-U-2932, TC-U-2934, TC-A-2920, TC-A-2921, TC-A-2932, TC-A-2935, TC-A-2936, TC-A-2938, TC-A-2942..2946, TC-A-2950, TC-C-2927, TC-C-2941, TC-C-2942, TC-C-2946, TC-E-2928..2932, TC-E-2941, TC-E-2942, TC-E-2945 |
| NFR-003 outbound, time-out, limiter | TC-U-2905, TC-U-2908, TC-U-2910, TC-A-2905, TC-U-2917; TC-U-2928..2933, TC-U-2937, TC-U-2939, TC-A-2934, TC-A-2945, TC-A-2946, TC-C-2930, TC-C-2941, TC-E-2926, TC-E-2930 |
| NFR-004 performance | TC-A-2951, TC-C-2928, TC-C-2942, TC-C-2943, TC-E-2939, TC-E-2940 |
| NFR-005 a11y and responsive | TC-U-2917; TC-C-2936, TC-C-2937, TC-C-2944, TC-C-2945, TC-E-2933..2937 |

Every FR and NFR has at least one case.

## Coverage matrix

| Area | Unit | Contract | API | DB | Component | E2E | Covered |
|---|---|---|---|---|---|---|---|
| Happy path (connect, test, activate, remove) | plan | plan | TC-A-2900, 2904, 2920 | - | TC-C-2929, 2932..2934 | TC-E-2920..2925 | yes |
| Validation and boundaries | TC-U-2920..2923 | - | TC-A-2921, 2948 | TC-A-2949 | TC-C-2925, 2926 | TC-E-2924 | yes |
| Status mapping and failures | TC-U-2941 | TC-U-2935, 2936 | TC-A-2923, 2926, 2932, 2933 | - | TC-C-2921, 2932 | TC-E-2922 | yes |
| Auth and per-investor privacy | - | - | TC-A-2935..2937 | TC-A-2950 | TC-C-2946 | TC-E-2932, 2941 | yes |
| Encryption and secret | TC-U-2926..2928 | - | TC-A-2937..2940 | TC-A-2949 | - | - | yes |
| Secrets in logs, bodies, storage, network | TC-U-2922 | TC-U-2929, 2932, 2934 | TC-A-2942..2946 | - | TC-C-2927, 2941 | TC-E-2928..2931, 2945 | yes |
| Outbound hosts, redirect, time-out, limiter | TC-U-2937, 2939 | TC-U-2930..2933 | TC-A-2934, 2945, 2946 | - | - | TC-E-2926, 2930 | yes |
| State (active, saving, dialog) | TC-U-2940 | - | TC-A-2927..2930, 2947 | TC-A-2949 | TC-C-2922, 2928, 2948 | TC-E-2921, 2939 | yes |
| Accessibility, keyboard, responsive | - | - | - | - | TC-C-2936, 2937, 2944, 2945 | TC-E-2933..2937 | yes |
| Thai and English | TC-U-2924, 2941 | - | - | - | TC-C-2938..2940 | TC-E-2938 | yes |
| Performance | - | - | TC-A-2951 | - | TC-C-2943 | TC-E-2940 | yes |
| Concurrency | - | - | TC-A-2929, 2934, 2947 | - | TC-C-2948 | - | yes |
| Fault injection | - | - | TC-A-2929, 2933 | - | - | - | yes |

## Existing tests that change (found while designing)

- The account-menu tests (`nav-user` and its E2E menu checks) assert the item list; Settings is a new item after Account.
- `e2e/zz-api-logs.spec.ts` gains the AI sentinels (`TC-E-2931`); `e2e/quick-map.json` gains `apps/web/src/features/ai-providers/` and
  `apps/api/src/modules/ai-connections/` entries; `scripts/e2e-servers.mjs` sets `AI_KEY_SECRET` and `AI_PROVIDERS=fake`.
- The route-table, literal-scan and `i18n` catalogue tests cover the new `ai` namespace and routes; their ceilings and lists
  change by the new entries only.
- Config tests that count env variables or compare the whole `Config` need the two new fields.

## Gaps and risks

- **R-1 dot-segment models.** `.` and `..` pass `MODEL_ID_PATTERN`, and `encodeURIComponent('..')` is `..`, which the URL parser
  collapses (`/v1/models/..` becomes `/v1/`). The host stays fixed, so no request leaves the three hosts, but the check would
  hit another path and could answer `connected` for a model that does not exist. `TC-U-2931` decides: refuse or encode, or pin
  with finding F-AI-1. **Resolved:** T-001 added the domain rule "not only dots" (commit 3bbc436, test TC-U-2921); TC-U-2931 stays as an adapter-level check.
- **R-2 active after removal.** FR-007 says the first saved connection becomes active but not what a save does when rows exist
  and none is active. The tests pin the design's reading (only the investor's first connection); the owner may prefer the other.
- **R-3 DELETE without a secret.** The design says every write is 503 without `AI_KEY_SECRET`; removing a key needs no secret.
  **Resolved:** T-004 lets DELETE work without a secret (204), and `TC-A-2939` pins that.
- **R-4 throwing adapter.** The port promises a status, never an exception; the answer for a bug (200 `unavailable` or 500) is
  pinned as built in `TC-A-2932`.
- **R-5 fake adapter and unknown suffix.** The fake's answer for a key with no known last word is pinned (`TC-U-2938`).
- **Not covered by design:** a real provider answer (only the manual `pnpm test:ai-live` and the recorded answers of the contract
  suite); rotation of the server secret (out of scope, `key_version` only checked as 1); an AI feature using the key (none in
  v1.0); load beyond one investor's three rows (the table cannot grow past 3 rows per investor); color-contrast through axe
  (owner decision 2026-12-07; `TC-E-2935` measures the icons).
