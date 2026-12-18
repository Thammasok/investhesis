---
version: 1.0
status: active
date: 2026-12-18
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Exchange Rates

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every task follows `.claude/rules/test-gate.md`: develop it (TDD,
`pnpm test:quick` along the way), run the **task gate** (steps 1-6 of the Investhesis gate plus
`pnpm test:quick` for the E2E specs the change selects, or the whole `pnpm test:e2e` when it prints
`shared code changed`), commit, record the gate result and a `friction:` line, and move the task to
`review`. [T-008](#t-008--automate-tests--exchange-rates) owns the feature gate.

**Test ids.** This slice uses the 3400 range:

- `TC-U-34xx` for the task contracts below;
- `TC-A-34xx`, `TC-C-34xx` and `TC-E-34xx` from [T-004](#t-004--design-test-cases--exchange-rates),
  which ends with a table mapping every `TC-U` below to the ids that automate it.

Every test title starts with its id.

**Dataset FX-A** (from portfolio-overview's OV-A, so its figures are known):

| Portfolio | Currency | Held | Cost | Cash |
|---|---|---|---|---|
| Dime | USD | ADBE 10 @ 500 | $5,000.00 | USD 100 |
| Main | USD | ADBE 5 @ 518, AAPL 2 @ 200 | $2,990.00 | THB 10,000 |
| Dime THB | THB | PTT 1,000 @ 34.5 | ฿34,500.00 | THB 5,500 |

| Rate in use | Display | Invested | Cash | Total |
|---|---|---|---|---|
| 35 | THB | ฿314,150.00 | ฿19,000.00 | ฿333,150.00 |
| 35 | USD | $8,975.71 | $542.86 | $9,518.57 |
| none | THB | ฿34,500.00 (USD left out) | ฿15,500.00 | ฿50,000.00 |
| none | USD | $7,990.00 (THB left out) | $100.00 | $8,090.00 |

Daily rate fixtures: `{ rate: '32.415000', rateDate: '2026-12-17' }` (fresh on 2026-12-18) and
`{ rate: '32.415000', rateDate: '2026-12-13' }` (stale on 2026-12-18). The investor's own rate:
`'36.250000'`, saved `2026-11-23T08:00:00Z`.

### Changed behaviour

A search of `apps/`, `packages/`, `e2e/` and `scripts/` for what this slice changes. Each test keeps
its id and its assertion unless named here.

- **`GET /settings` body** gains `rateSource`, `dailyRate`, `displayCurrency` (T-002). Tests that
  compare the whole body add the three keys: `apps/api/src/modules/settings/settings.routes.test.ts`,
  `settings.language*.test.ts`, `settings.theme*.test.ts`. The web stub `DEFAULT_SETTINGS`
  (`apps/web/src/test/stub-api.ts`) gains `rateSource: 'manual', dailyRate: null,
  displayCurrency: 'THB'`, so every web test that stubs `usdThbRate` keeps its result (T-005).
  Settings literals that do not spread `DEFAULT_SETTINGS` fail `pnpm typecheck` and get the same three keys.
- **`PATCH usdThbRate` means `manual`** ([ADR-004](design.md#key-decisions), T-002). The 167 lines in
  `e2e/` and `scripts/` that set a rate keep their meaning; no seed changes.
- **Rate users read `rateInUse(settings)`** (T-005): `concentration-model.ts`, `chains-model.ts`
  and `views/chains.tsx`, `views/portfolios.tsx`, `views/portfolio-detail.tsx`,
  `features/stock-filters/page-data.ts` (type), `overview-model.ts`, `portfolios-model.ts`,
  `portfolio-ring-model.ts`. With the stub above their tests are unchanged.
- **`Backup` = `BackupV13`** (T-002): the exports tests that assert `formatVersion: 12`
  (portfolio-cash `BackupV12` cases in `apps/api/src/modules/exports/`, domain `export` tests of the
  alias), `e2e/lib/backup-diff.ts` (settings keys) and `audit-states.spec.ts` (compares
  before/after; unchanged logic). There is no backup import, so older versions only need to keep
  parsing with their own schema.
- **`FX_SOURCE`** (T-003): `apps/api/test/env.ts` `baseEnv` and the E2E supabase pair
  (`scripts/e2e-servers.mjs`) run with `off`, so every existing test sees "daily, no rate yet",
  which converts nothing, like today's "no rate". The E2E **mock pair** runs `fake` (35.000000): the
  four mock-pair specs `auth-mock-mode`, `hc-holdings`, `i18n-switch` and `sl-resilience` are
  checked; any that shows a value figure sets the mock user to `rateSource: 'manual'` in its seed.
- **Entry chunk budget** 136,500 → 137,500 B (owner decision 2026-12-18, T-006): TC-C-1142,
  TC-C-1341, TC-C-3170 read the budget; the constant changes, the assertions stay.
- **Mixed-currency headers** (T-007): with THB display every text is identical
  ([ADR-009](design.md#key-decisions)); keys gain a `{{currency}}` or `{{symbol}}` value, so the
  catalogue tests and the English-leak allowlists (`THB`, `USD`, `Frankfurter`) change, and no
  E2E text assertion does.
- **Drizzle drift test and DB exposure checks** (T-002): `app.fx_rates` joins the table lists
  (RLS on, no grant to `anon` / `authenticated`).
- **Outbound host fence** (`apps/api/src/integrations/ai/hosts.fence.test.ts`, T-003):
  `api.frankfurter.dev` allowed only under `integrations/fx/`.

## Summary

- **Total tasks** — 8
- **Estimated effort** — 6.5 days
- **Critical path** — [T-001](#t-001--domain-rate-in-use-two-way-conversion-settings-and-backup-v13) → [T-002](#t-002--fx-rates-table-and-settings-api) → [T-005](#t-005--rate-in-use-on-every-page-and-the-rate-source-dialog) → [T-007](#t-007--figures-in-the-display-currency) → [T-008](#t-008--automate-tests--exchange-rates)

## Tasks

### T-001 — Domain: rate in use, two-way conversion, settings and backup v13

```yaml
- title: Domain — rate in use, two-way conversion, settings and backup v13
- description: >
  In packages/domain add src/fx.ts (RATE_SOURCES, DISPLAY_CURRENCIES, parseFxRate, isRateStale,
  bangkokToday, rateInUse) per design.md §Components; give valueAtCost, groupConcentration and
  groupChains an optional display ('THB' default) with the scale-14 two-way conversion of ADR-008;
  add rateSource and displayCurrency to SettingsPatch; add BackupV13 and point Backup at it.
  Erasable TypeScript, BigInt only, no clock read (callers pass today). Update
  docs/overview/code-map/domain.md.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `rateInUse` returns the daily rate, the own rate or a reason, per [FR-009](requirements.md#fr-009)
- [ ] `valueAtCost` with no `display` gives the same result as before for every existing test
- [ ] With rate 35, the THB/USD weights of FX-A are equal at one decimal ([FR-018](requirements.md#fr-018))
- [ ] `SettingsPatch` rejects an unknown `rateSource` or `displayCurrency` with the key as the path
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at 95 % lines or more

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3400
    scenario: parseFxRate rounds half up to 6 places and keeps the 1..1,000 range
    given: parseFxRate
    when: called with each input
    then: the decimal string, or null
    test_data:
      input: [32.415, 32.4150005, "32.415", 1, 1000, 0.99, 1000.000001, 0, -5, NaN, 1e21, "abc"]
      expected: ["32.415000", "32.415001", "32.415000", "1.000000", "1000.000000", null, null, null, null, null, null, null]
  - id: TC-U-3401
    scenario: stale only after more than 4 days
    given: today 2026-12-18
    when: isRateStale(rateDate, today)
    then: boolean
    test_data:
      input: ["2026-12-17", "2026-12-14", "2026-12-13", "2026-12-18"]
      expected: [false, false, true, false]
  - id: TC-U-3402
    scenario: Bangkok day turns at 17:00 UTC
    given: bangkokToday(now)
    when: called with instants either side of midnight in Bangkok
    then: the Bangkok date
    test_data:
      input: ["2026-12-17T16:59:59Z", "2026-12-17T17:00:00Z"]
      expected: ["2026-12-17", "2026-12-18"]
  - id: TC-U-3403
    scenario: rate in use for each source
    given: dailyRate {rate 32.415000, rateDate 2026-12-17, stale false}, own rate 36.250000 saved 2026-11-23T08:00:00Z
    when: rateInUse with rateSource daily, manual; then daily with dailyRate null; then manual with usdThbRate null
    then: daily 32.415000 (date 2026-12-17, stale false); manual 36.250000 (date 2026-11-23T08:00:00Z); { rate null, reason no-daily }; { rate null, reason no-own }
    test_data:
      input: see given
      expected: see then
  - id: TC-U-3404
    scenario: valueAtCost in USD display
    given: rate 35.000000
    when: valueAtCost(holding, { usdThbRate, display 'USD' })
    then: USD holding taken as is, THB holding divided by the rate, both at scale 14
    test_data:
      input: [{currency USD, shares 10, cost 500}, {currency THB, shares 1000, cost 34.5}]
      expected: ["5000.00 at scale 14 (5000 × 10^14)", "985.71428571428571 → formats as 985.71"]
  - id: TC-U-3405
    scenario: needs-rate follows the display currency
    given: no rate
    when: valueAtCost in THB and in USD for a USD and a THB holding
    then: THB display — USD needs-rate, THB has a value; USD display — THB needs-rate, USD has a value
    test_data:
      input: [USD 10 @ 500, THB 1000 @ 34.5]
      expected: THB [needs-rate, 34,500]; USD [5,000, needs-rate]
  - id: TC-U-3406
    scenario: weights equal in either display
    given: ADBE USD 10 @ 500 and PTT THB 1000 @ 34.5, rate 35, lens Market
    when: groupConcentration with display THB and with display USD
    then: the same group weights and flags
    test_data:
      input: threshold 40
      expected: US 83.5 %, TH 16.5 % in both; US flagged in both
  - id: TC-U-3407
    scenario: SettingsPatch accepts the new keys and rejects bad values
    given: SettingsPatch
    when: parsing each body
    then: success or an issue at the key
    test_data:
      input: [{rateSource daily}, {displayCurrency USD}, {rateSource auto}, {displayCurrency EUR}, {displayCurrency null}]
      expected: [ok, ok, fail at rateSource, fail at displayCurrency, fail at displayCurrency]
  - id: TC-U-3408
    scenario: BackupV13 shape
    given: a V12 backup body with formatVersion 13 and settings rateSource daily, displayCurrency USD
    when: BackupV13.safeParse, then the same with formatVersion 12, then without displayCurrency
    then: success; fail at formatVersion; fail at settings.displayCurrency; Backup === BackupV13
    test_data:
      input: see given
      expected: see then
```

**Notes** — `display` defaults to `THB`, so no existing caller changes in this task; T-005 and
T-007 pass it. The division in TC-U-3404 rounds half up at scale 14.

### T-002 — Fx rates table and settings API

```yaml
- title: Fx rates table and settings API
- description: >
  Migration supabase/migrations/20261218000000_exchange_rates.sql (app.fx_rates; rate_source and
  display_currency on app.user_settings) per design.md §Data Model; Drizzle typings
  src/db/schema/fx-rates.ts and the two columns; modules/fx/fx-rates.repository.ts (insertRate on
  conflict do nothing, latestRate, latestFetchedAt); GET /settings adds rateSource, displayCurrency
  and dailyRate (latest row of the configured source, stale from AppDeps.now, null with FX_SOURCE
  off); PATCH /settings takes the two keys and applies the ADR-004 rule; AppDeps.fxRates is the test
  seam. Export: GET /exports/backup.json writes BackupV13. Add app.fx_rates to the drift test and the
  DB exposure checks. Read FX_SOURCE here only as far as "which source rows to read" (the
  config key itself lands in this task with values frankfurter | fake | off; T-003 adds the job).
  Update docs/overview/code-map/api.md (Holdings and settings, Data model, Exports).
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; existing settings rows read `rateSource: 'daily'`, `displayCurrency: 'THB'` and keep `usdThbRate`
- [ ] `GET /settings` matches the contract in [design.md](design.md#get-settings) for every state
- [ ] A PATCH that sets `usdThbRate` without `rateSource` stores `manual`; with `rateSource: 'daily'` it stores `daily` and the rate
- [ ] One investor's PATCH never changes another investor's settings; `app.fx_rates` has no grant to `anon` / `authenticated`
- [ ] The backup is `formatVersion: 13` with both keys

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3410
    scenario: settings defaults with no row and FX_SOURCE off
    given: a new user, FX_SOURCE off
    when: GET /settings
    then: rateSource daily, displayCurrency THB, dailyRate null, usdThbRate null
    test_data:
      input: new user
      expected: '{ "rateSource": "daily", "displayCurrency": "THB", "dailyRate": null, ... }'
  - id: TC-U-3411
    scenario: daily rate read and stale from the injected clock
    given: AppDeps.fxRates returns {rate 32.415000, rateDate 2026-12-13, source fake}, now 2026-12-18T03:00:00Z
    when: GET /settings
    then: dailyRate with stale true; with rateDate 2026-12-17 stale false
    test_data:
      input: two rate dates
      expected: [stale true, stale false]
  - id: TC-U-3412
    scenario: PATCH usdThbRate alone implies manual (ADR-004)
    given: a user on daily
    when: PATCH { usdThbRate "36.25" }, then PATCH { rateSource "daily" }, then PATCH { usdThbRate null }
    then: manual with 36.250000; daily with 36.250000 kept; daily with null
    test_data:
      input: three PATCH bodies
      expected: see then
  - id: TC-U-3413
    scenario: bad values and unknown keys
    given: PATCH /settings
    when: '{ rateSource: "auto" }, { displayCurrency: "EUR" }, { fxRate: "1" }'
    then: 400 with the key as the path; nothing written
    test_data:
      input: three bodies
      expected: 400 rateSource, 400 displayCurrency, 400 fxRate
  - id: TC-U-3414
    scenario: insertRate is idempotent per rate date and source
    given: an empty fx_rates in a rolled-back transaction
    when: insertRate twice for (fake, USD, THB, 2026-12-17) with 32.415000 then 33.000000, then (frankfurter, …, 2026-12-17) 31.000000
    then: latestRate(fake) is 32.415000; latestRate(frankfurter) is 31.000000; two rows
    test_data:
      input: three inserts
      expected: see then
  - id: TC-U-3415
    scenario: users are isolated
    given: users A and B
    when: A patches displayCurrency USD and rateSource manual
    then: B still reads THB and daily
    test_data:
      input: two users
      expected: B unchanged
  - id: TC-U-3416
    scenario: migration keeps existing rates and moves everyone to daily
    given: a settings row with usd_thb_rate 36.25 before the migration
    when: db:reset with the migration
    then: rate_source daily, display_currency THB, usd_thb_rate 36.250000
    test_data:
      input: seeded row
      expected: see then
  - id: TC-U-3417
    scenario: backup v13
    given: a user with rateSource manual, displayCurrency USD
    when: GET /exports/backup.json
    then: formatVersion 13, settings.rateSource manual, settings.displayCurrency USD, no fx rates
    test_data:
      input: that user
      expected: see then
```

**Notes** — the job is not in this task; rows come from the seam or direct inserts in a rolled-back
transaction, never committed to the shared table (other test files read it).

### T-003 — Frankfurter adapter, fake and the daily sync job

```yaml
- title: Frankfurter adapter, fake and the daily sync job
- description: >
  apps/api/src/integrations/fx/ (port, frankfurter.adapter.ts, fake.adapter.ts, shared contract
  suite, fxSourceFor(config)) and src/jobs/fx-sync.ts per design.md §Components and ADR-001/003;
  config FX_SOURCE (fake refused in production), FX_FAKE_RATE, FX_SYNC_AT; start after listen in
  main.ts, stop in lifecycle/shutdown.ts. baseEnv FX_SOURCE=off; scripts/e2e-servers.mjs: supabase
  pair off, mock pair fake. Extend the outbound host fence. Log "fx sync ok/failed" with rate
  date, source and attempt only. Check the four mock-pair specs (Changed behaviour) and set the
  mock user to manual where a value figure is shown. Update api.md and CLAUDE.md (apps/api
  section: FX env keys).
- agent: software-engineer-backend
- depends_on: [T-002]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] No test reaches the network; the contract suite runs against the adapter (stubbed `fetch`) and the fake
- [ ] The job runs at the next 06:00 Asia/Bangkok, at start-up when due, and retries hourly at most 6 times
- [ ] A failing or hanging source never delays `listen`, `/ready` or a request; shutdown stops the timer and aborts the fetch
- [ ] `FX_SOURCE=fake` with `NODE_ENV=production` fails config load
- [ ] The request carries no user data; logs carry no user id or amount

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3420
    scenario: adapter asks for exactly one pair from ECB
    given: a stubbed fetch answering 200 {"date":"2026-12-17","base":"USD","quote":"THB","rate":32.415}
    when: latest({ base USD, quote THB })
    then: one GET to https://api.frankfurter.dev/v2/rate/USD/THB?providers=ECB with no auth, cookie or user header; result { rateDate 2026-12-17, rate 32.415000 }
    test_data:
      input: that body
      expected: see then
  - id: TC-U-3421
    scenario: adapter rejects bad answers
    given: stubbed answers
    when: latest
    then: FxSourceError for each
    test_data:
      input: [500, 200 base EUR, 200 quote USD, 200 rate 0, 200 rate "x", 200 date "17/12/2026", 200 not JSON, a fetch that never answers (10 s timeout, fake timers)]
      expected: FxSourceError ×8
  - id: TC-U-3422
    scenario: next slot at 06:00 Bangkok
    given: FX_SYNC_AT 06:00
    when: nextRun(now)
    then: the next 23:00 UTC
    test_data:
      input: ["2026-12-17T22:59:00Z", "2026-12-17T23:00:00Z", "2026-12-17T23:00:01Z"]
      expected: ["2026-12-17T23:00:00Z", "2026-12-17T23:00:00Z", "2026-12-18T23:00:00Z"]
  - id: TC-U-3423
    scenario: start-up catch-up
    given: injected clock 2026-12-17T23:30:00Z
    when: startFxSync with (a) no rows, (b) latest fetched_at 2026-12-16T23:00:05Z, (c) latest fetched_at 2026-12-17T23:00:05Z
    then: (a) fetch now, (b) fetch now, (c) no fetch until 2026-12-18T23:00:00Z
    test_data:
      input: three states
      expected: see then
  - id: TC-U-3424
    scenario: retries after a failure
    given: a source that fails 7 times then succeeds
    when: the 06:00 run and fake timers advance hour by hour
    then: 1 run + 6 retries that day, then nothing until the next slot; the last stored rate stays
    test_data:
      input: failures 7
      expected: 7 calls on day 1, insert on the next slot's success
  - id: TC-U-3425
    scenario: a same-date answer stores nothing
    given: rate for 2026-12-17 already stored
    when: the job fetches 2026-12-17 again with another rate
    then: no change; log "fx sync ok" with stored false
    test_data:
      input: 33.000000 for 2026-12-17
      expected: latest still 32.415000
  - id: TC-U-3426
    scenario: config
    given: loadConfig
    when: FX_SOURCE fake with NODE_ENV production; FX_SOURCE bogus; FX_SYNC_AT 25:00; nothing set
    then: error; error; error; frankfurter, 06:00, fake rate 35.000000
    test_data:
      input: four envs
      expected: see then
  - id: TC-U-3427
    scenario: shutdown and start-up are never blocked
    given: a source that hangs
    when: buildApp + listen, GET /ready, then shutdown
    then: /ready answers at once; shutdown completes within 1 s with the fetch aborted
    test_data:
      input: hanging source
      expected: see then
  - id: TC-U-3428
    scenario: logs carry no user data
    given: a run that fails then succeeds
    when: reading the log lines
    then: only event, source, rateDate, attempt, error code; no userId, no amount field
    test_data:
      input: log stream
      expected: see then
```

**Notes** — Bangkok has no daylight saving, so 06:00 is always 23:00 UTC the day before; no tz
library. Timers are `unref`ed. The contract suite lives in `fx-rate-source.contract.ts` like
`ai-provider.contract.ts`.

### T-004 — Design test cases — Exchange Rates

```yaml
- title: Design test cases — Exchange Rates
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering all
  test levels: domain unit boundaries (rate parsing, staleness, conversion), API (settings
  contract, PATCH rule, isolation, backup v13, the job with an injected clock and fake source,
  integration and exposure checks), frontend component (dialog states, menu row, figures in USD),
  and E2E flows (daily rate on the mock pair, own rate, display currency across pages, a11y states,
  360 px, Thai, timing at OV-BIG and 1,000 stocks). Run Steps 0–4 (SUT definition → business flow
  → field specs → scenarios → test data). Output docs/features/exchange-rates/v1.0/test-cases.md in
  TC-xxx format (ids TC-A-34xx, TC-C-34xx, TC-E-34xx), ending with a table mapping each TC-U-34xx
  of T-001..T-003, T-005..T-007 to the ids that automate it. Keep new E2E tests to 40 or fewer
  (design.md §Capacity); everything else at unit or component level.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules (FR-001..023, NFR-001..009)
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] The daily-rate E2E cases run on the mock pair and are tagged `@serial` ([ADR-006](design.md#key-decisions))
- [ ] A mapping table covers every `TC-U-34xx` of this plan

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-005 — Rate in use on every page and the rate-source dialog

```yaml
- title: Rate in use on every page and the rate-source dialog
- description: >
  Every rate user in apps/web reads rateInUse(settings).rate instead of settings.usdThbRate
  (Changed behaviour list); DEFAULT_SETTINGS gains the three keys. The Concentration settings
  dialog gets the rate-source RadioGroup per ux-design.md §Concentration settings dialog (states
  daily, stale, none, own, own-error; focus rules for Set rate), sending rateSource always and
  usdThbRate only for "My own rate" when it changed. The summary line uses summary.rateDaily /
  rateDailyStale; the "no rate" texts stay. New en/th keys per ux-design.md. Add the dialog states
  to STATES in e2e/lib/states.ts and a quick-map.json entry so test:quick runs hc-a11y. Update
  docs/overview/code-map/web.md (/concentration).
- agent: react-vite-developer
- depends_on: [T-001, T-002]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] With rate source daily and a daily rate, Concentration, Chains, Portfolios and the portfolio page use the daily rate
- [ ] The dialog shows each state of ux-design.md and sends the bodies below
- [ ] Every existing web test passes unchanged (only `DEFAULT_SETTINGS` and typed literals change)
- [ ] axe passes on every new dialog state in light and dark, and at 360 px

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3430
    scenario: pages use the daily rate
    given: settings rateSource daily, dailyRate 35.000000, usdThbRate 36.250000, dataset FX-A
    when: render /portfolios Overview
    then: Total ฿333,150.00 (35, not 36.25)
    test_data:
      input: FX-A
      expected: "฿333,150.00"
  - id: TC-U-3431
    scenario: save Daily rate keeps the own rate
    given: settings manual 36.250000
    when: pick Daily rate, Save
    then: PATCH body { rateSource "daily" } only
    test_data:
      input: pick daily
      expected: '{ "rateSource": "daily" }'
  - id: TC-U-3432
    scenario: save My own rate
    given: settings daily, own rate null
    when: pick My own rate, type 36.25, Save
    then: PATCH body { rateSource "manual", usdThbRate "36.25" }
    test_data:
      input: "36.25"
      expected: '{ "rateSource": "manual", "usdThbRate": "36.25" }'
  - id: TC-U-3433
    scenario: own rate required
    given: settings daily, own rate null
    when: pick My own rate, leave empty, Save
    then: no request; the input is invalid and focused with "Enter a rate, for example 36.25."
    test_data:
      input: ""
      expected: no PATCH; dialog.ownRequired
  - id: TC-U-3434
    scenario: daily states in the dialog
    given: dailyRate fresh, stale, null
    when: open the dialog
    then: "1 USD = 32.415 THB · 17 Dec 2026"; the same with a Stale badge and staleHelp; noDaily text
    test_data:
      input: three settings
      expected: see then
  - id: TC-U-3435
    scenario: own-rate input enabled only when chosen
    given: settings daily, own 36.250000
    when: open the dialog, then pick My own rate
    then: input disabled showing 36.25; then enabled and focusable
    test_data:
      input: picks
      expected: see then
  - id: TC-U-3436
    scenario: Set rate focuses the checked option
    given: no rate in use with daily and with manual
    when: press Set rate
    then: daily — focus on the Daily rate radio; manual — focus on the rate input
    test_data:
      input: two sources
      expected: see then
  - id: TC-U-3437
    scenario: summary line names the source
    given: daily fresh; daily stale; manual
    when: render /concentration
    then: "1 USD = 32.415 THB, daily rate of 17 Dec 2026"; "… of 13 Dec 2026 (stale)"; "1 USD = 36.25 THB, saved 23 Nov 2026"
    test_data:
      input: three settings
      expected: see then
  - id: TC-U-3438
    scenario: Thai texts
    given: language th, daily fresh
    when: open the dialog
    then: "อัตราประจำวัน", "อัตราของฉันเอง", date in Thai format
    test_data:
      input: th
      expected: see then
```

### T-006 — Display currency store and the account menu row

```yaml
- title: Display currency store and the account menu row
- description: >
  apps/web/src/currency/ (store like theme/theme.ts, use-display-currency, save-display-currency
  through AccountSaver with rollback and a Retry toast), createAccountPreferencesSync applies
  displayCurrency from GET /settings, and CurrencyMenuItems in components/currency-switch.tsx after
  ThemeMenuItems in nav-user.tsx, per ux-design.md §Account menu. Raise the entry-chunk budget to
  137,500 B (owner decision 2026-12-18; ADR-010) where TC-C-1142 / TC-C-1341 / TC-C-3170 read it,
  and record the new figure. Add the open account menu with the Currency row to the a11y states and
  quick-map so test:quick runs ut-a11y and i18n-a11y. Update web.md (Light and dark theme section
  or a new "Display currency" section).
- agent: react-vite-developer
- depends_on: [T-002]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The saved choice is applied on sign-in and follows the account to another browser
- [ ] Picking a currency changes the store at once and saves in the background; a failed save rolls back with a toast and Retry
- [ ] Entry chunk ≤ 137,500 B gzip, catalogues ≤ 73,728 B
- [ ] The menu row passes axe in light and dark, in Thai and English

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3440
    scenario: default and sync
    given: GET /settings answers displayCurrency USD
    when: the app area loads
    then: getDisplayCurrency() is USD; with no settings row it is THB
    test_data:
      input: [USD, default]
      expected: [USD, THB]
  - id: TC-U-3441
    scenario: pick USD saves in the background
    given: THB
    when: pick USD in the account menu
    then: store USD before the request ends; PATCH { displayCurrency "USD" }; the menu stays open
    test_data:
      input: pick USD
      expected: one PATCH
  - id: TC-U-3442
    scenario: failed save rolls back
    given: PATCH answers 500
    when: pick USD
    then: back to THB; toast "Couldn't save the currency." with Retry; Retry sends the PATCH again
    test_data:
      input: 500
      expected: THB, toast
  - id: TC-U-3443
    scenario: 401 is the session-ended path
    given: PATCH answers 401
    when: pick USD
    then: no toast (same rule as saveTheme)
    test_data:
      input: 401
      expected: no toast
  - id: TC-U-3444
    scenario: menu row semantics
    given: the open account menu, language en then th
    when: reading roles
    then: a group labelled Currency / สกุลเงิน with menuitemradio "Thai baht (THB)" checked and "US dollar (USD)"
    test_data:
      input: en, th
      expected: see then
```

### T-007 — Figures in the display currency

```yaml
- title: Figures in the display currency
- description: >
  Pass useDisplayCurrency() as display into the Concentration, Chains, Portfolios overview,
  portfolio cards, portfolio ring and portfolio page models (domain display from T-001; overviewOf
  and holdingRows gain display), format money with the display currency, and switch the headers and
  notes named in ux-design.md §Figures in the display currency to {{currency}}/{{symbol}} keys,
  keeping every THB text identical (ADR-009). The "left out" notes get the THB variants. The switch
  must not re-read the page (ADR-007). Add a USD-display state of /portfolios and /concentration
  to the a11y walkers and quick-map entries for ov-a11y, hc-a11y and vc-a11y. Update web.md
  (Portfolio overview model, /concentration, Value chains).
- agent: react-vite-developer
- depends_on: [T-005, T-006]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] FX-A shows the four Total rows of the dataset table for each rate and display
- [ ] Single-currency amounts (trades, holding cost, cash per currency) do not change with the display currency
- [ ] A display switch sends no request but the PATCH, and re-reads no loader
- [ ] THB display texts are character-for-character the same as before (existing E2E text assertions pass)

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3450
    scenario: overview Total in USD
    given: FX-A, rate in use 35, display USD
    when: render the Overview tab
    then: Total $9,518.57, Invested $8,975.71, Cash $542.86
    test_data:
      input: FX-A
      expected: ["$9,518.57", "$8,975.71", "$542.86"]
  - id: TC-U-3451
    scenario: USD with no rate leaves THB out
    given: FX-A, no rate in use, display USD
    when: render the Overview tab
    then: Total $8,090.00 and the note "THB amounts are left out (no USD→THB rate)." with Set rate
    test_data:
      input: FX-A
      expected: "$8,090.00"
  - id: TC-U-3452
    scenario: concentration value header and cells
    given: FX-A holdings, rate 35, lens Market, measure value
    when: display USD
    then: header "Value (USD)"; US $7,990.00; TH $985.71; weights 89.0 % / 11.0 % as in THB
    test_data:
      input: FX-A
      expected: see then
  - id: TC-U-3453
    scenario: single-currency amounts stay
    given: portfolio Main, display USD
    when: open its Stocks and Cash tabs
    then: ADBE cost $2,590.00 as before; THB cash balance ฿10,000.00 (not converted)
    test_data:
      input: Main
      expected: see then
  - id: TC-U-3454
    scenario: switch recomputes without a loader
    given: /portfolios with a spy on the loaders
    when: pick USD in the account menu
    then: figures change; no loader runs; one PATCH /settings
    test_data:
      input: switch
      expected: 0 loader calls
  - id: TC-U-3455
    scenario: THB texts unchanged
    given: display THB
    when: render each header and note key changed in this task
    then: the same English and Thai strings as on main (snapshot of the old texts)
    test_data:
      input: keys
      expected: identical strings
  - id: TC-U-3456
    scenario: chains value in USD
    given: 200-stock chains fixture, rate 36.5, display USD
    when: render /chains
    then: chain values in $; same order of chains and lanes as in THB
    test_data:
      input: fixture
      expected: same order
```

### T-008 — Automate tests — Exchange Rates

```yaml
- title: Automate tests — Exchange Rates
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-004 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E): the
  daily-rate E2E spec on the mock pair (@serial), own-rate and display-currency flows, a11y and
  360 px states, Thai, and the final timing specs at OV-BIG and 1,000 stocks (NFR-003) with the
  quiet-CPU wait. Add pnpm test:report:fx (scripts/fx-report.mjs) and
  docs/features/exchange-rates/v1.0/test-report.md, and a "Exchange rates tests" section in
  docs/overview/code-map/tests.md. This is the last task of the plan and it owns the feature gate:
  its gate is the full suite (all 7 steps, the whole E2E run with final) on HEAD, not the task
  gate. Then update performance-baseline.md (settings read, sync job row, switch timings, entry
  chunk), write retrospective.md and add its actions to docs/overview/retrospectives.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-004 automated and passing
- [ ] Coverage: domain ≥ 95 %, API `src/modules/{settings,fx}` and `src/integrations/fx` ≥ 85 %, web `src/features/` ≥ 70 %
- [ ] Test report produced with pass/fail per TC-id (`pnpm test:report:fx`)
- [ ] New E2E tests ≤ 40; the E2E run stays under 30 min
- [ ] Full suite green on HEAD, unrelated failures included; the run (sha, numbers) is in the report

**Notes** — Report "T-008 done" with the full test report when all TCs pass. Do not move this task
to `review` while any step of the full suite is red, whoever caused the failure. (AI-R2)

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
