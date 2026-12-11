---
version: 1.0
status: approved
date: 2026-12-11
source: owner request 2026-12-11 ("add financials in stock detail ... financials, balance-sheet, cash-flow, annual and quarterly ... from Yahoo Finance or import via CSV/JSON"); revised the same day after the owner supplied example files (docs/resources/ADBE_*.json)
---

# Requirements: Financials

The investor keeps, for each stock, its three financial statements (**income statement**,
**balance sheet**, **cash flow**) by period, **annual and quarterly, plus TTM**. They read them on
the stock page in the layout of Yahoo Finance's Financials, Balance Sheet and Cash Flow pages: a
tree of line items you can expand, one column per period, TTM first, then newest first. In this
slice the figures arrive by **JSON import of Yahoo's statement files**, by CSV import, or by
editing on screen. Every stored value records its **source**, so a later provider fetch (v1.1)
can fill gaps without overwriting what the investor entered.

It answers the brief's [UC-010, FR-016 and FR-017](../../../../Multi-Market%20Stock%20Watchlist%20Brief.md)
and builds on [Stock Lists v1.0](../../stock-lists/v1.0/requirements.md) (the stock page and the
import conventions), [Data Tables v1.0](../../data-tables/v1.0/requirements.md) (the shared
table) and [Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md) (the tabbed stock page, built first: Financials is its fourth tab).

## Revision note (2026-12-11)

The first approved draft assumed a fixed set of about 15 line items per statement, keyed by
Yahoo's `fundamentalsTimeSeries` names. The owner's example files
(`docs/resources/ADBE_income_statement.json`, `ADBE_balance_sheet.json`, `ADBE_cash_flow.json`)
show what will really be imported:

- one file per statement, holding annual and quarterly data;
- a **nested tree** of 57-108 line items, up to 6 levels deep, with section headers that carry
  no values;
