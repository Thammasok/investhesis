---
version: 1.0
status: approved
date: 2026-12-10
requires: requirements.md
---

# System Design: CEO Style

A dated-entry slice modelled on the [Thesis log](../../thesis-log/v1.0/design.md) (table, module,
section, dialogs, Undo) plus one derived lens on the stock, modelled on how `portfolios` is
derived inside `GET /stocks`. No new infrastructure, no external service.

## Architecture Overview

```mermaid
flowchart LR
  Web["apps/web<br/>features/ceo + stock page section"] -->|"/stocks/:id/ceo-years"| API["apps/api<br/>modules/ceo"]
  Web -->|"GET /stocks (ceoStyle)"| Stocks["modules/stocks"]
  API --> DB[("app.ceo_years")]
  Stocks -->|"latest-year sub-select"| DB
  Dom["packages/domain<br/>CEO_STYLES, ceoYearInput, lens, filter, backup"] --- Web
  Dom --- API
```

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/ceo.ts` | `CEO_STYLES`, `CeoYear` type, `ceoYearInput({ currentYear })` / `ceoYearPatch({ currentYear })` (strict, code-point lengths, CRLF normalised, empty note is `null`), `latestCeoYear(now)` |
| `packages/domain` lens | `ceoStyle` lens in `CONCENTRATION_LENSES` (single), which gives the filter automatically through `STOCK_FILTERS`; `GroupableStock.ceoStyle` |
| `packages/domain/src/export.ts` | `ceo_style` in `EXPORT_ONLY_HEADERS`, `BackupV9` (`BackupV8` + `ceoYears`), `Backup` = V9 |
| Migration `*_ceo_years.sql` | Table, CHECKs, unique `(stock_id, year)`, composite FK cascade, ordering index, RLS on, no policy |
| `apps/api/src/modules/ceo/` | `ceo.routes.ts` -> `ceo.service.ts` -> `ceo.repository.ts`; list, create, patch, delete, restore |
| `modules/stocks` | Adds `ceoStyle` to every stock read through one indexed sub-select; the key is unknown on `POST`/`PATCH /stocks` |
| `modules/exports` | `listCeoYearsForUser` feeds `BackupV9`; CSV writes the current style |
| `apps/web/src/features/ceo/` | `CeoSection` (Suspense + Await, skeleton, load error with Retry), `CeoPanel` (dialogs, Undo, focus), `CeoDialog`, `CeoDeleteDialog`, `ceo-form-model.ts`, `ceo-actions.ts` |
| Web wiring | stock detail loader returns `ceoYears` unawaited; action intents `add-ceo-year`, `edit-ceo-year`, `delete-ceo-year`, `restore-ceo-year`; `lenses`/`ceo` catalogues in `en` and `th`; the style filter label and the Group by option come from the lens |

## Data Model

```
app.ceo_years
  id          uuid pk default gen_random_uuid()
  user_id     uuid not null
  stock_id    uuid not null
  year        smallint not null check (year between 1900 and 2200)   -- upper bound by the clock in the service
  ceo_name    text not null check (char_length(ceo_name) between 1 and 100)
  style       text not null check (style in ('founder_led','professional_manager','turnaround',
                                             'operator','visionary','financial_engineer','other'))
  note        text check (char_length(note) between 1 and 1000)
  created_at  timestamptz not null default now()
  updated_at  timestamptz not null default now()
  unique (stock_id, year)
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
index ceo_years_user_stock_year on (user_id, stock_id, year desc)
RLS on, no policy.
```

Stored style values are canonical snake_case keys; the labels (`Founder-led` and so on) are
catalogue text in both languages ([FR-010](requirements.md#fr-010)). The derived field is

```
stock.ceoStyle = (select style from app.ceo_years c
                  where c.stock_id = stocks.id and c.user_id = stocks.user_id
                  order by year desc limit 1)            -- null when no row
```

## API Contracts

All routes need a bearer token and scope by `identity.userId`; another user's stock or row is
`404 not_found` ([NFR-002](requirements.md#nfr-002)).

### List

- **Method / Path** — `GET /stocks/{stockId}/ceo-years`
- **Response 200** — `{ items: CeoYear[] }`, newest year first

```json
{ "items": [{ "id": "uuid", "stockId": "uuid", "year": 2024, "ceoName": "Jane Doe",
              "style": "turnaround", "note": null,
              "createdAt": "2026-12-10T00:00:00Z", "updatedAt": "2026-12-10T00:00:00Z" }] }
