---
version: 1.0
status: active
date: 2026-12-12
requires: design.md
ux-design: ux-design.md
---

# Development Plan: AI Providers (bring your own key)

## Summary

- **Total tasks** — 7
- **Estimated effort** — about 6 days
- **Critical path** — [T-001](#t-001--domain-providers-curated-models-and-input-rules) → [T-003](#t-003--ai-provider-port-three-adapters-and-the-fake) → [T-004](#t-004--migration-and-ai-connections-api) → [T-005](#t-005--web-settings-ai-page-and-dialogs) → [T-007](#t-007--automate-tests--ai-providers)

Test ids use `TC-U/A/C/E-29xx`. The existing system is known (settings module, the concentration
settings dialog, the `apiAs` E2E helpers), so there is no discovery task. There is **no
`ai-engineer` eval task**: this slice sends no prompt to a model ([ADR-006](design.md#key-decisions)),
so there is no output to evaluate. The first slice that sends a prompt brings its own mechanism,
budget and eval. No test in the gate calls a real provider; `pnpm test:ai-live` (T-003) is a manual
smoke check with the developer's own keys.

## Tasks

### T-001 — Domain: providers, curated models and input rules

```yaml
- title: Domain: providers, curated models and input rules
- description: >
  In packages/domain add ai-providers.ts per design.md Components: AI_PROVIDERS (anthropic,
  openai, gemini, in card order, with display names and the URL of each provider's key page),
  AI_MODELS (Claude: claude-sonnet-5-5 default, claude-opus-5-5, claude-haiku-5-5; OpenAI and
  Gemini: three current models each with one default, taken from each provider's docs through
  Context7 when the task starts and listed in the task report), MODEL_ID_PATTERN,
  AI_CHECK_STATUSES, strict AiConnectionPut ({ apiKey?, model }: apiKey trimmed, 20-300, no
  inner white space; model by MODEL_ID_PATTERN, a leading "models/" removed) and AiActivePut
  ({ provider }), keyHint(key), the AiProvider, AiCheckStatus and AiConnection types. Messages
  in messages.ts; exported from index.ts.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] Every provider has at least one curated model and exactly one default.
- [ ] `AiConnectionPut` and `AiActivePut` enforce [FR-002](requirements.md#fr-002) with issue
      paths `apiKey`, `model`, `provider` and unknown keys refused.
- [ ] Domain coverage stays at or above 95 % lines.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2900
    scenario: Curated lists are well formed
    given: AI_PROVIDERS and AI_MODELS
    when: inspected
    then: three providers in order anthropic, openai, gemini; each has >= 1 model, exactly one default, every id matches MODEL_ID_PATTERN; Claude default is claude-sonnet-5-5
    test_data:
      input: constants
      expected: as given
  - id: TC-U-2901
    scenario: API key rules
    given: AiConnectionPut with model claude-sonnet-5-5
    when: parsed with each apiKey
    then: accepted (trimmed) or refused at path apiKey
    test_data:
      input: ["  sk-ant-api03-abcdefghijklmnop  ", "sk-short", "sk-ant api03 abcdefghijklmnop", "a\tbcdefghijklmnopqrstu", 300 x "a", 301 x "a"]
      expected: ["sk-ant-api03-abcdefghijklmnop", fail, fail, fail, ok, fail]
  - id: TC-U-2902
    scenario: Model id rules
    given: AiConnectionPut with no apiKey
    when: parsed with each model
    then: accepted or refused at path model; "models/" prefix removed
    test_data:
      input: ["gpt-x.1", "models/gemini-x-pro", "org/model:v2", "", "has space", "<script>", 101 x "a"]
      expected: ["gpt-x.1", "gemini-x-pro", "org/model:v2", fail, fail, fail, fail]
  - id: TC-U-2903
    scenario: Strict shapes
    given: AiConnectionPut { model: 'm', baseUrl: 'https://evil.test' }; AiActivePut { provider: 'azure' }
    when: parsed
    then: unrecognized key at baseUrl; invalid value at provider
    test_data:
      input: as given
      expected: two failures with those paths
  - id: TC-U-2904
    scenario: Key hint
    given: keyHint
    when: called with "sk-ant-api03-xyz1a2b"
    then: "1a2b"
    test_data:
      input: "sk-ant-api03-xyz1a2b"
      expected: "1a2b"
```

### T-002 — Config and secret box

```yaml
- title: Config and secret box
- description: >
  In src/config/env.ts add AI_KEY_SECRET (base64 decoding to exactly 32 bytes; required when
  NODE_ENV=production, optional otherwise) as Config.aiKeySecret, and AI_PROVIDERS (real |
  fake, default real; fake refused in production). Add src/lib/secret-box.ts per design.md
  (seal/open, AES-256-GCM with Node crypto, 12-byte random nonce, tag appended, AAD
  "ai-key:v1:<userId>:<provider>", version 1, SecretBoxError with no detail). Document both
  variables in apps/api/.env.example (with `openssl rand -base64 32`).
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] Production config without `AI_KEY_SECRET`, with a wrong-length secret, or with
      `AI_PROVIDERS=fake` fails at start naming the variable and never printing its value.
- [ ] A sealed value opens only with the same secret and the same AAD.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2905
    scenario: Config rules for the secret
    given: baseEnv
    when: loadConfig with each variant
    then: as expected; error messages never contain the secret text
    test_data:
      input: ["production, no secret", "production, 16-byte secret", "production, 32-byte secret", "development, no secret", "production, AI_PROVIDERS=fake", "test, not base64"]
      expected: [ConfigError AI_KEY_SECRET, ConfigError AI_KEY_SECRET, ok, "ok, aiKeySecret undefined", ConfigError AI_PROVIDERS, ConfigError AI_KEY_SECRET]
  - id: TC-U-2906
    scenario: Seal and open round trip with fresh nonces
    given: a 32-byte secret, plaintext "sk-ant-api03-abc", aad "ai-key:v1:u1:anthropic"
    when: seal twice, open each
    then: both open to the plaintext; the two nonces and ciphertexts differ; nonce is 12 bytes
    test_data:
      input: as given
      expected: equal plaintexts, different nonces
  - id: TC-U-2907
    scenario: Tampering and wrong context fail
    given: a sealed value for u1/anthropic
    when: open with aad of u2/anthropic; with u1/openai; with one ciphertext byte flipped; with another secret
    then: SecretBoxError each time, with no plaintext or detail in the message
    test_data:
      input: as given
      expected: four SecretBoxError
```

### T-003 — AI provider port, three adapters and the fake

```yaml
- title: AI provider port, three adapters and the fake
- description: >
  Create apps/api/src/integrations/ai/ per design.md Components and Check flow: the
  AiProviderPort (checkKey({ apiKey, model, signal }) -> AiCheckStatus), anthropic, openai and
  gemini adapters on an injected fetch (fixed base URL constants, GET <base>/models/<encoded
  model>, key in a header only: x-api-key + the pinned anthropic-version (check the current
  value through Context7), Authorization Bearer, x-goog-api-key; redirect 'error'; 10 s
  timeout; status mapping 200/404/401-403/429/5xx-timeout-network-redirect-other; body read
  and dropped; log provider, status class and duration only), a fake adapter (status chosen by
  the key's last word: ...-ok, -nomodel, -fail, -limit, -down) and aiProvidersFor(config,
  fetchImpl). A shared contract suite (contract.ts) runs each adapter against a stubbed fetch.
  Add an oxlint rule so the three hosts' URLs appear only in this folder, and a manual
  scripts/ai-live.test.ts (pnpm test:ai-live; skips each provider without its env key; not in
  the gate).
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] All three adapters pass the same contract suite.
- [ ] The key is never in a URL, a log line or an error message; requests go only to the fixed
      hosts.
- [ ] A slow provider is cut off at 10 s and reported `unavailable`.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2908
    scenario: Request shape per provider
    given: a recording fetch stub answering 200
    when: checkKey({ apiKey: 'KEY-SENTINEL-1234567890', model: 'm/x:1' }) on each adapter
    then: one GET to https://api.anthropic.com/v1/models/m%2Fx%3A1 with x-api-key and anthropic-version; https://api.openai.com/v1/models/m%2Fx%3A1 with Authorization Bearer; https://generativelanguage.googleapis.com/v1beta/models/m%2Fx%3A1 with x-goog-api-key; no URL contains the key; redirect is 'error'
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2909
    scenario: Status mapping (contract suite, each adapter)
    given: the stub answering each status
    when: checkKey
    then: mapped status
    test_data:
      input: [200, 404, 401, 403, 429, 500, 503, 400, "network error", "redirect error"]
      expected: [connected, model_not_found, key_refused, key_refused, rate_limited, unavailable, unavailable, unavailable, unavailable, unavailable]
  - id: TC-U-2910
    scenario: Time-out
    given: a stub that never answers, fake timers
    when: checkKey and 10 s pass
    then: unavailable; the stub saw an aborted signal
    test_data:
      input: hanging fetch
      expected: unavailable at 10,000 ms
  - id: TC-U-2911
    scenario: Nothing secret in logs
    given: a captured log stream, stub answering 401 with body "invalid x-api-key KEY-SENTINEL-1234567890"
    when: checkKey
    then: one log line with provider, status class 4xx and duration; no line contains KEY-SENTINEL or the body text
    test_data:
      input: as given
      expected: sentinel absent
  - id: TC-U-2912
    scenario: Fake adapter
    given: the fake
    when: checkKey with keys ending -ok, -nomodel, -fail, -limit, -down
    then: connected, model_not_found, key_refused, rate_limited, unavailable; no fetch
    test_data:
      input: as given
      expected: as given
```

**Notes** — Run the live smoke check once with real keys before review and note the result (or "not run: no key") in the task report.

### T-004 — Migration and AI connections API

```yaml
- title: Migration and AI connections API
- description: >
  Add supabase/migrations/<ts>_ai_connections.sql and src/db/schema/ai-connections.ts per
  design.md Data Model (drift test). Add modules/ai-connections (routes -> service ->
  repository, check-limiter.ts) serving GET /ai/connections, PUT /ai/connections/{provider},
  POST /ai/connections/{provider}/check, PUT /ai/active, DELETE /ai/connections/{provider}
  per design.md API Contracts and Check flow: seal with the AAD, upsert, first connection
  active, check outside the transaction then save status and time, keep the key on a
  model-only change (re-check the model), 400 api_key_required, 404, 429 too_many_checks with
  Retry-After (10 checks per user per rolling minute, saves and re-checks both count), 503
  ai_unavailable and { available: false } without a secret, 500 ai_key_unreadable when a key
  cannot be opened. Export getActiveConnection(deps, userId). AppDeps.aiProviders defaults to
  aiProvidersFor(config, fetch). lib/logger.ts adds apiKey, ciphertext, nonce to SECRET_KEYS.
  OpenAPI with bearerAuth. scripts/e2e-servers.mjs sets a fixed test AI_KEY_SECRET and
  AI_PROVIDERS=fake for both E2E API servers. Coverage for src/modules/ai-connections/ at 85 %.
- agent: software-engineer-backend
- depends_on: [T-001, T-002, T-003]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every route answers as in design.md; no response, problem body or log line holds a key.
- [ ] The stored row holds ciphertext, nonce and hint only; a row copied to another user or
      provider does not open.
- [ ] Removing the active connection leaves none active.
- [ ] `getActiveConnection` returns the decrypted key for the active row, or `null`.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-A-2900
    scenario: First save connects and activates
    given: investor A with no connections, fake providers
    when: PUT /ai/connections/anthropic { apiKey: 'sk-ant-test-0000000000-ok', model: 'claude-sonnet-5-5' }
    then: 200 { provider: 'anthropic', model, keyHint: '0-ok', active: true, check: { status: 'connected', checkedAt } }; response text has no 'sk-ant-test'
    test_data:
      input: as given
      expected: "active true, status connected"
  - id: TC-A-2901
    scenario: Stored row is encrypted
    given: TC-A-2900 done
    when: select the row through SQL
    then: key_ciphertext does not contain the key bytes; key_nonce 12 bytes; key_hint is the last four; opening with the test secret and AAD gives the key
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2902
    scenario: Save is kept when the check fails
    given: no openai connection
    when: PUT /ai/connections/openai with a key ending -fail; then -down
    then: 200 with check.status key_refused; then unavailable; the row exists; active stays anthropic
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2903
    scenario: Model-only change keeps the key
    given: an anthropic connection
    when: PUT { model: 'claude-opus-5-5' } (no apiKey); and PUT on gemini with no apiKey and no saved row
    then: 200 with the new model, same keyHint, a fresh check; 400 api_key_required
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2904
    scenario: Active switch and removal
    given: anthropic (active) and openai saved
    when: PUT /ai/active { provider: 'openai' }; DELETE /ai/connections/openai; DELETE again; PUT /ai/active { provider: 'gemini' }
    then: openai active only; 204 and no connection active; 204; 404 not_found
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2905
    scenario: Check limiter
    given: one investor, clock steered
    when: 10 checks (saves or POST .../check) in 30 s, then an 11th; then 61 s after the first
    then: 10 x 200, then 429 too_many_checks with Retry-After; then 200; another investor is not limited
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2906
    scenario: Privacy between investors
    given: A has anthropic; B has none
    when: B GETs /ai/connections, POSTs /ai/connections/anthropic/check, PUTs /ai/active anthropic
    then: empty list; 404; 404
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2907
    scenario: No secret on the server
    given: the app built with aiKeySecret undefined
    when: GET /ai/connections; PUT /ai/connections/anthropic
    then: 200 { available: false, connections: [] }; 503 ai_unavailable
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2908
    scenario: Wrong secret makes the key unreadable
    given: a row sealed under secret S1, app running with S2
    when: POST /ai/connections/anthropic/check; getActiveConnection
    then: 500 ai_key_unreadable with no detail; getActiveConnection throws the same coded error
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2909
    scenario: getActiveConnection
    given: anthropic active with key K; another investor with none
    when: getActiveConnection(deps, A); (deps, B)
    then: { provider: 'anthropic', model, apiKey: K }; null
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2910
    scenario: Nothing secret in logs or problems
    given: captured logs, key KEY-SENTINEL-abcdefghij-ok
    when: save, check, a 400 with apiKey "bad key", remove
    then: no log line contains KEY-SENTINEL or "bad key"; the 400 body names the path apiKey but not the value
    test_data:
      input: sentinel
      expected: absent
  - id: TC-A-2911
    scenario: Database rules
    given: SQL as the owner role
    when: insert two active rows for one user; a provider 'azure'; check_status set with checked_at null; nonce of 8 bytes
    then: unique violation; three check violations
    test_data:
      input: as given
      expected: as given
```

### T-005 — Web: Settings › AI page and dialogs

```yaml
- title: Web: Settings › AI page and dialogs
- description: >
  Per ux-design.md (every screen) and design.md Web: /settings (redirect) and /settings/ai
  (aiSettingsRoute(api), lazy; loader GET /ai/connections; action intents save | check |
  activate | remove with JSON bodies, AiActionResult per intent), crumb "Settings › AI". In
  features/ai-providers/: the page (notice, no-active line, unavailable, loading, load error),
  ProviderCard (dl, status badge with icon colour and time, needs-attention line, Active badge
  or Use this provider, Test connection, Change, Remove, busy states with aria-disabled),
  ConnectDialog (key with Show toggle, hint and provider link, ModelPicker with curated
  models and Other model id, Save and check / Checking…, problems; key cleared from state on
  send and on close; validation with AiConnectionPut), RemoveConnectionDialog, aria-live
  announcements, focus rules. nav-user.tsx: Settings item (SettingsIcon) after Account.
  Catalogue ai (en, th) and common:settings.
- agent: react-vite-developer
- depends_on: [T-001, T-004]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every state of ux-design.md renders, in English and Thai, from 360 px.
- [ ] The key typed in the dialog is never present in the DOM, component state, address or
      storage after the request is sent or the dialog closes.
- [ ] Focus and announcements follow ux-design.md after each action.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2913
    scenario: Cards for each state
    given: StubApi GET /ai/connections -> anthropic active connected, openai key_refused, no gemini
    when: render /settings/ai
    then: three sections in order; Claude has Active badge, "Connected" and "•••• 1a2b"; OpenAI shows "Key refused", "Needs attention" and Use this provider; Gemini shows Not connected and Connect
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2914
    scenario: Connect sends once and forgets the key
    given: Gemini not connected
    when: Connect, type key "AIza-test-0000000000-ok", keep the default model, Save and check
    then: one PUT /ai/connections/gemini { apiKey, model: <gemini default> }; button "Checking…" with aria-disabled; after the answer the dialog closes, the card shows the result, toast; the key text is not in document.body nor in sessionStorage/localStorage
    test_data:
      input: as given
      expected: one PUT
  - id: TC-U-2915
    scenario: Validation before sending
    given: the Connect dialog
    when: Save with an empty key; with "abc def ghijklmnopqrstu"; with Other model id "has space"
    then: no request; problems at the key ("Enter your API key", "The key cannot contain spaces") and at the model id
    test_data:
      input: as given
      expected: no PUT
  - id: TC-U-2916
    scenario: Change keeps the key when left empty
    given: anthropic connected
    when: Change, pick Claude Opus 5.5, leave the key empty, Save and check
    then: PUT body { model: 'claude-opus-5-5' } without apiKey; hint "Leave empty to keep the saved key •••• 1a2b" shown
    test_data:
      input: as given
      expected: no apiKey key in the body
  - id: TC-U-2917
    scenario: Test connection, rate limit and focus
    given: anthropic connected
    when: Test connection; then the API answers 429 too_many_checks Retry-After 20
    then: POST .../check; focus stays on Test connection; announcement "Claude · Anthropic: Connected"; then "Too many checks. Try again in 20 seconds."
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2918
    scenario: Active and remove
    given: anthropic active, openai saved
    when: Use this provider on OpenAI; Remove on OpenAI and confirm
    then: PUT /ai/active { provider: 'openai' }, focus on the OpenAI h2; DELETE, card Not connected, focus on its Connect, the no-active line appears
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2919
    scenario: Unavailable and account menu
    given: GET /ai/connections -> { available: false, connections: [] }
    when: render /settings/ai; open the account menu
    then: "AI setup is not available on this server." and no cards; the menu has Settings after Account linking to /settings/ai
    test_data:
      input: as given
      expected: as given
```

### T-006 — Design test cases — AI Providers

```yaml
- title: Design test cases — AI Providers
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases for every FR
  and NFR of requirements.md: domain boundaries (key, model id, providers), secret box and
  config, adapter contract per provider (status mapping, headers, time-out, redirect, hosts),
  API (happy, errors, auth, privacy, limiter, unavailable, unreadable key, logs, getActiveConnection),
  database (checks, partial unique index, RLS, Data API refusal), web component (cards, dialogs,
  key hygiene, focus, Thai), and E2E with fake providers (flows, keyboard, axe on AI_STATES x
  light, dark, Thai light, Thai dark, 360 px, no key in network responses or storage, no request
  to a provider host from the browser). Steps 0-4. Ids TC-U/A/C/E-29xx from 2920 for cases not
  already in this plan. Output docs/features/ai-providers/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] Every FR and NFR maps to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements and design.

### T-007 — Automate tests — AI Providers

```yaml
- title: Automate tests — AI Providers
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases of T-006 into runnable
  tests: domain ai-providers.test.ts; API lib/secret-box.test.ts, config tests,
  integrations/ai/*.contract.test.ts, modules/ai-connections/ai-connections.{routes,cases,
  privacy,logging,supabase}.test.ts; scripts/ai-connections-integration.test.ts (RLS, Data API
  refusal, migration); web features/ai-providers/*-cases.test.tsx; E2E
  e2e/ai-{providers,privacy,a11y,responsive,keyboard}.spec.ts with e2e/lib/ai.ts (AI_STATES,
  apiAs helpers aiConnections, saveAiConnection, checkAi, setActiveAi, removeAi). Add the
  quick-map entry, pnpm test:report:ai (scripts/ai-providers-report.mjs), the CLAUDE.md notes,
  and test-report.md. Run the full Investhesis gate.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] All TC-* from T-006 automated and passing (known findings pinned with `test.fail` and a
      finding id, listed in the report)
- [ ] Coverage: `src/modules/ai-connections/` and `src/integrations/ai/` at or above 85 %;
      `src/features/` stays at or above 70 %; domain at or above 95 %
- [ ] Test report produced with pass/fail per TC-id (`docs/features/ai-providers/v1.0/test-report.md`)
- [ ] Full Investhesis gate green on HEAD

**Notes** — Report "T-007 done" with the full test report when all TCs pass.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