- **Yahoo web-page keys**, of which only 16 of the 42 planned keys appear;
- a **TTM** column on the income statement and cash flow;
- values **in thousands** (as declared in the file's `units`), with per-share and ratio rows;
- up to about 900 values per file.

The owner then decided (2026-12-11) to **keep the full tree as in the file** and to **store
TTM**. Every requirement below follows from that. Nothing had been built.

## Revision note (2026-12-11, stock page tabs)

The owner split the stock page into tabs ([Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md): Overview, Transactions, CEO
history), which leaves room for a fourth. Financials is that **fourth tab** (`tab=financials`),
not a section below the page grid. Stock Detail Tabs v1.0 is built first. Only the placement,
the address and the counts in the Delete stock dialog change; the data, the API and the import
do not.

## Decisions taken for this slice

Taken by the owner on 2026-12-11.

- **Import and manual entry only in v1.0.** No provider call.
- **Yahoo comes next (v1.1), on demand.** A "Fetch from Yahoo" button runs only in the API and
  only on a click, through a `FinancialsProvider` port. v1.1 must map the library's keys onto the
  stored page keys; that mapping is v1.1 work. Import ships first and stays, because the library
  is unofficial and can break.
- **The full line-item tree is kept as in the file**: key, label, parent and order. Labels stay
  as written in the file in both languages. A short **starter tree** per statement, with Thai
  names, serves a stock that has never had an import (manual entry).
- **TTM is stored**: one TTM column per stock, statement and frequency, replaced by each import
  that carries one.
- **Source per value, manual wins.** Each value is `manual` or `provider`. Import and on-screen
  edits write `manual`, and a provider fetch (v1.1) may never overwrite a `manual` value.

Defaults taken while revising, to confirm at this gate:

- **The Yahoo statement file is the JSON format.** Its shape is that of the example files. There
  is no second JSON format of our own.
- **One import takes 1 to 3 files**, one per statement.
- **Units come from the file** (`units.default`, `units.shares`). For CSV they come from a form
  choice. Per-share and ratio rows are never scaled. Values are stored in full units, and the
  screen shows thousands, as Yahoo does.
- **The file's ticker must match the stock** (after normalising `.BK` and `-`/`.`); a mismatch
  blocks the import.
- **The file's `source` and `retrievedAt` are kept** with each period they write, and shown.
- **Limits**: 40 annual and 80 quarterly periods per stock and statement (TTM not counted), 400
  line items per stock and statement, and 5,000 values per import.

## Actors

- **Investor** — the signed-in user; reads and writes only their own rows.

## Use Cases

### UC-001

**Read financials** — On a stock's page the investor picks a statement and a frequency. They see
the top-level line items for TTM and each period, newest first, and expand any row to see its
children, as on Yahoo. Computed margins sit under the income statement.

### UC-002

**Import financials** — The investor uploads one to three Yahoo statement files (or a CSV) on the
stock page. They review what will be added and changed, and then confirm.

### UC-003

**Enter or correct a period** — The investor adds a period by hand or edits one period's values:
fixing a value, clearing it, or filling a value for an item of the tree.

### UC-004

**Remove a period** — The investor deletes one period of one statement (or its TTM) and can
Undo.

### UC-005

**Keep the data** — The investor's financials go into the JSON backup, and deleting the stock
deletes them.

## Functional Requirements

### FR-001

The system SHALL store financial data per stock, statement (`income`, `balance`, `cashflow`) and
frequency (`annual`, `quarterly`). A period is either a **dated period**, unique by its end
date, or the **TTM** period, of which there is at most one per stock, statement and frequency.

### FR-002

Each period SHALL carry its reporting currency (`USD` or `THB`; by default the stock's trading
currency), an optional fiscal label (1-20 characters), and its provenance: the source text (1-500
characters, for example the file's `source` URL) and the retrieval time, both optional.

### FR-003

The system SHALL store, per stock and statement, a **line-item tree**. Each item has a key (a
camelCase name of 1-120 characters), a label (1-200 characters), an optional parent item, an order
among its siblings, and a kind:

- `money`, scaled by the file's unit;
- `shares`, scaled by the share unit;
- `perShare`, never scaled;
- `ratio`, never scaled.

The kind is decided by the key: `EPS` in the key means `perShare`; a share-count key (for
example `…SharesOutstanding`, `ordinarySharesNumber`) means `shares`; a known ratio key (for
example `reportedEffectiveTaxRate`, `taxRateCalculated`,
`freeCashFlowToCashFlowFromOperatingActivities`) or a key ending in `Rate` means `ratio`.
Anything else is `money`. The tree is shared by the annual and quarterly periods of that
statement. A section header is an item with no values.

### FR-004

Every value SHALL be an exact decimal (negative allowed, up to 4 decimal places, sent as a
string) or absent, and SHALL carry its source, `manual` or `provider`.

### FR-005

The stock page SHALL show a **Financials** tab, the fourth after Overview, Transactions and CEO
history, always shown whatever data the stock has. It holds a statement switch (Income statement,
Balance sheet, Cash flow) and a frequency switch (Annual, Quarterly). Rows follow the tree: the
top level is shown first, and a row with children has an expand control. There is also an
**Expand all / Collapse all** control. Columns are TTM (when stored) and then each period,
newest first, headed by the end date and fiscal label. An absent value shows as `--`. The
currency, the display unit and the provenance ("Yahoo Finance, retrieved 11 Dec 2026") are
named above the table.

### FR-006

The income statement SHALL also show **Gross margin**, **Operating margin** and **Net margin**
for each column, TTM included. Each is a line divided by total revenue, to one decimal, half up,
on exact decimals. The lines used are:

- revenue: `totalRevenue`;
- gross: `grossProfit`;
- operating: `totalOperatingProfitLoss`, else `operatingIncome`;
- net: `netIncomeAvailableToCommonStockholders`, else `netIncomeCommonStockholders`, else
  `netIncome`.

A margin is absent when a figure is absent, or when revenue is zero or negative.

### FR-007

The Financials tab, the chosen statement and the chosen frequency SHALL live in the address (for
example `?tab=financials&fin=balance&freq=quarterly`; the default statement and frequency are not
written). Opening the tab, or switching statement or frequency, SHALL send no request. `fin` and
`freq` are kept when the investor moves to another tab and back. Which rows are expanded is not
kept in the address.

### FR-008

A statement with no period SHALL show an empty state that offers Import and Add period.

### FR-009

The system SHALL import, in one action, 1 to 3 files of at most 1 MB each, holding at most 5,000
values in total:

- **JSON**: Yahoo's statement file, as in `docs/resources/ADBE_*.json`. `ticker`, `statement`
  (`Income Statement`, `Balance Sheet` or `Cash Flow`), optional `source`, `retrievedAt`, `units`
  and `note`, and `annual` and/or `quarterly`, each with `periods` (`TTM` or `YYYY-MM-DD`) and a
  tree of `items` (`key`, `label`, `values` keyed by period, with `null` for absent or `null`
  for a section header, and optional `children`).
- **CSV**: one statement and one frequency per file, with columns `key`, `label`, `parent`, then
  one column per period (`TTM`, `YYYY-MM-DD` or Yahoo's `M/D/YYYY`). The statement, frequency,
  currency and unit are chosen in the form.

Templates for both formats SHALL be downloadable.

### FR-010

The import SHALL first show a **preview**. It covers, per file:

- the statement;
- periods added (TTM included) and values added;
- values changed, with the old and new value;
- line items added;
- warnings;
- errors, each with its place (JSON path, or CSV row and column).

Nothing SHALL be written until the investor confirms. Errors include a bad number, a bad period
header, a file whose ticker does not match the stock, two files for the same statement, a value
past the limits, and a malformed tree. Any error blocks the confirm.

### FR-011

On confirm the import SHALL write everything in one transaction:

- the tree's labels, parents and order are updated from the file, and new items are added
  (items that are not in the file stay, after the file's items);
- a value in the file replaces the stored one and becomes `manual`;
- a value absent from the file, or `null` in it, leaves the stored value alone;
- the TTM column is replaced as a whole by the file's TTM;
- every written period records the file's source and retrieval time.

### FR-012

The investor SHALL be able to add a dated period or a TTM period (statement, frequency, end
date or TTM, currency, label, values), and edit one period's values in a dialog. The dialog
lists the statement's tree, or the starter tree when the stock has none, and can be searched by
label. A saved value becomes `manual`, and an emptied value is removed.

### FR-013

The investor SHALL be able to delete one period (or the TTM). A toast with Undo for 5 s SHALL
restore it with its values, sources and provenance as they were.

### FR-014

The system SHALL refuse:

- an end date before 1900-01-01 or after today;
- a period past the limits;
- more than 400 line items for one statement;
- a second period with the same key, answered `409` with the existing period named.

### FR-015

The JSON backup SHALL carry every line-item tree, period and value, with sources and provenance
(`BackupV10`), and no user ids. The stock CSV export is unchanged.

### FR-016

Deleting a stock SHALL delete its financials, and the Delete stock dialog SHALL count them
("This also deletes its N financial periods"), whichever tab it is opened from.

### FR-017

Every label of the screen, the starter-tree names and every message SHALL exist in English and
Thai. Line-item labels that came from a file are shown as stored, in both languages. Stored keys,
file keys and dates stay canonical.

## Non-Functional Requirements

### NFR-001

**Performance** — Measured on a stock with 120 items per statement, 10 annual and 20 quarterly
periods plus TTM for all three statements:

- the read answers in p95 under 300 ms on the API;
- opening the Financials tab, switching statement or frequency, or expanding all rows, redraws
  in under 200 ms and sends no request;
- a preview of the three ADBE files together answers in under 1 s.

### NFR-002

**Privacy** — Every row carries the user id and is read only by its owner; another user's stock
is `404 not_found`. Financial values, labels and imported files never appear in logs. v1.0 makes
no outbound call. (For v1.1: only the ticker goes to the provider, never holdings or notes.)

### NFR-003

**Accessibility** — The Financials tab and its panel, its switches, the tree table and its expand controls, the
dialogs and the import meet WCAG AA in light and dark. They work by keyboard only and fit 360 px
wide: the table scrolls in its own box with the line-item column pinned.

### NFR-004

**Integrity** — Values are exact decimals end to end. A JSON number is read from its source
text, never through a float. An import or save is atomic, file text is rendered as text only, and
the migration leaves existing data unchanged.

### NFR-005

**Extensibility** — The provider seam is named in the design (a `FinancialsProvider` port in the
API). Items, kinds and values are stored generically, so v1.1 adds an adapter, a key mapping and
a button without a schema change.

## Constraints

- Postgres through the API only; RLS on, no policy; migration through the Supabase CLI.
- The kind rules, starter trees, period and value schemas, file readers and margin rule live in
  `@investhesis/domain`, shared by the API and the web.
- Decimals follow the existing helpers (`parseDecimal`, BigInt, half up).
- The three ADBE files are the reference fixtures for the import.
- Test ids use the range `TC-U/A/C/E-26xx` (Stock Detail Tabs v1.0 holds 27xx).
- The web part needs [Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md) built: its tab list (`STOCK_TABS`), its tab reader and its
  panels kept mounted while hidden.

## Out of Scope

- Fetching from Yahoo or any provider (v1.1), and any scheduled refresh.
- A multi-stock import file; import from the `/import-export` page.
- Adding, renaming, moving or deleting line items by hand (an import changes the tree).
- Translating labels that came from a file.
- Charts of financials (the brief allows them; a later version).
- Ratios beyond the three margins, growth rates, and currency conversion of statements.
- Computing TTM from quarters (TTM is stored as imported or typed).

## Open Questions

### OQ-1

Should a TTM column also be shown for the balance sheet, which Yahoo does not show?
Proposed: no.

### OQ-2

For v1.1, should the provider also write labels and tree order, or only values into the stored
tree? Proposed: values only, plus items the tree does not have yet.
