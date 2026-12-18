---
version: 1.0
status: approved
date: 2026-12-18
source: owner request 2026-12-18 ("add exchange rate from a free API, synced once a day; the Concentration settings rate uses it; a currency setting in the account to show amounts in")
depends_on: ../../holdings-concentration/v1.0/requirements.md, ../../portfolio-overview/v1.0/requirements.md
---

# Requirements: Exchange Rates

Today each investor types one USD→THB rate in the Concentration settings dialog
(`app.user_settings.usd_thb_rate`). Concentration, Chains, the portfolio pages and the Portfolio
overview use it to put USD amounts into THB, and every mixed-currency figure is shown in THB.

This slice adds:
- a **daily USD→THB rate**, fetched once a day by the API from a free public source;
- a **rate source** in the Concentration settings: the daily rate (the default) or the
  investor's own rate, which the daily sync never overwrites;
- a **display currency** (THB or USD) in the account menu, which the app's mixed-currency totals
  and values are shown in.

## Decisions taken for this slice

All by the owner on 2026-12-18:

- **Provider:** Frankfurter (free, no API key, European Central Bank reference rates, published
  on ECB working days). One provider in v1, no fallback provider.
- **Auto vs manual:** the daily rate is the default; the investor can choose "my own rate"
  instead. The daily sync never changes an investor's own rate (the brief's auto-vs-manual rule).
- **Display currency scope:** mixed-currency totals and values (Concentration, Chains, the
  Portfolios overview, portfolio totals). A single trade, a holding's cost and a cash balance
  stay in their own currency.
- **Sync trigger:** a daily job inside the API at a fixed time, plus a run at start-up when the
  latest rate is missing. A failure keeps the last rate.

## Actors

- **Investor (owner)**: the signed-in user. Chooses the rate source and the display currency;
  sees only their own settings.
- **Rate sync job**: the API's scheduled job. Fetches the public rate; acts for no user and
  sends no user data.
- **Frankfurter**: the public rate source (ECB reference rates).

## Use Cases

### UC-001

**Rate is there without typing it.** A new investor (or one on the daily rate) opens
Concentration, Chains or Portfolios and sees USD amounts in THB at the latest daily rate, with its
date and source, without having set a rate.

### UC-002

**Use my own rate.** In the Concentration settings the investor chooses "My own rate", types a
rate, and saves. Every screen uses that rate from then on, and later syncs do not change it.
Choosing "Daily rate" again goes back to the synced rate, and the typed rate is kept for next time.

### UC-003

**Show amounts in USD.** In the account menu the investor picks USD as the display currency.
Concentration values, chain values, the Portfolios overview and portfolio totals show in USD,
converted at the rate in use. The choice follows the account to other devices.

### UC-004

**The source is down.** The daily fetch fails. The app keeps using the last rate it has, shows
its date, and marks it stale once it is old. Nothing the investor saves is blocked.

## Functional Requirements

### Daily rate

#### FR-001

The system SHALL fetch the latest USD→THB reference rate from Frankfurter once a day at a fixed
time (configured, default 06:00 Asia/Bangkok), and SHALL store it with the date the source gives
for it (the rate date) and the time it was fetched.

#### FR-002

The system SHALL keep one stored rate per rate date. A fetch that returns a rate date that is
already stored SHALL change nothing. Earlier rates SHALL be kept (history), but v1 shows only the
latest.

#### FR-003

When the API starts and has no stored rate, or its latest fetch attempt for today has not
succeeded, the system SHALL run the fetch once, in the background, without delaying start-up or
`/ready`.

#### FR-004

When a fetch fails (network error, timeout, non-2xx answer, or an answer without a valid positive
THB rate), the system SHALL keep the last stored rate, log the failure without any user data, and
retry later the same day (at most every hour, at most 6 retries a day).

#### FR-005

The fetch SHALL send no user data: no user id, no holdings, no amounts, and no header or
parameter that identifies the investor. It asks only for USD→THB.

#### FR-006

