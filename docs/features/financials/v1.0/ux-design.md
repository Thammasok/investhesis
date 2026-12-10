---
version: 1.0
status: approved
date: 2026-12-11
requires: design.md
---

# UX/UI Design: Financials

This slice reuses existing patterns and adds no colour token:

- The section card, skeleton, load error, dialogs, Undo toast and focus rules follow the Thesis
  section ([Thesis log ux-design](../../thesis-log/v1.0/ux-design.md#hi-fi-component-specs)).
- The table is the shared `DataTable` with a pinned first column
  ([Data tables v1.0](../../data-tables/v1.0/requirements.md)).
- The import steps follow the stock import wizard (`features/imports/`): file, review, done.
- The switches are the single-choice `ToggleGroup` used by the Lanes | Graph switch on `/chains`.

`.claude/design/` holds no mockup, so every new screen and state is specified here. Every text
is catalogue text (`financials` namespace) in English and Thai
([FR-017](requirements.md#fr-017)).

## Screens in Scope

- **Financials section** — on `/stocks/:id`, full width below the page grid
  ([FR-005](requirements.md#fr-005)..[FR-008](requirements.md#fr-008)).
- **Period menu** — Edit period, Delete period, in each period column header.
- **Period dialog** — Add period and Edit period ([FR-012](requirements.md#fr-012),
  [FR-014](requirements.md#fr-014)).
- **Delete period** — confirm and Undo ([FR-013](requirements.md#fr-013)).
- **Import dialog** — file, review, done ([FR-009](requirements.md#fr-009)..[FR-011](requirements.md#fr-011)).
- **Delete stock dialog** — one more sentence ([FR-016](requirements.md#fr-016)).

## Lo-fi Wireframes

### Financials section (filled, desktop)

<pre>
┌──────────────────────────────────────────────────────────────────────────────┐
│ Financials                                       [⇪ Import]  [+ Add period]  │
│ [Income statement | Balance sheet | Cash flow]          [Annual | Quarterly] │
│ USD · in thousands, except per-share figures                                 │
├──────────────────────────┬─────────────┬─────────────┬─────────────┬─────────┤
│ Breakdown                │ 2025-11-28 ⋯│ 2024-11-29 ⋯│ 2023-12-01 ⋯│ …  →    │
│                          │ FY2025      │ FY2024      │ FY2023      │         │
├──────────────────────────┼─────────────┼─────────────┼─────────────┼─────────┤
│ Total Revenue            │  23,769,000 │  21,505,000 │  19,409,000 │         │
│ Cost of Revenue          │   2,716,000 │   2,358,000 │   2,354,000 │         │
│ Gross Profit             │  21,053,000 │  19,147,000 │  17,055,000 │         │
│ …                        │             │          -- │             │         │
│ Diluted EPS              │       16.70 │       12.36 │       11.82 │         │
│┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄│
│ Gross margin             │      88.6 % │      89.0 % │      87.9 % │         │
│ Operating margin         │      36.0 % │      31.0 % │      34.3 % │         │
│ Net margin               │      30.0 % │      25.9 % │      28.0 % │         │
└──────────────────────────┴─────────────┴─────────────┴─────────────┴─────────┘
  ⋯ = period menu (Edit period, Delete period)      the box scrolls sideways; Breakdown stays
</pre>

- **Layout notes** — The card spans the page width below the grid. Above the table there are two
  rows: the statement switch on the left and the frequency switch on the right (they wrap at
  360 px), then the unit line. The line items keep the [FR-003](requirements.md#fr-003) order.
  The margin rows sit under a dashed separator and appear on the income statement only. Periods
  run newest first, left to right, as on Yahoo.
- **Mixed currencies** — when the shown periods differ in currency, the unit line reads "In
  thousands, except per-share figures" and each period header shows its currency under the
  label.
- **Provider marker** — a `provider` value (none exist in v1.0) shows a small dot after the
  number, with a tooltip and an sr-only "from provider". Manual values have no marker, so the
  table looks like Yahoo's.
- **User flow** — A switch updates the address (`fin`, `freq`) and redraws with no request.
  Import or Add period opens a dialog. After a save, the new or edited period's column is
  scrolled into view and its menu button takes focus.

### Empty, loading, error

<pre>
Empty (this statement and frequency have no period):
┌──────────────────────────────────────────────────────────────┐
│ Financials                                                   │
│ [Income statement | Balance sheet | Cash flow] [Annual|Quarterly]
│                                                              │
│              No annual income statement yet                  │
│   Import a CSV or JSON file, or add a period by hand.        │
│                [⇪ Import]   [+ Add period]                   │
└──────────────────────────────────────────────────────────────┘
Loading:  the switches, then six skeleton rows (aria-busy)
Error:    alert "Couldn't load the financials." [Retry]  (the rest of the page still works)
</pre>

- When the stock has no financials at all, the header actions move into the empty card, so each
  name appears once, as on an empty list page. When another statement has data, the header keeps
  its actions and the empty card shows text only.

### Phone (360 px)

<pre>
┌───────────────────────────────┐
│ Financials                    │
│ [⇪ Import] [+ Add period]     │
│ [Income | Balance | Cash flow]│
│ [Annual | Quarterly]          │
│ USD · in thousands, except…   │
├─────────────┬─────────────────┤
│ Breakdown   │ 2025-11-28 ⋯ │→ │
│ Total Reve… │   23,769,000 │  │
└─────────────┴─────────────────┘
</pre>

- Below `sm` the switch items use their short labels (`Income`, `Balance`, `Cash flow`). The
  accessible name is always the full label. The pinned Breakdown column is 128 px with the name
  cut by an ellipsis, and the full name is in a `title` and the row header text. From `sm` it is
  224 px.

### Period dialog (Add and Edit)

<pre>
┌ Add period ─────────────────────────────────────┐
│ Statement   (•) Income  ( ) Balance  ( ) Cash flow│  ← Add only; read-only text in Edit
│ Frequency   (•) Annual  ( ) Quarterly             │
│ Period end  [ 2025-11-28 ]   Label [ FY2025   ]   │
│ Currency    (•) USD  ( ) THB                      │
│ Values in full units, not thousands               │
│ ─────────────────────────────────────────────────│
│ Total Revenue            [ 23769000000        ]   │
│ Cost of Revenue          [                    ]   │
│ …                                                 │
│ Diluted EPS              [ 16.70              ]   │
│                            [Cancel] [Add period]  │
└───────────────────────────────────────────────────┘
Error on Period end, taken: "FY2025 (2025-11-28) is already there. Edit it instead."
Error on a value: "Enter a number, for example 1234.56 or -1200"
</pre>

- **User flow** — Add opens on the statement and frequency on screen. The value list follows
  the chosen statement; values already typed for another statement are kept while the dialog
  is open but not sent. Edit shows the stored values in full units (`decimalForInput`), and
  emptying a field removes that value. The dialog checks a taken end date on the client (the
  periods are on screen) and again on a 409.

### Delete period

`AlertDialog`: "Delete the FY2025 annual income statement?" with the body "Its 15 values are
deleted. You can undo this for a few seconds." Cancel has initial focus and Delete uses
`SOLID_DESTRUCTIVE_LIGHT`. Then a toast "Period deleted" with Undo for 5000 ms.

### Import dialog

<pre>
Step 1 — file
┌ Import financials ───────────────────────────────┐
│ File        [ Choose CSV or JSON file ]  adbe.csv│
│ Templates   [↓ CSV] [↓ JSON]                      │
│ ── CSV only ──                                    │
│ Statement   (•) Income ( ) Balance ( ) Cash flow  │
│ Frequency   (•) Annual ( ) Quarterly              │
│ Currency    (•) USD ( ) THB                       │
│ ──                                                │
│ Figures in  (•) Units ( ) Thousands ( ) Millions  │
│             Per-share figures are never scaled.   │
│                          [Cancel] [Preview]       │
└───────────────────────────────────────────────────┘

Step 2 — review
┌ Import financials ───────────────────────────────┐
│ 2 new periods · 30 new values · 3 changed · 4 same│
│ ⚠ 1 warning   ✖ 1 error                           │
│ ┌ Errors ───────────────────────────────────────┐ │
│ │ Row 4, column 3: "12,3a" is not a number       │ │
│ └───────────────────────────────────────────────┘ │
│ ┌ Changed values ───────────────────────────────┐ │
│ │ Income · Annual · 2024-11-29                   │ │
│ │ Total Revenue   21,505,000 → 21,600,000        │ │
│ └───────────────────────────────────────────────┘ │
│ Warnings: Row 7 "Deferred Revenue" is not a known  │
│ line item and is skipped. The TTM column is skipped│
│             [Back] [Cancel] [Import] (disabled: fix│
│                                       the errors)  │
└───────────────────────────────────────────────────┘

Step 3 — done:  dialog closes, toast "Imported 2 periods · 33 values", the section re-reads,
                and the view switches to the first imported statement and frequency.
</pre>

- **Layout notes** — The CSV-only fields show only when the file is CSV (decided by extension
  and re-checked by the server). Changed values are grouped by statement, frequency and period,
  and are shown in thousands like the table. The error list caps at 50 lines with "and N more".
- **User flow** — Preview sends the file. Errors keep Import disabled, and Back returns to step
  1 with the file and options kept. Import re-sends the same `File`. A 422 or network error
  shows an `Alert` in the step and changes nothing.

### Delete stock dialog

The sentence "This also deletes its N financial periods" joins the thesis and relations
sentences. It is left out when N is 0 or the count is unknown.

## Hi-fi Component Specs

### Financials section

#### Layout

- **Wrapper** — `Card` with `aria-labelledby`. `CardTitle` is an `h2` "Financials" with
  `tabIndex={-1}` (focus target after a delete with no neighbour, or after an import). The
  `CardAction` holds Import and Add period.
- **Toolbar** — `flex flex-wrap items-center justify-between gap-2`: statement switch, then
  frequency switch. The unit line is a `p` with `text-xs text-muted-foreground`.
- **Table** — `DataTable` with `stickyHeader={false}`, caption sr-only "Annual income
  statement, ADBE". The first column is a row header (`th scope="row"`). The box scrolls
  sideways and stays a tab stop only while it overflows (`keyboardScroll`, as the import
  preview).
- **Responsive** — `< sm`: short switch labels, the pinned column at 128 px, the header actions
  wrap under the title. `sm`: one toolbar line, pinned at 224 px. `lg`: the same; about six
  periods fit at 1280 px before scrolling.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Import | `Button` | outline / sm | `UploadIcon` | default, hover, focus |
| Add period | `Button` | outline / sm | `PlusIcon` | default, hover, focus |
| Statement switch | `ToggleGroup` (`multiple`, holds one, `aria-pressed` items, as `ViewSwitch`) | outline / sm | `flex-wrap` | pressed, unpressed, focus |
| Frequency switch | `ToggleGroup`, same | outline / sm | — | pressed, unpressed, focus |
| Unit line | `p` | — | `text-xs text-muted-foreground` | static |
| Period header | `th` with `time` + label + `DropdownMenu` trigger | ghost / icon-sm (`MoreHorizontalIcon`, name "Actions for FY2025") | `text-end tabular-nums whitespace-nowrap`, label `text-xs text-muted-foreground` | default, menu open, focus |
| Line-item cell | `th scope="row"` | — | `text-sm font-normal truncate`; totals (`totalRevenue`, `grossProfit`, `operatingIncome`, `netIncomeCommonStockholders`, `totalAssets`, `totalLiabilitiesNetMinorityInterest`, `stockholdersEquity`, `operatingCashFlow`, `freeCashFlow`) `font-medium` | static |
| Value cell | `td` | — | `text-end tabular-nums whitespace-nowrap text-sm`; absent `--` in `text-muted-foreground` with sr-only "not set" | value, absent, provider |
| Margin rows | `tr` | — | `italic`, dashed `border-t border-dashed` on the first | value, absent |
| Provider marker | `span` + `Tooltip` | — | `size-1.5 rounded-full bg-muted-foreground ms-1`, sr-only "from provider" | static |
| Empty / Loading / Error | as the Thesis section | — | texts from the `financials` catalogue | empty, loading, failed |

#### Accessibility

- **Contrast** — `foreground` and `muted-foreground` on `card` (already measured in the existing
  sections). The provider dot is decorative, with its text sr-only. The pressed toggle uses the
  existing `ViewSwitch` styles, which are already measured.
- **ARIA roles** — The table is a `region` named by its caption. Row headers name each value for
  a screen reader ("Total Revenue, 2025-11-28, 23,769,000"). The switches are named groups
  ("Statement", "Period"). The skeleton is `aria-busy` with sr-only text, and the load error is
  `role="alert"`.
- **Keyboard navigation** — Tab order: Import, Add period, statement switch, frequency switch,
  the table box (when it overflows), then each period menu button. The arrow keys move inside a
  switch. Esc closes a menu and focus returns to its trigger.

### Period dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog`, `sm:max-w-lg` | — | `max-h-[90svh]`; the value list is the only scrolling part (`overflow-y-auto`) | open, saving, error |
| Statement / Frequency / Currency | `RadioGroup` in `Field` (`role="radiogroup"`, legend) | — | `flex flex-wrap gap-3` | default, focus, disabled (Edit: statement and frequency are text) |
| Period end | `Input type="date"` in `Field` | default | `w-40`, `max` = today | default, focus, error |
| Label | `Input` | default | `w-32`, `maxLength=20` | default, focus, error |
| Value fields | `Input` (`inputMode="decimal"`) per line item, `FieldLabel` = the line-item name | default | grid `grid-cols-[1fr_12rem]` from `sm`, stacked below | default, focus, error, cleared |
| Hint | `FieldDescription` | — | "Values in full units, not thousands" | static |
| Form error | `Alert` | default | `TriangleAlertIcon` | server or network failure |
| Cancel / Save | `Button` in `DialogFooter` | outline / default | spinner `motion-reduce:animate-none`; busy button `aria-disabled` | default, loading |

- **Focus** — Add starts on Period end; Edit starts on the first value. Errors use `FieldError`,
  `aria-invalid` and `aria-describedby`. On a failed submit, focus goes to the first field with
  an error. Ctrl/⌘ + Enter submits. Esc closes, and focus returns to the opener: the Add ref, or
  the period menu found by `data-period-menu=<id>` after a re-read.

### Import dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog`, `sm:max-w-xl` | — | `max-h-[90svh] overflow-y-auto` | file, previewing, review, importing, error |
| File | `Input type="file"` `accept=".csv,.json,text/csv,application/json"` | default | — | empty, chosen, error |
| Template buttons | `Button` | link / sm | `DownloadIcon`, through `api.download` + `saveFile` | default, busy (`aria-disabled`) |
| Options | `RadioGroup`s in a `fieldset` | — | CSV-only group hidden for JSON | default, focus |
| Summary line | `p` with `role="status"` | — | `text-sm` | static |
| Errors / warnings | `Alert` with a list | default | error icon `text-destructive`, text `text-foreground` (tinted destructive text fails AA in light) | errors, warnings, none |
| Changed values | `ul` grouped per period | — | `text-sm tabular-nums`, `→` arrow `aria-hidden`, sr "from X to Y" | static |
| Back / Cancel / Preview / Import | `Button` | outline / default | spinner `motion-reduce:animate-none`; Import `aria-disabled` with the reason in `aria-describedby` when there are errors | default, loading, disabled |

- **Focus** — It starts on File. After Preview, focus goes to the summary line
  (`tabIndex={-1}`). Back returns to File. After Import the dialog closes and focus goes to the
  section heading once the re-read is in.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of status | The unit (thousands) is easy to miss, and a reader may take figures as full units | 3 | The unit line sits right above the table, and the period dialog says values are in full units |
| 2 | Match with real world | Readers know Yahoo's layout | 1 | Same rows, names and newest-first columns |
| 3 | User control | An import can overwrite many values | 3 | The review lists every changed value before writing; a delete has Undo |
| 5 | Error prevention | Wrong scale on import (thousands against units) | 3 | The scale choice is on step 1, the review shows values in the table's unit so a 1,000x slip is visible, and EPS is never scaled |
| 6 | Recognition over recall | Line-item keys are hard to remember | 2 | The CSV accepts English names, and the templates list every row |
| 9 | Error recovery | Cell errors in a large file | 2 | Each error gives its row, column and the bad text; Back keeps the file and options |

Each score-3 issue is resolved in the design above, and no issue scores 4.

### Accessibility Audit

- **WCAG AA** — Every pair reuses tokens already measured in the Thesis, data-table and import
  specs. New states go into `FIN_STATES` for the axe and 360 px walkers in light, dark, Thai
  light and Thai dark.
- **Keyboard flow** — Confirmed on paper for the section, menus, both dialogs and Undo, and
  automated in `fin-keyboard.spec.ts`.
