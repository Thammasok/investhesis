---
version: 1.1
status: active
date: 2026-12-14
requires: design.md
---

# Development Plan: AI Providers v1.1 (zero-setup dev secret)

## Summary

- **Total tasks** — 4
- **Estimated effort** — about 1.5 days
- **Critical path** — [T-001](#t-001--dev-secret-generator-and-the-api-dev-command) → [T-004](#t-004--automate-tests--ai-providers-v11)

Test ids use `TC-U/A/C/E-30xx`. There is no UX phase (no screen changes) and no `ai-engineer`
eval task (no prompt is sent to a model, as in v1.0). There is no discovery task either: the
pieces are known (`scripts/db-keys.mjs` is the model for the generator, `scripts/lib/` holds pure
script logic tested by the e2e-lib suite, and `apps/api/src/main.ts` holds the start-up warning).

**E2E servers go through the generator.** `scripts/e2e-servers.mjs` starts both APIs with
`pnpm --filter @investhesis/api dev` and passes `AI_KEY_SECRET` in the environment. With this plan
the generator runs there too, sees the shell value and makes no file ([FR-103](requirements.md#fr-103),
[NFR-103](requirements.md#nfr-103)). [TC-A-3012](#t-001--dev-secret-generator-and-the-api-dev-command)
pins this, and the whole E2E run at the feature gate proves it.

## Tasks

### T-001 — Dev secret generator and the API dev command

```yaml
- title: Dev secret generator and the API dev command
- description: >
  Per design.md Components and ADR-101..ADR-104. Add scripts/lib/dev-secret.ts (pure):
  isValidSecret(text) with the same rule as aiKeySecret in apps/api/src/config/env.ts;
  readSecret(fileText) through node:util parseEnv (empty value = unset);
  planDevSecret({ shellValue, envFiles: [{ name, text }], secretFile: { name, text } | null })
  returning { kind: 'use-shell' | 'use-env-file' | 'keep' | 'invalid' | 'create', file?, message };
  secretFileText(bytes) (the two comment lines plus AI_KEY_SECRET=<base64>). Add
  scripts/ai-dev-secret.mjs: export run({ root, env, randomBytes, log }) so tests can point it at a
  temp folder, and call it with the repo root when run directly. It reads the repo-root .env,
  apps/api/.env and apps/api/.env.dev-secrets, and on 'create' writes <target>.<pid>.tmp with mode
  0o600, linkSync to the target, and unlinks the temp in a finally. On EEXIST it re-reads and
  reports 'keep'. It always exits 0 and never prints a value. Change the apps/api "dev" script to
  `node ../../scripts/ai-dev-secret.mjs && node --watch --env-file-if-exists=.env.dev-secrets
  --env-file-if-exists=../../.env --env-file-if-exists=.env src/main.ts`. Add the
  scripts/lib/dev-secret.ts and scripts/ai-dev-secret.mjs paths to e2e/quick-map.json so
  test:quick selects the ai-* specs (they start the API through this command).
- agent: software-engineer-backend
- depends_on: []
- status: review
- size: M
```

#### Acceptance criteria

- [ ] On a checkout with no `AI_KEY_SECRET` anywhere, `pnpm dev:api` makes
      `apps/api/.env.dev-secrets` (mode `0600`) and Settings › AI saves and tests a key
      (checked by hand in mock mode and noted in the task report).
- [ ] Restarting `pnpm dev:api` keeps the same file byte for byte, and a key saved before the
      restart still decrypts.
- [ ] With `AI_KEY_SECRET` in the shell, the repo-root `.env` or `apps/api/.env`, no file is made.
- [ ] An invalid existing file is reported with one line naming the file and the fix; it is not
      changed, and the API still starts (and its AI routes answer 503 or the config error, as in v1.0).
- [ ] No output line, returned message or thrown error holds the secret.
- [ ] `git check-ignore -q apps/api/.env.dev-secrets` succeeds.
- [ ] The start-up cost of the generator is measured once (median of 10 runs) and is under 100 ms
      ([NFR-102](requirements.md#nfr-102)).

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3000
    scenario: isValidSecret agrees with the API's AI_KEY_SECRET rule
    given: the fixture table (32 bytes padded, unpadded, 31 bytes, 33 bytes, URL-safe "-_" alphabet, inner space, empty)
    when: each fixture goes to isValidSecret and to loadConfig({ ...baseEnv, AI_KEY_SECRET })
    then: both accept exactly the same fixtures
    test_data:
      input: "base64(32 x 0x01), same without '=', base64(31 bytes), base64(33 bytes), 'AQ-_...', 'AQ== AQ', ''"
      expected: "true, true, false, false, false, false, false (empty = unset, so loadConfig accepts it as no secret: excluded from the agreement check)"
  - id: TC-U-3001
    scenario: Shell value wins and no file is planned
    given: shellValue is a valid secret; apps/api/.env and .env.dev-secrets absent
    when: planDevSecret runs
    then: kind use-shell
    test_data:
      input: "{ shellValue: VALID, envFiles: [], secretFile: null }"
      expected: "{ kind: 'use-shell' }"
  - id: TC-U-3002
    scenario: A value in apps/api/.env or the repo-root .env wins
    given: apps/api/.env holds AI_KEY_SECRET=VALID (then, separately, only the root .env does)
    when: planDevSecret runs
    then: kind use-env-file naming that file
    test_data:
      input: "envFiles: [{ name: 'apps/api/.env', text: 'AI_KEY_SECRET=VALID' }]"
      expected: "{ kind: 'use-env-file', file: 'apps/api/.env' }"
  - id: TC-U-3003
    scenario: Empty or commented values count as unset
    given: shellValue ''; apps/api/.env has 'AI_KEY_SECRET=' and '# AI_KEY_SECRET=VALID'
    when: planDevSecret runs with no secret file
    then: kind create
    test_data:
      input: "envFiles: [{ name: 'apps/api/.env', text: 'AI_KEY_SECRET=\n# AI_KEY_SECRET=VALID' }]"
      expected: "{ kind: 'create' }"
  - id: TC-U-3004
    scenario: An existing valid file is kept
    given: no shell or .env value; .env.dev-secrets holds a valid secret
    when: planDevSecret runs
    then: kind keep
    test_data:
      input: "secretFile: { text: secretFileText(32 random bytes) }"
      expected: "{ kind: 'keep' }"
  - id: TC-U-3005
    scenario: An existing invalid file is reported, never replaced
    given: .env.dev-secrets is empty / holds 'AI_KEY_SECRET=abc' / holds base64 of 16 bytes
    when: planDevSecret runs
    then: kind invalid; the message names apps/api/.env.dev-secrets and says deleting it makes a new secret and loses saved keys
    test_data:
      input: "'', 'AI_KEY_SECRET=abc', 'AI_KEY_SECRET=' + base64(16 bytes)"
      expected: "{ kind: 'invalid' } three times"
  - id: TC-U-3006
    scenario: No message ever holds a secret
    given: the sentinel secret S = base64(32 bytes of 0xAB) placed in the shell, in each env file and in the secret file in turn
    when: planDevSecret runs for each placement
    then: no returned message contains S or any 8-character slice of it
    test_data:
      input: "S in every source"
      expected: "no match"
  - id: TC-U-3007
    scenario: The file text round-trips
    given: 32 random bytes
    when: secretFileText(bytes) is read back with readSecret
    then: the same base64 comes back, isValidSecret is true, and the two comment lines are present
    test_data:
      input: "Buffer.alloc(32, 7)"
      expected: "AI_KEY_SECRET=BwcH... (44 chars), comment lines start with '#'"
api:
  - id: TC-A-3010
    scenario: run() makes the file once, with mode 0600
    given: a temp root with apps/api/ and no env files
    when: run({ root }) is called twice
    then: the file exists after the first call with mode 0o600 (POSIX), the second call reports keep, and the bytes are unchanged; no *.tmp file is left
    test_data:
      input: "temp root, randomBytes returning 32 x 0x05 then 32 x 0x06"
      expected: "file holds base64(32 x 0x05) after both calls"
  - id: TC-A-3011
    scenario: Two concurrent runs keep one secret
    given: a temp root; the first run's link happens after the second created the file (fake fs hook or two child processes)
    when: both runs finish
    then: one file, holding the first writer's secret; the loser reports keep; no *.tmp left
    test_data:
      input: "two runs with different random bytes"
      expected: "exactly one secret, both exit 0"
  - id: TC-A-3012
    scenario: The E2E servers' environment makes no file
    given: a temp root and env { AI_KEY_SECRET: AI_TEST_SECRET } as scripts/e2e-servers.mjs passes it
    when: run() is called
    then: reports use-shell; apps/api/.env.dev-secrets does not exist
    test_data:
      input: "env.AI_KEY_SECRET = the AI_TEST_SECRET value of e2e-servers.mjs"
      expected: "no file"
  - id: TC-A-3013
    scenario: Node's precedence of the dev command's env files
    given: a temp folder with .env.dev-secrets (AI_KEY_SECRET=A), ../../.env (=B) and .env (=C), and a script printing whether process.env.AI_KEY_SECRET equals A, B or C (the label, never the value)
    when: node runs with the dev command's three --env-file-if-exists flags, with each file removed in turn and once with AI_KEY_SECRET=D in the environment
    then: C, then B, then A as files are removed; D whenever it is set in the environment
    test_data:
      input: "the flag string copied from apps/api/package.json at test time"
      expected: "C / B / A / D"
  - id: TC-A-3014
    scenario: The generated file is git-ignored
    given: the repo
    when: git check-ignore -q apps/api/.env.dev-secrets
    then: exit code 0
    test_data:
      input: "apps/api/.env.dev-secrets"
      expected: "ignored"
```

**Notes** — Unit and API cases live in `scripts/lib/dev-secret.test.ts` and
`scripts/lib/ai-dev-secret.test.ts` (both picked up by `e2e/vitest.config.mts`, which runs in
`pnpm test`). TC-U-3000 imports `loadConfig` from `apps/api/src/config/env.ts` and `baseEnv`
from `apps/api/test/env.ts`; both are plain TypeScript, which Node 24+ and Vitest run as is.
TC-A-3013 must read the flags from `apps/api/package.json` rather than copy them, so a change to
the order fails the test.

### T-002 — Start-up warning and docs

```yaml
- title: Start-up warning and docs
- description: >
  Per design.md ADR-105. Add apps/api/src/config/startup-warnings.ts: startupWarnings(config)
  returns [{ msg, fields }] with the AI warning ("AI_KEY_SECRET is not set: the AI routes answer
  503. Run the API with pnpm dev:api to make a development secret, or set AI_KEY_SECRET.") when
  aiKeySecret is undefined and nodeEnv is not production, and the existing AUTH_MODE=mock warning
  moved from main.ts. main.ts logs each with app.log.warn(fields, msg). Update
  apps/api/.env.example (the dev secret is made by pnpm dev:api in apps/api/.env.dev-secrets; set
  AI_KEY_SECRET by hand in production or to share one database between machines; never delete the
  file while keys are saved) and CLAUDE.md (the apps/api setup line and the AI providers notes).
- agent: software-engineer-backend
- depends_on: []
- status: review
- size: S
```

#### Acceptance criteria

- [ ] `node src/main.ts` without `AI_KEY_SECRET` (development) logs the AI warning once; with it,
      nothing; in production the config error still stops the start as in v1.0.
- [ ] The mock-auth warning text and fields are unchanged.
- [ ] `.env.example` and `CLAUDE.md` describe the generated file, its precedence and the
      production rule.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3020
    scenario: Warning when no secret outside production
    given: config with nodeEnv development (then test) and aiKeySecret undefined
    when: startupWarnings(config)
    then: one entry whose msg starts with "AI_KEY_SECRET is not set"
    test_data:
      input: "{ nodeEnv: 'development', aiKeySecret: undefined, authMode: 'supabase' }"
      expected: "[{ msg: 'AI_KEY_SECRET is not set: ...' }]"
  - id: TC-U-3021
    scenario: No warning with a secret, or in production
    given: aiKeySecret set (development); separately nodeEnv production with a secret
    when: startupWarnings(config)
    then: no AI entry
    test_data:
      input: "{ aiKeySecret: Buffer.alloc(32) }"
      expected: "[]"
  - id: TC-U-3022
    scenario: The mock-auth warning keeps its text and fields
    given: authMode mock with mockUser id U
    when: startupWarnings(config)
    then: an entry { msg: 'AUTH_MODE=mock: every request runs as the env user', fields: { userId: U } }
    test_data:
      input: "{ authMode: 'mock', mockUser: { id: '0192f0a0-0000-7000-8000-000000000001' } }"
      expected: "the v1.0 text and fields"
  - id: TC-U-3023
    scenario: Warnings hold no secret
    given: a config whose aiKeySecret is the sentinel buffer, every other field set
    when: startupWarnings(config) is serialised with JSON.stringify
    then: neither the base64 nor the hex of the sentinel appears
    test_data:
      input: "aiKeySecret: Buffer.alloc(32, 0xab)"
      expected: "no match"
```

### T-003 — Design test cases — AI Providers v1.1

```yaml
- title: Design test cases — AI Providers v1.1
- description: >
  Using the software-tester-design skill, write docs/features/ai-providers/v1.1/test-cases.md:
  SUT (the generator, the dev command's env loading, the start-up warning; the AI routes and page
  are out of the SUT and covered by v1.0), the decision table of the secret sources (shell, root
  .env, apps/api/.env, secret file valid / invalid / missing), boundary values of the secret
  (31, 32, 33 bytes, padding, alphabet), error guessing (read-only folder, file deleted while keys
  are saved -> 500 ai_key_unreadable and the page's "Enter the key again", a leftover .tmp, Windows
  without chmod), and the regression set of v1.0 that must stay green (the ai-* E2E specs through
  the E2E servers). Keep the T-001/T-002 ids and add TC-C/E-30xx where needed.
- agent: software-tester-design
- depends_on: []
- status: review
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented.
- [ ] TC-xxx cases cover every row of the source decision table, the boundaries, the error paths
      and [NFR-101](requirements.md#nfr-101)..[NFR-104](requirements.md#nfr-104).
- [ ] Each TC has Level, Input, Expected Output, Preconditions and Mock needed.

**Notes** — Runs in parallel with T-001 and T-002; depends only on the requirements and design.

### T-004 — Automate tests — AI Providers v1.1

```yaml
- title: Automate tests — AI Providers v1.1
- description: >
  Using the software-tester-automation skill, automate the T-003 cases not already written in
  T-001/T-002. Add one E2E case to e2e/ai-providers.spec.ts only if T-003 asks for one (the E2E
  servers pass their own secret, so a browser test cannot see the generated file; the
  file-deleted case is better proved at API level with two secrets). Add
  scripts/ai-dev-secret-report.mjs and `pnpm test:report:ads` (TC-30xx table from the Vitest JSON
  and report.json, like scripts/ai-providers-report.mjs), and write
  docs/features/ai-providers/v1.1/test-report.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003]
- status: review
- size: S
- friction: TC-E-414 failed at the gate because a responseTime began with the rate sentinel (`7dbb87f`)
- friction: a gate run lost to a laptop that slept on battery (5.3 h, 108 timeouts, no battery warning found in the log), `gate2.log`
- friction: TC-E-902 (Radix select swallowed a click) and TC-E-701 (Add dialog did not open, cause unknown) first failed at the gate, `97d3ac6`
- friction: TC-A-1209 rejected an explicit timeout in the first fix for TC-E-902, so one more full-gate restart (`97d3ac6`)
```

#### Acceptance criteria

- [ ] Every TC of T-003 is automated and passing, or listed in the report with the reason it is
      not automated.
- [ ] The v1.0 ai-* E2E specs and `scripts/ai-connections-integration.test.ts` pass unchanged.
- [ ] No `apps/api/.env.dev-secrets` exists in the work tree after the full gate (unless it was
      there before), and `git status` is clean.
- [ ] Test report produced with pass/fail per TC id.

**Notes** — Report "T-004 done" with the full test report when every TC passes. The feature gate
then adds a one-line note to `docs/overview/performance-baseline.md` (the generator's measured
start-up cost; no pattern changed) and writes `retrospective.md`.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