A rate SHALL be accepted only if it is a positive decimal with at most 6 decimal places once
rounded half up, and within 1 to 1,000 THB per USD; anything else is a failed fetch (FR-004).

#### FR-007

The daily rate SHALL count as **stale** when its rate date is more than 4 calendar days before
today (Asia/Bangkok). Weekends and ECB holidays alone do not make it stale.

### Rate source (Concentration settings)

#### FR-008

Each investor SHALL have a rate source, `daily` or `manual`. An investor with no saved settings
uses `daily`, and so does every existing investor when this slice ships, including one who
already typed a rate (their rate is kept for "My own rate", [OQ-1](#oq-1)).

#### FR-009

The **rate in use** SHALL be:
- source `daily`: the latest stored daily rate, or no rate if none has been stored yet;
- source `manual`: the investor's own rate, or no rate if they have not typed one.

Every place that uses the saved USD→THB rate today (Concentration, Chains, portfolio pages,
Portfolios overview) SHALL use the rate in use instead. With no rate in use, the current "no rate"
behaviour stays (USD amounts left out, with the existing note and link).

#### FR-010

The Concentration settings dialog SHALL let the investor choose between "Daily rate" (showing the
rate, its rate date and the source, Frankfurter / European Central Bank) and "My own rate" (the
existing rate field). Saving "My own rate" SHALL require a valid rate (the existing `SettingsPatch`
rule).

#### FR-011

Switching the source SHALL keep the investor's own rate stored: choosing "Daily rate" does not
clear it, and choosing "My own rate" again shows it in the field.

#### FR-012

The Concentration summary line (and any other place that states the rate) SHALL say which rate is
in use: the daily rate with its rate date, or the investor's own rate with the date it was saved.
A stale daily rate SHALL carry a visible stale marker; a daily source with no stored rate yet
SHALL say so.

#### FR-013

When the rate source changes from `daily` to `manual` or back, the sync job SHALL NOT be involved:
the change is a settings save of the investor's own row.

### Display currency (account menu)

#### FR-014

Each investor SHALL have a display currency, `THB` or `USD`; an investor with no saved settings
uses `THB`. It SHALL be set from the account menu, beside Language and Theme, and saved to the
account (so it follows the investor to other devices, like Language and Theme).

#### FR-015

Every figure that today converts amounts of both currencies into one THB figure SHALL be shown in
the display currency instead, converted at the rate in use: the Concentration values and totals,
chain values, the Portfolios overview (Total, its parts, both split cards, combined holdings
value and weight columns), the portfolio card totals and the portfolio page totals.

#### FR-016

Amounts in one currency that are not converted today (a trade's price and amount, a holding's
average cost and cost, a cash entry, a cash balance per currency) SHALL stay in their own
currency whatever the display currency.

#### FR-017

With display currency USD, THB amounts SHALL be converted as THB ÷ rate, and USD amounts are
taken as they are. With no rate in use, the amounts that need converting (THB when showing USD,
USD when showing THB) SHALL be left out, with the same kind of note and link the "no rate" case
shows today.

#### FR-018

Weights (percentages) and group flags (the concentration threshold) SHALL be the same in THB and
USD for the same data and rate, except for amounts left out because there is no rate.

#### FR-019

Conversion SHALL be exact decimal arithmetic (the domain's BigInt helpers, half up), never
floating point, rounded once at the shown precision (2 decimal places).

#### FR-020

Changing the display currency SHALL update the figures on the open page without a full reload and
save the choice in the background; if the save fails, the figures go back and the investor sees
an error.

### Data, export and privacy

#### FR-021

The backup (`GET /exports/backup.json`) SHALL include the investor's rate source and display
currency (a new backup format version); importing an older backup SHALL give the defaults
(`daily`, `THB`). The stored daily rates are public data and are not exported.

#### FR-022

Display currency SHALL NOT change canonical data: request bodies, addresses (URLs), exported files
and sort order of rows are the same in THB and USD (rows sorted by a value keep the same order, as
the conversion is the same for every row).

#### FR-023

An investor SHALL read and change only their own rate source and display currency. The stored
daily rates are shared reference data, read by every investor and written only by the sync job.

## Non-Functional Requirements

### NFR-001

**Resilience**: a failed or slow fetch SHALL never block a request, a save or API start-up. The
fetch times out after 10 s. A source outage of 7 days leaves the app working on the last rate with
the stale marker (FR-007).

### NFR-002

**Performance (settings read)**: `GET /settings` with the daily rate SHALL stay within 5 ms of
today's p95 at the same load (one extra indexed read of the latest rate), measured in the API
latency suite (performance-baseline pattern 6).

### NFR-003

**Performance (display currency switch)**: switching the display currency on `/portfolios` with
the OV-BIG data set (50 portfolios, 500 held stocks) and on `/concentration` with 1,000 stocks
SHALL show the converted figures within 200 ms p95 of the press, over 20 switches after 3
warm-ups. Builds on pattern 5 (language switch p95 77 ms at 50 stocks) and pattern 1 (overview
shown after its read p95 157 ms, thin); this is past the size pattern 5 was measured at, so the
design must say how the switch avoids a full re-read.

### NFR-004

**Performance (regroup)**: the Concentration and Chains regroup budgets (pattern 1: 200 ms and
300 ms) and `overviewOf` (100 ms at OV-BIG) SHALL hold with a USD display currency.

### NFR-005

**Bundle**: the entry chunk stays within its budget (136,500 B gzip; 136,122 B used, so about
380 B of headroom) and the catalogues within theirs (73,728 B; 71,466 B used). The account-menu
item lives in the entry chunk, so the design must fit it or ask the owner for a new budget.

### NFR-006

**Privacy**: no user id, amount or holding reaches the rate source or a log line (FR-005). The
rate itself is public and may be logged; the investor's own rate stays redacted as today.

### NFR-007

**Testability**: no test calls the real Frankfurter API. The source sits behind a port in
`apps/api/src/integrations/` with a Frankfurter adapter, a fake, and a shared contract suite; the
scheduler's clock is injectable so a test can run "the 06:00 job" at once.

### NFR-008

**Accessibility and language**: the new dialog controls and the account menu item meet the WCAG
AA checks the a11y walkers already run (axe, 360 px), and every new text has Thai and English.

### NFR-009

**Gate time**: the full E2E run stays under the owner's 30 min target (28.1 min at 2026-12-15);
the new E2E tests are budgeted at 2.7 worker-seconds each.

## Constraints

- Frankfurter is the only source in v1; it is reached only from the API, behind the port.
- The daily rates table is reference data without `user_id` (an exception to "every business table
  carries `user_id`", since it holds no investor data); RLS on, no policy, like every `app` table.
- One API instance in v1: the in-process job may run on each instance, so storing a rate must be
  idempotent per rate date (FR-002).
- Decimals are strings in the API and the web; the rate is `numeric(18,6)`, as the investor's
  own rate is.
- The stack, the settings route (`GET`/`PATCH /settings`) and the existing rate validation stay.

## Out of Scope

- Currencies other than USD and THB, and a display currency other than THB or USD.
- A second or fallback rate source, and the Bank of Thailand rate.
- A rate history screen or chart, and historical rates per trade date (every conversion uses the
  rate in use today).
- Pre-filling a cash conversion's rate (portfolio-cash) from the daily rate.
- Live or intraday rates.
- Converting single-currency amounts (FR-016).
- Market-cap and stock-data providers (still an open question of the brief).

## Resolved Questions

All answered by the owner on 2026-12-18.

### OQ-1

**Existing investors who already typed a rate** move to `daily` like everyone else; their typed
rate is kept and comes back when they choose "My own rate" (FR-011).

### OQ-2

**Stale after 4 days** (FR-007), as proposed.

### OQ-3

**Sync at 06:00 Asia/Bangkok** (FR-001), as proposed.