```

- **Errors** — 401, 404

### Create

- **Method / Path** — `POST /stocks/{stockId}/ceo-years`
- **Request** — `{ year, ceoName, style, note? }` (strict)
- **Response 201** — `CeoYear`
- **Errors** — 400 `validation_failed` (paths `year`, `ceoName`, `style`, `note`; unknown key); 404; 409 `ceo_year_exists` with `existingId` ([FR-002](requirements.md#fr-002))

### Patch

- **Method / Path** — `PATCH /stocks/{stockId}/ceo-years/{ceoYearId}`
- **Request** — any of `year`, `ceoName`, `style`, `note` (`null` clears the note); the service merges into the stored row and re-parses, writes (and moves `updated_at`) only when something differs
- **Errors** — 400, 404, 409 `ceo_year_exists` when the new year is taken

### Delete and restore

- `DELETE /stocks/{stockId}/ceo-years/{ceoYearId}` -> 200 `{ snapshot: CeoYear }`
- `POST /stocks/{stockId}/ceo-years/restore` `{ entry }` -> 201 `CeoYear` with id and times kept; 409 `ceo_year_exists` if the year was refilled meanwhile; 404 if the stock is gone ([FR-004](requirements.md#fr-004))

### Existing routes changed

- `GET /stocks`, `GET /stocks/{id}` add `ceoStyle: string | null` ([FR-005](requirements.md#fr-005)); `POST` and `PATCH /stocks` reject the key (400).
- `GET /exports/backup.json` is `BackupV9` (`formatVersion: 9`, adds `ceoYears` ordered by stock id then year descending, no user id); `GET /exports/backup.csv` gains `ceo_style` ([FR-008](requirements.md#fr-008)). Import maps `ceo_style` as a known, unmapped, ignored header, like `held`.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Where current style lives | Stored column on `stocks` kept by triggers or `syncHolding`-style writes; derived sub-select | Derived sub-select in the stocks read | One source of truth, no drift, no business logic in triggers; same pattern as `portfolios`; the index makes it one probe per stock |
| ADR-002: Style as a lens | New standalone filter code; reuse `CONCENTRATION_LENSES` | Add `ceoStyle` to `CONCENTRATION_LENSES` | The filter, Group by, Not set handling and counts then come from the existing generic code ([FR-006](requirements.md#fr-006), [FR-007](requirements.md#fr-007)). It is not in `lens_sources` and not in `StockInput`, since it is derived |
| ADR-003: Style values | Free text; fixed keys in the domain | Fixed keys in `CEO_STYLES`, CHECK in the DB, labels in catalogues | Filterable, groupable, Thai and English labels. A later change to the list is a migration plus a domain edit |
| ADR-004: Year uniqueness | Many rows per year; one per year | One per `(stock, year)` | Owner decision; keeps "history each year" a simple list and the latest year unambiguous |
| ADR-005: Year upper bound | DB CHECK only; clock in service | Clock in the service (`latestCeoYear(now)` = year of now + 14 h in UTC, as the Thesis date) plus a loose DB bound | A Bangkok user is never refused for the current year; the schema cannot see the clock |
| ADR-006: Body validation place | Static route schema; service | Service, with the domain schema (as theses) | The year bound depends on `now` |
| ADR-007: Backup and CSV | Extend `BackupV8` in place; new version | `BackupV9`; `ceo_style` as an export-only CSV column | Backups are versioned and strict; the derived style needs no import path |
| ADR-008: Section loading | Await in the loader; stream | Stream as an unawaited promise next to the other sections | A CEO failure never reaches `RouteError`; matches Thesis and Relations |
| ADR-009: Logs | Log fields | Redact `ceoName`; `note` already redacted | No name or note reaches a log line ([NFR-002](requirements.md#nfr-002)) |

## Dependencies

- **Zod, Drizzle on `pg`, Fastify, shadcn `Dialog`, `AlertDialog`, `Select`, `Textarea`, sonner** — all already in the repo; no new package.
- **Existing seams** — `lockChains`-style locking is not needed: a write touches one stock's rows and the unique index settles a race (the loser gets 409).

## Risks and notes for the plan

- The filter sheet has a fixed section count and tests assert 18/19 sections and the filter order; adding a lens changes them. The plan must update those tests and the `STOCK_FILTERS` documentation in `CLAUDE.md`.
- The Group by lens count (16) and the order in `CONCENTRATION_LENSES` are asserted in tests; place `ceoStyle` last of the single-valued lenses and update them.
- `EXPORT_ONLY_HEADERS` growing changes the CSV column count (26 -> 27) asserted in the stock-shares and export tests.
- A new `TIMING` budget is not needed; NFR-001 is covered by an API timing test in the quiet pass.
