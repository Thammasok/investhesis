---
version: 1.0
status: approved
date: 2026-12-18
requires: requirements.md
---

# System Design: Exchange Rates

Builds on [requirements.md](requirements.md). The rate users (Concentration, Chains, portfolio
pages, Portfolios overview) already convert in the browser from `GET /settings`; this design keeps
that shape. The API adds one reference table, one scheduled job and one integration port.
`GET /settings` gains the daily rate, the rate source and the display currency. The domain gains
"rate in use" and two-way conversion, and the web reads the display currency from an app-wide store,
the same way it reads the theme.

## Architecture Overview

```mermaid
flowchart LR
  subgraph API[apps/api]
    JOB[fx-sync job\nsrc/jobs/fx-sync.ts\n06:00 Asia/Bangkok + start-up + hourly retry]
    PORT[FxRateSource port\nintegrations/fx/]
    FR[frankfurter.adapter]
    FAKE[fake.adapter]
    REPO[fx-rates.repository]
    SET[modules/settings\nGET/PATCH /settings]
  end
  DB[(app.fx_rates\napp.user_settings)]
  FX[api.frankfurter.dev\n/v2/rate/USD/THB?providers=ECB]
  JOB --> PORT
  PORT --> FR --> FX
  PORT --> FAKE
  JOB --> REPO --> DB
  SET --> REPO
  SET --> DB
  subgraph WEB[apps/web]
    PREF[account preferences sync\n+ display-currency store]
    MENU[account menu\nCurrency row]
    DLG[Concentration settings dialog\nDaily rate / My own rate]
    PAGES[Concentration, Chains,\nPortfolios, portfolio page]
  end
  DOM[packages/domain\nrateInUse, convertValue,\nSettingsPatch, BackupV13]
  PREF -->|GET /settings| SET
  MENU -->|PATCH displayCurrency| SET
  DLG -->|PATCH rateSource, usdThbRate| SET
  PAGES --> DOM
  PREF --> PAGES
```

