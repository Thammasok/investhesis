---
version: 1.0
status: approved
date: 2026-12-11
source: owner request 2026-12-11 ("add financials in stock detail ... financials, balance-sheet, cash-flow, annual and quarterly ... from Yahoo Finance or import via CSV/JSON")
---

# Requirements: Financials

The investor keeps, for each stock, its three financial statements (**income statement**,
**balance sheet**, **cash flow**) by period, **annual and quarterly**, and reads them on the stock
page in the layout of Yahoo Finance's Financials, Balance Sheet and Cash Flow pages (rows are line
items, columns are periods, newest first). In this slice the figures arrive by **CSV or JSON
import** or by editing on screen. Every stored value records its **source**, so a later provider
fetch (v1.1) can fill gaps without overwriting what the investor entered.

It answers the brief's [UC-010, FR-016 and FR-017](../../../../Multi-Market%20Stock%20Watchlist%20Brief.md)
and builds on [Stock Lists v1.0](../../stock-lists/v1.0/requirements.md) (the stock page and the
import conventions) and [Data Tables v1.0](../../data-tables/v1.0/requirements.md) (the shared
table).

## Decisions taken for this slice

Taken by the owner on 2026-12-11.

- **Manual data only in v1.0.** CSV or JSON import plus editing on screen. No provider call.
- **Yahoo comes next (v1.1), on demand.** A "Fetch from Yahoo" button through the unofficial
  `yahoo-finance2` library (`fundamentalsTimeSeries`) behind a `FinancialsProvider` port, run
  only by the API and only on a click. Nothing in v1.0 calls Yahoo, but its data model and import
  keys follow Yahoo's field names so v1.1 adds an adapter, not a migration. Yahoo has no official
  API and the library can break without notice; that risk is why import ships first and stays.
