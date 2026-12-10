---
version: 1.0
status: approved
date: 2026-12-10
source: owner request 2026-12-10 ("add CEO style of stock, and see history of CEO each year")
---

# Requirements: CEO Style

The investor records, for each stock, who ran it each year and in what style (founder-led,
turnaround and so on), and sees that history on the stock page. The stock's **current CEO style**
is the style of its latest year, and it works as a lens: filter, Group by on `/concentration`,
export column. It builds on [Stock Lists v1.0](../../stock-lists/v1.0/requirements.md) (the stock
and its page), [Thesis Log v1.0](../../thesis-log/v1.0/requirements.md) (the dated-entry pattern)
and [Search, Filter and Export v1.0](../../search-filter-export/v1.0/requirements.md).

## Decisions taken for this slice

All taken by the owner on 2026-12-10 by accepting the proposed defaults.

- **Style is a fixed list of values**, so it can be filtered and grouped. Starter set (editable
  at the design gate): Founder-led, Professional manager, Turnaround, Operator, Visionary,
  Financial engineer, Other.
- **One history row per stock per year**: year, CEO name, style, optional note.
- **Current style = style of the latest year** with a row. No separate stored field.
- **Manual entry only.** No data provider, no import columns in this slice.
- **Years run from 1900 to the current year**; a future year is refused.
- **The history is a section on the stock page** between Relations and Thesis, with add, edit,
  delete and 5 s Undo, as in the Thesis log.
- **The history goes into the JSON backup** as a new backup format version; the stock CSV gains
  one column, `ceo_style` (current style).

## Actors

- **Investor** — the signed-in user; reads and writes only their own rows.

## Use Cases

### UC-001

**Record a CEO year** — On a stock's page the investor adds a year with the CEO's name, a style
and an optional note.

### UC-002

**Read the CEO history** — The investor sees every year of a stock, newest first, to follow how
leadership and style changed.

### UC-003

**Correct or remove a year** — The investor edits a row, or deletes it and can Undo.

### UC-004

**Find stocks by CEO style** — The investor filters the stocks, a list or a portfolio by current
CEO style, and groups concentration by it.

## Functional Requirements

### FR-001

The system SHALL store, per stock, at most one CEO row per calendar year, holding the year, the
CEO's name (1-100 characters), a style from the fixed list and an optional note (1-1,000
characters).

### FR-002

The system SHALL refuse a year before 1900 or after the current year, and a second row for the
same stock and year (`409`, naming the existing row).

### FR-003

The stock page SHALL show a CEO history section listing the rows newest year first, with the
current style named in the section heading.

### FR-004

The system SHALL let the investor add, edit and delete a row; a delete SHALL raise a toast with
Undo for 5 s that restores the row as it was.

### FR-005

Every stock SHALL expose `ceoStyle`: the style of its latest-year row, or `null` when it has no
row.

### FR-006

The system SHALL add a **CEO style** filter (values from the list, "Not set" last) to the shared
filters, applying to `/stocks`, `/lists/:id`, `/concentration`, `/chains` and portfolio pages as
the other filters do.

### FR-007

The concentration page SHALL offer **CEO style** as a Group by lens (single-valued).

### FR-008

The stock CSV export and backup SHALL carry a `ceo_style` column (current style); the JSON backup
SHALL carry every CEO row (new `BackupV9`), without user ids.

### FR-009

Deleting a stock SHALL delete its CEO rows.

### FR-010

The labels, the style names and every message SHALL exist in English and Thai; stored values stay
canonical.

## Non-Functional Requirements

### NFR-001

**Performance** — Add, edit and delete answer in p95 under 300 ms on the API with 40 rows on the
stock; a filter or regroup by CEO style sends no request (as other lenses).

### NFR-002

**Privacy** — Every row carries the user id and is read only by its owner; another user's stock
or row is `404 not_found`. CEO names and notes never appear in logs.

### NFR-003

**Accessibility** — The section and its dialogs meet WCAG AA in light and dark, work by keyboard
only, and fit 360 px wide, like the Thesis section.

### NFR-004

**Integrity** — Text is rendered as text only. A write is atomic. Migration leaves existing data
unchanged.

## Constraints

- Postgres through the API only; RLS on, no policy; migration through the Supabase CLI.
- The style list lives in `@investhesis/domain` and is shared by the API and the web.
- Test ids use the next free range, `TC-U/A/C/E-24xx`.

## Out of Scope

- CEO data from a provider or lookup; import of CEO columns.
- Several CEOs in one year; start and end dates inside a year.
- Custom style names added by the investor.
- A cross-stock CEO journal page; CEO photos, pay or tenure analytics.
- Charts of the history.