The job sends only `USD`, `THB` and `ECB` to Frankfurter ([FR-005](requirements.md#fr-005)). It
acts for no user and writes only `app.fx_rates`.

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/fx.ts` (new) | `RATE_SOURCES` (`daily`, `manual`), `DISPLAY_CURRENCIES` (`THB`, `USD`), `parseFxRate` (number or string → 6-place decimal string, half up, 1..1,000, else `null`, [FR-006](requirements.md#fr-006)), `isRateStale(rateDate, today)` (more than 4 days, [FR-007](requirements.md#fr-007)), `rateInUse(settings)` → `{ rate, kind: 'daily' \| 'manual', date, stale } \| { rate: null, kind, reason: 'no-daily' \| 'no-own' }` ([FR-009](requirements.md#fr-009)), `bangkokToday(now)` |
| `packages/domain/src/concentration.ts` | `valueAtCost(holding, conv)` takes `{ usdThbRate, display = 'THB' }`: same scale (14) in either currency; THB→USD is `shares × cost × 10¹² ÷ rate` (half up). `needs-rate` is returned for the holding currency that differs from `display` when there is no rate ([FR-017](requirements.md#fr-017), [FR-019](requirements.md#fr-019)). `groupConcentration` and `groupChains` pass `display` through. `display` defaults to `THB`, so every current caller and test keeps its result |
| `packages/domain/src/holding-schema.ts` | `SettingsPatch` gains `rateSource` and `displayCurrency` (not nullable; unknown keys still rejected) |
| `packages/domain/src/export.ts` | `BackupV13` = `BackupV12` with `settings.rateSource` and `settings.displayCurrency`; `Backup = BackupV13`; an older version imports with `daily` / `THB` ([FR-021](requirements.md#fr-021)) |
| `apps/api/src/integrations/fx/` (new) | `fx-rate-source.port.ts` (`latest({ base, quote, signal }) → { rateDate, rate }`, throws `FxSourceError`), `frankfurter.adapter.ts` (global `fetch`, `AbortSignal.timeout(10_000)`, `GET https://api.frankfurter.dev/v2/rate/USD/THB?providers=ECB`, checks `base`, `quote`, ISO `date`, `parseFxRate(rate)`), `fake.adapter.ts` (fixed rate from config, rate date = Bangkok today), `fx-rate-source.contract.ts` run against both (the adapter with a stubbed `fetch`; no test reaches the network, [NFR-007](requirements.md#nfr-007)), `index.ts` (`fxSourceFor(config)`) |
| `apps/api/src/jobs/fx-sync.ts` (new) | `startFxSync({ source, repo, clock, timers, log, config })`: works out the next 06:00 Asia/Bangkok (UTC+7, no DST), runs once at start-up when no row of its source exists or the newest `fetched_at` is before the last slot ([FR-003](requirements.md#fr-003)), on failure retries every hour up to 6 times that day ([FR-004](requirements.md#fr-004)), never throws into the process. Returns `stop()` for graceful shutdown (clears the timer, aborts the fetch). Clock and timers are injected, so a test runs "the 06:00 job" at once |
| `apps/api/src/modules/fx/fx-rates.repository.ts` (new) | `insertRate(db, row)` (`on conflict do nothing`, [FR-002](requirements.md#fr-002)), `latestRate(db, source, base, quote)`, `latestFetchedAt(db, source)` |
| `apps/api/src/modules/settings/` | `GET /settings` adds `rateSource`, `displayCurrency` and `dailyRate` (latest row of the configured source, with `stale` from `AppDeps.now`). `PATCH /settings` takes `rateSource` and `displayCurrency`, plus the compatibility rule of [ADR-004](#key-decisions) |
| `apps/api/src/config/env.ts` | `FX_SOURCE` = `frankfurter` (default) \| `fake` \| `off` (`fake` refused in production, like `AUTH_MODE=mock`), `FX_FAKE_RATE` (default `35.000000`), `FX_SYNC_AT` (default `06:00`, Asia/Bangkok). `off` means no job and no daily rate read: `dailyRate` is always `null` |
| `apps/api/src/main.ts`, `lifecycle/shutdown.ts` | start the job after `listen`, stop it on shutdown |
| `apps/web/src/currency/` (new, entry chunk) | `display-currency.ts` (an external store like `theme/theme.ts`: `getDisplayCurrency`, `setDisplayCurrency`, `subscribe`), `use-display-currency.ts`, `save-display-currency.ts` (through `AccountSaver`, toast with Retry on failure, value rolled back, [FR-020](requirements.md#fr-020)). `createAccountPreferencesSync` also applies `displayCurrency` from `GET /settings` |
| `apps/web/src/components/currency-switch.tsx` (new) | `CurrencyMenuItems`: the account menu's Currency row (`DropdownMenuRadioGroup`, items `THB` / `USD`), next to Language and Theme in `nav-user.tsx` |
| `apps/web/src/features/concentration/components/settings-dialog.tsx` | Rate source `RadioGroup`: "Daily rate" (rate, rate date, "Frankfurter · European Central Bank", stale badge, or "not available yet") and "My own rate" (the existing field, enabled only when chosen). Sends `rateSource` always, and `usdThbRate` only when "My own rate" is chosen and it changed ([FR-010](requirements.md#fr-010), [FR-011](requirements.md#fr-011)) |
| Rate users in `apps/web` | `concentration-model`, `chains-model` / `views/chains.tsx`, `overview-model` and its cards, `portfolios-model`, `portfolio-ring-model`, `views/portfolio-detail.tsx` (`holdingRows`): read `rateInUse(settings).rate` and `useDisplayCurrency()` instead of `settings.usdThbRate`, and format with the display currency (`formatMoney(…, 'USD' \| 'THB')`). Headers and notes that say THB get a `{{currency}}` form ([FR-015](requirements.md#fr-015)) |

## Data Model

Migration `supabase/migrations/20261218000000_exchange_rates.sql`:

```sql
create table app.fx_rates (
  source     text          not null check (source in ('frankfurter', 'fake')),
  base       char(3)       not null,
  quote      char(3)       not null,
  rate_date  date          not null,
  rate       numeric(18,6) not null check (rate > 0),
  fetched_at timestamptz   not null default now(),
  primary key (source, base, quote, rate_date)
);
alter table app.fx_rates enable row level security;   -- no policy: only the API's owner role reads it
revoke all on app.fx_rates from anon, authenticated;

alter table app.user_settings
  add column rate_source text not null default 'daily'
    check (rate_source in ('daily', 'manual')),
  add column display_currency text not null default 'THB'
    check (display_currency in ('THB', 'USD'));
```

- `app.fx_rates` has **no `user_id`**: it is public reference data, written only by the job
  ([FR-023](requirements.md#fr-023)). The primary key is also the "latest" index
  (`… where source = $1 and base = 'USD' and quote = 'THB' order by rate_date desc limit 1`).
- Existing `user_settings` rows take `daily` from the column default, and their `usd_thb_rate`
  stays ([OQ-1](requirements.md#oq-1)). A user with no row reads the same defaults.
- Drizzle typings: `src/db/schema/fx-rates.ts` (new) and two columns in `holdings.ts`
  `userSettings`; the drift test covers both.

## API Contracts

### GET /settings

- **Method / Path** — `GET /settings` (bearer)
- **Request** — none

```json
{
  "concentrationThreshold": 40,
  "usdThbRate": "36.250000",
  "usdThbRateUpdatedAt": "2026-11-23T08:00:00.000Z",
  "rateSource": "daily",
  "dailyRate": {
    "rate": "32.415000",
    "rateDate": "2026-12-17",
    "fetchedAt": "2026-12-17T23:00:02.120Z",
    "source": "frankfurter",
    "stale": false
  },
  "displayCurrency": "THB",
  "language": null,
  "theme": null
}
```

- `usdThbRate` keeps its meaning: **the investor's own rate** (kept while `rateSource` is `daily`).
- `dailyRate` is `null` when `FX_SOURCE=off` or no rate of the source has been stored yet.
- **Errors** — unchanged (`401`).

### PATCH /settings

- **Method / Path** — `PATCH /settings` (bearer)
- **Request** — any of `concentrationThreshold`, `usdThbRate` (string \| null), `rateSource`
  (`daily` \| `manual`), `displayCurrency` (`THB` \| `USD`), `language`, `theme`. Unknown keys are
  `400` with the key as the path.
- **Rule** — a body that sets a non-null `usdThbRate` and has no `rateSource` also sets
  `rateSource: 'manual'` ([ADR-004](#key-decisions)). The dialog always sends `rateSource`.
- **Response** — the `GET /settings` body.
- **Errors** — `400 validation` (`rateSource`, `displayCurrency` out of set), as today otherwise.

### GET /exports/backup.json

`formatVersion: 13`; `settings` gains `rateSource` and `displayCurrency`. No daily rates.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Frankfurter endpoint | v1 `/latest?from=USD&to=THB`; v2 blended `/v2/rate/USD/THB`; v2 pinned `/v2/rate/USD/THB?providers=ECB` | v2 pinned to ECB | v1 is deprecated (kept, but frozen). The v2 default blends several providers; the owner chose ECB reference rates, so pin them. One small JSON object `{ date, base, quote, rate }` |
| ADR-002: where the daily rate lives | a column in every `user_settings` row; a reference table | `app.fx_rates`, keyed by source, pair and rate date, no `user_id` | One fetch serves every investor; history is kept for free ([FR-002](requirements.md#fr-002)); the source in the key keeps a dev machine's real rows apart from the E2E fake ([ADR-006](#key-decisions)) |
| ADR-003: scheduler | in-process timer; Supabase `pg_cron` + endpoint; GitHub Actions | in-process timer (owner choice), idempotent insert | No extra deploy part. Idempotent per rate date, so two instances or a restart storm do no harm ([FR-002](requirements.md#fr-002)); start-up catch-up covers a sleeping or restarted API |
| ADR-004: keep `usdThbRate` and its PATCH meaning | rename to `ownRate`; make `usdThbRate` the rate in use; keep it as the own rate | keep it as the own rate, and a PATCH that sets it without `rateSource` means `manual` | About 200 files in `apps/`, `e2e/` and `scripts/` set or read `usdThbRate`; with this rule every one of them keeps its meaning and result, and "I typed a rate" still means "use it". The dialog sends `rateSource` explicitly |
| ADR-005: rate in use is worked out in the domain, not the API | the API returns an effective rate; the web works it out | `rateInUse(settings)` in `packages/domain`, from the settings body | The API never converts amounts (all conversion is browser-side today); one rule shared by every page and its tests; `stale` comes from the API clock, so it is deterministic in tests |
| ADR-006: daily rate in tests | sync on in every test stack; off everywhere; off on the main stack, fake on the mock pair | `FX_SOURCE=off` for API Vitest (`baseEnv`) and the E2E supabase pair; `FX_SOURCE=fake` on the E2E mock pair (:3100), whose tests are `@serial` | With `off`, every existing test sees "daily, no rate yet", which converts nothing, exactly like today's "no rate", and with ADR-004 every test that sets a rate is `manual`. The daily-rate E2E tests run against the mock pair, which reads only `source = 'fake'` rows, so they never leak into the parallel tests. API tests reach the daily rate through the `AppDeps.fxRates` seam |
| ADR-007: display currency switch | save then revalidate the page (pattern 2); app-wide store, saved in the background (pattern 5) | store like the theme, `useSyncExternalStore`, saved through `AccountSaver` | No re-read: the page's memoised models recompute from data they already hold ([NFR-003](requirements.md#nfr-003)); it is an account preference like Language and Theme ([FR-014](requirements.md#fr-014)) |
| ADR-008: conversion arithmetic | convert the THB total once at the end; convert each holding | each holding at scale 14, in `valueAtCost` | A total converted at the end cannot tell which amounts were left out for want of a rate ([FR-017](requirements.md#fr-017)); weights stay equal ([FR-018](requirements.md#fr-018)); a 14-place intermediate rounds once more than strictly needed, which cannot move the 2-place figure except on an exact tie at the 14th place |
| ADR-009: "no rate" texts | new wording everywhere; keep today's text, add detail only in the dialog | keep today's "no rate" notes, alerts and links; the dialog and the Concentration summary line say "daily rate not available yet" or "stale" | The "no rate" texts are asserted by 16 E2E specs and the a11y walkers; a THB display keeps them word for word. In USD display the note names THB instead (new keys) |
| ADR-010: entry chunk | fit the store and menu row in 378 B; lazy-load the menu row; raise the budget | raise the entry budget from 136,500 B to 137,500 B (owner decision, 2026-12-18) | Store, save helper and menu row are about 0.7-1.0 KB gzip; a lazy menu row would flash in the account menu. Earlier features raised it the same way (owner decisions 2026-12-12, 2026-12-14) |

## Capacity

| Screen / endpoint | Pattern (performance-baseline) | Max size in this feature | Measured at | Headroom | Action |
|---|---|---|---|---|---|
| `GET /settings` with `dailyRate` | 6 API latency | one PK-index read added | settings not timed; thesis GET p95 5.9 ms | large | reuse; time it in `settings.timing.test.ts` ([NFR-002](requirements.md#nfr-002)) |
| Fx sync job | new (outbound call, scheduled) | 1 call a day, ≤ 7 a day on failure, 10 s timeout | — | n/a | new pattern: add a row to performance-baseline at the gate (fetch time, insert time) |
| Display currency switch on `/portfolios` | 5 whole-app switch + 1 recompute | OV-BIG: 50 portfolios, 500 held stocks | `overviewOf` p95 1.0 ms at OV-BIG; overview shown p95 157 ms (includes the read) | large for the model; the redraw of one 500-row paged table and two rings is unmeasured | timing test at OV-BIG in `final` (budget 200 ms p95, 20 switches after 3 warm-ups) |
| Display currency switch on `/concentration` | 5 + 1 (same path as a measure switch) | 1,000 stocks | CEO Group by at 1,000 stocks p95 146 ms (27 %); concentration regroup p95 40-48 ms at HC-A | 27 % at 1,000 | reuse; timing test at 1,000 stocks in `final` |
| Concentration, Chains regroup with USD display | 1 | 1,000 / 200 stocks | as today | unchanged: one extra branch per holding | reuse; existing timing tests run in THB, one USD run added to each |
| Settings dialog save | 2 save then re-read | one settings row | settings save not timed | large | reuse |
| Entry chunk | 7 bundle | +0.7-1.0 KB | 136,122 / 136,500 B | **378 B (0.3 %)** | budget raised to 137,500 B ([ADR-010](#key-decisions), owner 2026-12-18) |
| i18n catalogues | 7 bundle | about 40 new keys × 2 languages, +~1.2 KB | 71,466 / 73,728 B | 2.2 KB (3 %) | reuse; TC-C-1041 measures it |
| E2E gate time | 8 | about 40 new E2E tests (~110 worker-s, ~30 s at 4 workers) | 28.1 min / 30 min | 1.9 min | reuse; keep new E2E to ≤ 40 tests, push the rest to unit and component level |

| Shared surface | Touched by | What changes | Task |
|---|---|---|---|
| `SettingsPatch` (domain), `GET`/`PATCH /settings` | every settings test, `DEFAULT_SETTINGS` in `apps/web/src/test/stub-api.ts`, API `settings.*.test.ts` | new keys; `DEFAULT_SETTINGS` gains `rateSource: 'manual'`, `dailyRate: null`, `displayCurrency: 'THB'` so every web test that stubs a rate keeps its result | T-002, T-005 |
| `valueAtCost`, `groupConcentration`, `groupChains` (domain) | concentration, chains, portfolios, overview, ring models and their tests | new optional `display`; default `THB` keeps every result | T-001 |
| `Backup` alias → `BackupV13` | `exports` module, import of backups, `e2e/lib/backup-diff.ts`, `audit-states.spec.ts`, domain backup tests | `formatVersion` 13, two settings keys | T-002 |
| OpenAPI paths and schemas | `openapi` snapshot or path tests | settings schema grows; no new path | T-002 |
| Integration host fence (`integrations/ai/hosts.fence.test.ts`) | static scan of outbound hosts | `api.frankfurter.dev` allowed only in `integrations/fx/` | T-003 |
| DB exposure checks (`scripts/*.test.ts`, TC-A-106) and the Drizzle drift test | `test:supabase`, API suite | `app.fx_rates` added to the table list: RLS on, no grant to `anon` / `authenticated` | T-002 |
| `apps/api/test/env.ts` `baseEnv`, `scripts/e2e-servers.mjs` | every API test; both E2E server pairs | `FX_SOURCE=off` (baseEnv, supabase pair), `FX_SOURCE=fake` (mock pair) | T-003, T-008 |
| `lib/logger.ts` `REDACT_PATHS` | log-scan tests (TC-A-422..424, `zz-api-logs`) | the own rate stays redacted; the job logs rate date and source only | T-003 |
| Entry chunk and account menu (`nav-user.tsx`) | TC-C-1142, TC-C-1341, TC-C-3170 (entry size), account-menu tests, `i18n-a11y`, `ut-a11y` walks | a Currency row and a store in the entry | T-006 |
| `/concentration` (settings dialog, summary line) | `hc-concentration`, `hc-a11y`, `hc-responsive`, `audit-states` (dialog states), web `settings-dialog` tests | the radio group in the dialog; summary line wording for daily | T-007 |
| `/portfolios`, `/portfolios/:id`, `/chains` headers and notes | `ov-overview`, `ov-thai`, `pw-ring`, `pwl-layout`, `vc-chains`, `vcg-data`, `vcg-network`, `vc-a11y`, `vc-responsive`, i18n English-leak allowlists | THB in headers becomes the display currency; THB-display texts unchanged ([ADR-009](#key-decisions)) | T-007 |
| `e2e/lib/states.ts` walkers | a11y and 360 px walks | new dialog states (`daily`, `own`) and a USD-display state of `/portfolios` | T-007, T-008 |

## Dependencies

- **Frankfurter** (`api.frankfurter.dev`, v2, `providers=ECB`) — the daily USD→THB rate. Free,
  no key, no quota (rate-limited only); open source, so it can be self-hosted later behind the same
  port.
- **Node global `fetch`** and `AbortSignal.timeout` — no new package.
- **shadcn/ui `radio-group`** (installed) — the rate source choice.