- **A fixed core set of line items**, the same for US and Thai stocks (listed under
  [FR-003](#fr-003)). Margins are computed, not stored.
- **Source per value, manual wins.** Each value is `manual` or `provider`. Import and on-screen
  edits write `manual`. A provider fetch (v1.1) may never overwrite a `manual` value.

Proposed defaults, to confirm at the requirements gate:

- **Import is per stock, from the stock page**: one file holds one stock's statements. A
  multi-stock file belongs to a later version.
- **Up to 40 annual and 80 quarterly periods** per stock and statement.
- **Values are stored in full units.** The import asks whether money and share figures in the
  file are in units, thousands or millions (per-share rows such as EPS are never scaled); the
  screen shows thousands, as Yahoo does, and says so.
- **No TTM column** in v1.0 (Yahoo shows one; see [OQ-2](#oq-2)).

## Actors

- **Investor** — the signed-in user; reads and writes only their own rows.

## Use Cases

### UC-001

**Read financials** — On a stock's page the investor opens Financials, picks a statement (Income
statement, Balance sheet, Cash flow) and a frequency (Annual, Quarterly), and reads the line items
across periods, newest first, with the computed margins.

### UC-002

**Import financials** — The investor downloads the template, fills it (or converts a sheet
copied from an annual report or a financial site), uploads a CSV or JSON file on the stock page,
reviews what will change, and confirms.

### UC-003

**Enter or correct a period** — The investor adds a period by hand, or edits the values of one
period, clearing a wrong value or fixing it.

### UC-004

**Remove a period** — The investor deletes one period of one statement and can Undo.

### UC-005

**Keep the data** — The investor's financials go into the JSON backup, and deleting the stock
deletes them.

## Functional Requirements

### FR-001

The system SHALL store financial data per stock, statement (`income`, `balance`, `cashflow`),
frequency (`annual`, `quarterly`) and **period end date**; one period is unique per stock,
statement, frequency and end date.

### FR-002

Each period SHALL carry its **reporting currency** (`USD` or `THB`; the stock's trading currency
by default) and an optional fiscal label (for example `FY2025`, `Q3 FY2025`, 1-20 characters).

### FR-003

Each period SHALL hold values only for the fixed line items of its statement. The keys are
Yahoo's `fundamentalsTimeSeries` names; the display names are the investor's (the list may be
edited at the requirements gate):

- **Income statement** — `totalRevenue`, `costOfRevenue`, `grossProfit`, `operatingExpense`,
  `sellingGeneralAndAdministration`, `researchAndDevelopment`, `operatingIncome`,
  `interestExpense`, `pretaxIncome`, `taxProvision`, `netIncomeCommonStockholders`, `ebitda`,
  `basicEPS`, `dilutedEPS`, `dilutedAverageShares`.
- **Balance sheet** — `totalAssets`, `currentAssets`,
  `cashCashEquivalentsAndShortTermInvestments`, `accountsReceivable`, `inventory`,
  `totalLiabilitiesNetMinorityInterest`, `currentLiabilities`, `totalDebt`, `longTermDebt`,
  `netDebt`, `stockholdersEquity`, `retainedEarnings`, `workingCapital`, `tangibleBookValue`,
  `ordinarySharesNumber`.
- **Cash flow** — `operatingCashFlow`, `capitalExpenditure`, `freeCashFlow`,
  `investingCashFlow`, `financingCashFlow`, `cashDividendsPaid`, `repurchaseOfCapitalStock`,
  `issuanceOfDebt`, `repaymentOfDebt`, `stockBasedCompensation`,
  `depreciationAndAmortization`, `endCashPosition`.

### FR-004

Every value SHALL be an exact decimal (sent as a string, never a float, negative allowed, up to
4 decimal places) or absent; each stored value SHALL carry its source, `manual` or `provider`.

### FR-005

The stock page SHALL show a **Financials** section with a statement switch (Income statement,
Balance sheet, Cash flow) and a frequency switch (Annual, Quarterly). Rows are the line items in
[FR-003](#fr-003) order; columns are periods, newest first, headed by the period end date and its
fiscal label. An absent value shows as `--`. The reporting currency and the display unit are
named above the table.

### FR-006

The income statement SHALL also show **Gross margin**, **Operating margin** and **Net margin**
per period (the line divided by `totalRevenue`, one decimal, half up, on exact decimals), absent
when either figure is absent or revenue is zero or negative.

### FR-007

The chosen statement and frequency SHALL live in the address (for example
`?fin=balance&freq=quarterly`; the defaults are not written) and switching SHALL send no request.

### FR-008

A statement with no period SHALL show an empty state that offers Import and Add period.

### FR-009

The system SHALL import a **CSV or JSON** file (at most 1 MB, at most 1,000 values) for one
stock. CSV: one statement and frequency per file, first column the line item (key or English
display name), one column per period headed by its end date (`YYYY-MM-DD`). JSON: a documented
shape holding any of the three statements and both frequencies. Templates for both SHALL be
downloadable.

### FR-010

The import SHALL first show a **preview**: periods added, values added, values changed (old and
new), unknown line items and bad cells (with row and column), and nothing SHALL be written until
the investor confirms. Unknown line items are ignored with a warning; a bad number, a bad date or
a period past the limits is a row error that blocks the confirm.

### FR-011

On confirm the import SHALL write in one transaction: a value in the file replaces the stored one
and becomes `manual`; a value absent from the file leaves the stored one alone; the scale option
(units, thousands, millions) multiplies every row but the per-share rows (`basicEPS`,
`dilutedEPS`).

### FR-012

The investor SHALL be able to add a period (statement, frequency, end date, currency, label,
values) and edit one period's values in a dialog; a saved value becomes `manual` and an emptied
value is removed.

### FR-013

The investor SHALL be able to delete one period; a toast with Undo for 5 s SHALL restore it with
its values and sources as they were.

### FR-014

The system SHALL refuse an end date before 1900-01-01 or after today, a period beyond the limits
(40 annual, 80 quarterly per stock and statement), and a second period with the same key (`409`,
naming the existing period).

### FR-015

The JSON backup SHALL carry every period and value with its source (`BackupV10`), without user
ids. The stock CSV export is unchanged.

### FR-016

Deleting a stock SHALL delete its financials, and the Delete stock dialog SHALL count them
("This also deletes its N financial periods").

### FR-017

Every label, line item name, message and template header note SHALL exist in English and Thai;
stored keys, file keys and dates stay canonical.

## Non-Functional Requirements

### NFR-001

**Performance** — The financials read for one stock with 40 annual and 80 quarterly periods of
all three statements answers in p95 under 300 ms on the API; switching statement or frequency
redraws in under 200 ms with no request; an import preview of a 1,000-value file answers in under
1 s.

### NFR-002

**Privacy** — Every row carries the user id and is read only by its owner; another user's stock
is `404 not_found`. Financial values and imported files never appear in logs. v1.0 makes no
outbound call. (For v1.1: only the ticker goes to the provider, never holdings or notes.)

### NFR-003

**Accessibility** — The section, its switches, table, dialogs and import meet WCAG AA in light
and dark, work by keyboard only, and fit 360 px wide (the table scrolls in its own box with the
line-item column pinned, as the shared data table does).

### NFR-004

**Integrity** — Values are exact decimals end to end (no float anywhere); an import or save is
atomic; file text is rendered as text only; the migration leaves existing data unchanged.

### NFR-005

**Extensibility** — The provider seam is named in the design (a `FinancialsProvider` port in the
API) and the stored keys equal Yahoo's, so v1.1 adds an adapter and a button without a schema
change.

## Constraints

- Postgres through the API only; RLS on, no policy; migration through the Supabase CLI.
- The line-item list, the period and value schemas and the margin rule live in
  `@investhesis/domain`, shared by the API and the web.
- Decimals follow the existing helpers (`parseDecimal`, BigInt, half up).
- Test ids use the next free range, `TC-U/A/C/E-26xx`.

## Out of Scope

- Fetching from Yahoo or any provider (v1.1), and any scheduled refresh.
- A multi-stock import file; import from the `/import-export` page.
- TTM columns, segment or geographic breakdowns, Yahoo's full expandable tree of 100+ items.
- Charts of financials (the brief allows them; a later version).
- Ratios beyond the three margins (ROE, P/E, growth rates), currency conversion of statements.
- Showing the stock's type lenses beside the financials (brief FR-018; already on the stock page).

## Open Questions

### OQ-1

Is the core line-item list in [FR-003](#fr-003) the right one, or should rows be added or
dropped before design?

### OQ-2

Should v1.1 also show Yahoo's TTM column (computed from the last four quarters for income and
cash flow)?

### OQ-3

Should the import also accept Yahoo's own display names in other languages, or only the keys and
the English names?
