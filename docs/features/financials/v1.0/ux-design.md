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
  ([Data tables v1.0](../../data-tables/v1.0/requirements.md)). The tree rows follow the
  disclosure pattern of the concentration `GroupTable`.
- The import steps follow the stock import wizard (`features/imports/`): files, review, done.
- The switches are the single-choice `ToggleGroup` of the Lanes | Graph switch.

`.claude/design/` holds no mockup, so every new screen and state is specified here. Screen texts
and starter-tree names come from the `financials` catalogue in English and Thai. Labels that came
from a file are shown as stored ([FR-017](requirements.md#fr-017)). The figures below are ADBE's,
from the owner's example files.

Revised on 2026-12-11 for the full tree, TTM and the multi-file import.

## Screens in Scope

- **Financials tab** — on `/stocks/:id?tab=financials`, the fourth tab of the stock page after
  Overview, Transactions and CEO history ([Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md)), holding one full-width card
  ([FR-005](requirements.md#fr-005)..[FR-008](requirements.md#fr-008)).
- **Period menu** — Edit period and Delete period, in each period column header.
- **Period dialog** — Add period and Edit period, with TTM ([FR-012](requirements.md#fr-012),
  [FR-014](requirements.md#fr-014)).
- **Delete period** — confirm and Undo ([FR-013](requirements.md#fr-013)).
- **Import dialog** — files, review, done ([FR-009](requirements.md#fr-009)..[FR-011](requirements.md#fr-011)).
- **Delete stock dialog** — one more sentence ([FR-016](requirements.md#fr-016)).

## Lo-fi Wireframes

### Stock page tab list

<pre>
┌──────────────────────────────────────────────────────────────────────┐
│ ☆ ADBE Adobe Inc.                              [✎ Edit]  [⋯]         │
│ US · NASDAQ · USD                                                    │
├──────────────────────────────────────────────────────────────────────┤
│  Overview   Transactions   CEO history  [ Financials ]               │  ← tablist "Stock sections"
├──────────────────────────────────────────────────────────────────────┤
│  the Financials card below (?tab=financials)                         │
└──────────────────────────────────────────────────────────────────────┘
</pre>

- The tab list, its keyboard rules and its sideways scroll on a narrow Thai screen are those of
  Stock Detail Tabs v1.0 (R-7). The label is "Financials" / "งบการเงิน", from the `stocks`
  catalogue.
- The panel is labelled by its tab; the card keeps its own `h2` "Financials" as the focus target
  after a delete or an import.

### Financials tab (filled, desktop)

<pre>
┌───────────────────────────────────────────────────────────────────────────────────────┐
│ Financials                                                [⇪ Import]  [+ Add period]  │
│ [Income statement | Balance sheet | Cash flow]   [Annual | Quarterly]  [⊞ Expand all] │
│ USD · in thousands, except per-share and ratio figures · Yahoo Finance, 11 Dec 2026   │
├────────────────────────────────────┬────────────┬────────────┬────────────┬───────────┤
│ Breakdown                          │ TTM      ⋯ │ 2025-11-30⋯│ 2024-11-30⋯│ …     →   │
├────────────────────────────────────┼────────────┼────────────┼────────────┼───────────┤
│ ▸ Total Revenue                    │ 25,970,000 │ 23,769,000 │ 21,505,000 │           │
│ ▸ Cost of Revenue                  │ -2,791,000 │ -2,551,000 │ -2,358,000 │           │
│   Gross Profit                     │ 23,179,000 │ 21,218,000 │ 19,147,000 │           │
│ ▾ Selling, General and Admin…      │ -9,065,000 │ -8,061,000 │ -7,293,000 │           │
│     General and Administrative…    │ -1,918,000 │ -1,573,000 │ -1,529,000 │           │
│     Selling and Marketing Expen…   │ -7,147,000 │ -6,488,000 │ -5,764,000 │           │
│   …                                │            │            │            │           │
│   Diluted EPS                      │      17.92 │      16.70 │      12.36 │           │
│ ▸ Income Statement, Supplemental   │            │            │            │           │
│   Tax Rate, Calculated             │       0.22 │       0.18 │       0.20 │           │
│┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄│
│ Gross margin                       │     89.3 % │     89.3 % │     89.0 % │           │
│ Operating margin                   │     35.7 % │     36.6 % │     36.0 % │           │
│ Net margin                         │     28.0 % │     30.0 % │     25.9 % │           │
└────────────────────────────────────┴────────────┴────────────┴────────────┴───────────┘
  ▸/▾ = disclosure button   ⋯ = period menu   the box scrolls sideways; Breakdown stays
</pre>

- **Layout notes** — The card spans the panel's width. Row 1 of the toolbar holds the statement
  switch, the frequency switch and Expand all; it wraps at 360 px. Row 2 is the unit and source
  line. Rows follow the tree and start collapsed, as on Yahoo. A section header (for example
  `Income Statement, Supplemental`) shows a disclosure button and empty cells. The margin rows
  sit under a dashed separator, on the income statement only, with TTM included. TTM comes first,
  then periods newest first.
- **Shown rows** — An item appears in a frequency only when it or a descendant has a value
  there. For example, `Other Investment Income` exists only in ADBE's quarterly file.
- **Provenance** — The source line shows the newest `sourceNote` host and retrieval date among
  the shown periods ("Yahoo Finance, 11 Dec 2026"; the host `finance.yahoo.com` is shown as
  "Yahoo Finance", any other source as its host). It is omitted when no period has one. It is
  text, not a link.
- **Mixed currencies** — When the shown periods differ in currency, the line drops the currency
  and each period header shows its currency under the date.
- **Provider marker** — A `provider` value shows a small dot with an sr-only "from provider".
  There are none in v1.0, but the marker is built and tested.
- **User flow** — A switch updates the address (`fin`, `freq`) with no request. Moving to
  another tab and back keeps the statement, the frequency and the expanded rows (the panel stays
  mounted). The expanded rows
  are kept per statement across a frequency switch. Expand all opens every row of the current
  statement, and the button then reads Collapse all.

### Empty, loading, error

<pre>
Empty (this statement and frequency have no period):
┌──────────────────────────────────────────────────────────────┐
│ Financials                                                   │
│ [Income statement | Balance sheet | Cash flow] [Annual|Quarterly]
│                                                              │
│              No annual income statement yet                  │
│  Import Yahoo statement files (JSON) or a CSV, or add a      │
│  period by hand.                                             │
│                [⇪ Import]   [+ Add period]                   │
└──────────────────────────────────────────────────────────────┘
Loading:  the switches, then six skeleton rows (aria-busy)
Error:    alert "Couldn't load the financials." [Retry]  (the other tabs still work)
</pre>

- When the stock has no financials at all, the header actions move into the empty card, so each
  name appears once. Expand all is hidden while the table is empty.

### Phone (360 px)

<pre>
┌───────────────────────────────┐
│ Financials                    │
│ [⇪ Import] [+ Add period]     │
│ [Income | Balance | Cash flow]│
│ [Annual | Quarterly] [⊞]      │
│ USD · in thousands, except…   │
├───────────────┬───────────────┤
│ ▸ Total Rev…  │ TTM       ⋯ │→│
│               │  25,970,000 │ │
└───────────────┴───────────────┘
</pre>

- Below `sm` the switches use short labels, and Expand all is an icon button; the accessible
  name is always the full label. The pinned column is 144 px. A row's label is cut with an
  ellipsis and the full label is in its `title`. Indent is 0.75 rem per level below `sm` and
  1 rem from `sm`. From `sm` the pinned column is 288 px.

### Period dialog (Add and Edit)

<pre>
┌ Add period ──────────────────────────────────────────────┐
│ Statement  (•) Income  ( ) Balance sheet  ( ) Cash flow   │  ← Add only; text in Edit
│ Frequency  (•) Annual  ( ) Quarterly                      │
│ Period     (•) Ending [ 2026-11-30 ]   ( ) TTM            │
│ Label [ FY2026 ]       Currency (•) USD ( ) THB           │
│ Values in full units, not thousands                       │
│ [ 🔍 Find a line item                                  ]  │
│ ──────────────────────────────────────────────────────── │
│ Total Revenue                       [ 23769000000      ]  │
│   Business Revenue                  [                  ]  │
│ Cost of Revenue                     [ -2551000000      ]  │
│ …                                                         │
│ Income Statement, Supplemental          (heading)         │
│   Total Revenue as Reported, Supp…  [                  ]  │
│                                  [Cancel] [Add period]    │
└───────────────────────────────────────────────────────────┘
Error on Period, taken: "2025-11-30 is already there. Edit it instead."
Error on Period, TTM taken: "This statement already has a TTM column. Edit it instead."
Error on a value: "Enter a number, for example 1234.56 or -1200"
</pre>

- **Item list** — the stock's tree for the statement, or the starter tree (Thai names in Thai)
  when the stock has none. It is indented by depth, and section headers are text without an
  input. The search box filters by label and keeps each match's ancestors visible as context.
- **User flow** — Add opens on the statement and frequency on screen. TTM is offered unless
  the statement and frequency already have one. Edit shows the stored values in full units and
  scrolls to the first item with a value; emptying a field removes that value. A taken period is
  checked on the client and again on a 409.

### Delete period

`AlertDialog`: "Delete the 2025-11-30 annual income statement?" (or "Delete the TTM annual
income statement?") with the body "Its 58 values are deleted. You can undo this for a few
seconds." Cancel has initial focus and Delete uses `SOLID_DESTRUCTIVE_LIGHT`. Then a toast
"Period deleted" with Undo for 5000 ms.

### Import dialog

<pre>
Step 1 — files
┌ Import financials ──────────────────────────────────────────┐
│ Files  [ Choose up to 3 files (JSON or CSV) ]                │
│        ADBE_income_statement.json   Income statement   ✕     │
│        ADBE_balance_sheet.json      Balance sheet      ✕     │
│        ADBE_cash_flow.json          Cash flow          ✕     │
│ Templates  [↓ JSON] [↓ CSV]   for [Income statement ▾]       │
│ ── only when a CSV is chosen ──                              │
│ adbe-q.csv:  Statement [Income ▾]  Frequency (•)A ( )Q       │
│ Figures in  ( ) Units (•) Thousands ( ) Millions             │
│ Currency    (•) USD ( ) THB                                  │
│ JSON files carry their own unit; per-share and ratio rows    │
│ are never scaled.                                            │
│                                     [Cancel] [Preview]       │
└──────────────────────────────────────────────────────────────┘

Step 2 — review
┌ Import financials ──────────────────────────────────────────┐
│ 31 new periods · 2,096 new values · 0 changed · 232 new rows │
│ ▾ Income statement — ADBE_income_statement.json              │
│     11 periods (TTM, 4 annual, 5 quarterly) · 598 values     │
│ ▸ Balance sheet — ADBE_balance_sheet.json   · 890 values     │
│ ▸ Cash flow — ADBE_cash_flow.json           · 608 values     │
│ ┌ Errors ─────────────────────────────────────────────────┐ │
│ │ ADBE_cash_flow.json: this file is for MSFT, not ADBE.     │ │
│ └───────────────────────────────────────────────────────────┘ │
│ ┌ Changed values (re-import) ──────────────────────────────┐ │
│ │ Income · Annual · 2024-11-30                               │ │
│ │ Total Operating Profit/Loss   7,741,000 → 6,741,000        │ │
│ └───────────────────────────────────────────────────────────┘ │
│ Warnings: 1 unknown field skipped (show)                     │
│              [Back] [Cancel] [Import] (disabled: fix errors) │
└──────────────────────────────────────────────────────────────┘

Step 3 — done:  the dialog closes, a toast "Imported 31 periods · 2,096 values", the tab
                re-reads, and the view moves to the first imported statement.
</pre>

- **Files** — each chosen file shows the statement read from its `statement` field (JSON), or
  a statement picker (CSV). A file can be removed. A fourth file is refused with "Choose up to
  3 files". The unit, currency and frequency options show only when a CSV is chosen.
- **Review** — counts are given per file and in total. Changed values are grouped by statement,
  frequency and period, shown in thousands like the table, at most 200 per file with "and N
  more". Errors are listed first, at most 50 with "and N more", each with its file and place.
  Warnings are collapsed.
- **User flow** — Preview sends every file. Any error keeps Import disabled, and Back returns to
  step 1 with the files and options kept. Import re-sends the same files. A 422 or a network
  error shows an `Alert` in the step and changes nothing.

### Delete stock dialog

"This also deletes its N financial periods" joins the thesis and relations sentences. It is left
out when N is 0 or unknown.

## Hi-fi Component Specs

### Financials tab

#### Layout

- **Wrapper** — a `Card` with `aria-labelledby`. `CardTitle` is an `h2` "Financials" with
  `tabIndex={-1}`, so focus can go there after a delete with no neighbour or after an import.
  `CardAction` holds Import and Add period.
- **Toolbar** — `flex flex-wrap items-center gap-2`, holding the statement switch, the frequency
  switch and Expand all (`ms-auto` from `sm`). The unit and source line is a `p` with
  `text-xs text-muted-foreground`.
- **Table** — `DataTable` with an sr-only caption ("Annual income statement, ADBE"). The first
  column holds row headers (`th scope="row"`). The box scrolls sideways and is a tab stop only
  while it overflows (`keyboardScroll`).
- **Responsive** — below `sm`: short labels, an icon Expand all, and a 144 px pinned column.
  From `sm`: one toolbar line and a 288 px pinned column. About five periods fit at 1280 px
  before the box scrolls.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Import / Add period | `Button` | outline / sm | `UploadIcon`, `PlusIcon` | default, hover, focus |
| Statement / frequency switch | `ToggleGroup` (`multiple`, holds one, `aria-pressed`, as `ViewSwitch`) | outline / sm | `flex-wrap` | pressed, unpressed, focus |
| Expand all | `Button` | ghost / sm (icon-sm below `sm`) | `ChevronsUpDownIcon`, `aria-pressed` | collapsed, expanded, focus |
| Unit and source line | `p` | — | `text-xs text-muted-foreground` | static |
| Period header | `th` with `time` (or "TTM") + label + `DropdownMenu` trigger | ghost / icon-sm (`MoreHorizontalIcon`, name "Actions for 2025-11-30") | `text-end tabular-nums whitespace-nowrap`, label `text-xs text-muted-foreground` | default, menu open, focus |
| Tree cell | `th scope="row"` with a disclosure `Button` | ghost / icon-xs (`ChevronRightIcon`, `rotate-90` when open, `motion-reduce:transition-none`) | `style={{'--depth': depth}}`, `ps-[calc(var(--depth)*1rem)]`, label `truncate text-sm font-normal`; depth 0 `font-medium`; a leaf without a button keeps the button's width as space | collapsed, expanded, focus |
| Value cell | `td` | — | `text-end tabular-nums whitespace-nowrap text-sm`; absent `--` in `text-muted-foreground` with sr-only "not set" | value, absent, provider |
| Margin rows | `tr` | — | `italic`, a dashed `border-t` on the first | value, absent |
| Provider marker | `span` + `Tooltip` | — | `size-1.5 rounded-full bg-muted-foreground ms-1` | static |
| Empty / Loading / Error | as the Thesis section | — | `financials` catalogue | empty, loading, failed |

#### Accessibility

- **Contrast** — `foreground` and `muted-foreground` on `card` and on the pinned cell's opaque
  background, already measured by the data-table specs. The chevron is an icon on a ghost button
  with a 3:1 focus ring.
- **ARIA roles** — The table is a `region` named by its caption. The disclosure button is named
  "Expand Total Revenue" or "Collapse Total Revenue", with `aria-expanded`. Each row header carries
  `aria-level={depth + 1}`, so a screen reader announces the nesting. The switches are named
  groups ("Statement", "Period"). The skeleton is `aria-busy`, and the load error is
  `role="alert"`.
- **Keyboard navigation** — From the selected Financials tab, Tab reaches the panel. Tab order:
  Import, Add period, statement switch, frequency switch,
  Expand all, the table box (when it overflows), each disclosure button in row order, then each
  period menu button. Enter or Space toggles a row, and focus stays on its button.

### Period dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog`, `sm:max-w-xl` | — | `max-h-[90svh]` with a flex column; only the item list scrolls | open, saving, error |
| Statement / Frequency / Currency | `RadioGroup` in `Field` with a legend | — | `flex flex-wrap gap-3` | default, focus (Edit: statement and frequency as text) |
| Period | `RadioGroup` (Ending / TTM), plus `Input type="date"` enabled for Ending | — | `w-40`, `max` = today | default, focus, error, TTM taken (option disabled with its reason) |
| Label | `Input` | default | `w-32`, `maxLength=20` | default, focus, error |
| Find | `Input type="search"` | default | `SearchIcon` in an `InputGroup` | empty, filtering, no match ("No line item matches") |
| Item row | `FieldLabel` + `Input inputMode="decimal"`, or a section heading `p` | default | `grid grid-cols-[1fr_11rem]` from `sm`, stacked below; indent `ps-[calc(var(--depth)*0.75rem)]` | default, focus, error, cleared |
| Hint | `FieldDescription` | — | "Values in full units, not thousands" | static |
| Form error | `Alert` | default | `TriangleAlertIcon` | server or network failure |
| Cancel / Save | `Button` in `DialogFooter` | outline / default | spinner `motion-reduce:animate-none`; busy button `aria-disabled` | default, loading |

- **Focus** — Add starts on Period. Edit starts on the first item with a value. A failed submit
  clears the search and moves focus to the first field with an error. Ctrl/⌘ + Enter submits.
  Esc closes, and focus returns to the opener: the Add ref, or `data-period-menu=<id>` after the
  re-read.

### Import dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog`, `sm:max-w-2xl` | — | `max-h-[90svh] overflow-y-auto` | files, previewing, review, importing, error |
| Files | `Input type="file" multiple` `accept=".json,.csv,application/json,text/csv"`, plus a list (`ul`) with a remove `Button` (ghost / icon-sm, "Remove ADBE_cash_flow.json") | default | — | empty, chosen, too many |
| CSV options | a `Select` (statement) and a `RadioGroup` (frequency) per CSV file, then unit and currency `RadioGroup`s | — | shown only with a CSV | default, focus |
| Template | a `Select` (statement) + two `Button`s | link / sm | `DownloadIcon`, through `api.download` + `saveFile` | default, busy (`aria-disabled`) |
| Summary | `p role="status"` | — | `text-sm` | static |
| Per-file block | `Collapsible` with a trigger button | — | trigger `text-sm font-medium` | open, closed |
| Errors / warnings | `Alert` with a list | default | error icon `text-destructive`, text `text-foreground` | errors, warnings, none |
| Changed values | `ul` grouped per period | — | `text-sm tabular-nums`, `→` `aria-hidden`, sr-only "from X to Y" | static |
| Back / Cancel / Preview / Import | `Button` | outline / default | spinner `motion-reduce:animate-none`; Import `aria-disabled` with its reason in `aria-describedby` while errors exist | default, loading, disabled |

- **Focus** — starts on Files. After Preview, focus goes to the summary (`tabIndex={-1}`). Back
  returns focus to Files. After Import the dialog closes and focus goes to the card heading
  once the re-read is in.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of status | The unit (thousands) can be missed, and so can where the data came from | 3 | A unit and source line sits right above the table, and the dialog says values are in full units |
| 2 | Match with real world | Readers know Yahoo's layout | 1 | The same tree, labels, signs, TTM-first columns and collapsed start |
| 3 | User control | An import can overwrite many values | 3 | The review lists every changed value before writing; a delete has Undo |
| 5 | Error prevention | A file for the wrong stock, or two files for the same statement | 3 | `ticker_mismatch` and `duplicate_statement` block the import, naming the file |
| 5 | Error prevention | A wrong scale on a CSV | 2 | JSON carries its unit; for CSV the unit is chosen on step 1 and the review shows values in the table's unit |
| 7 | Flexibility | 100+ inputs in the edit dialog | 2 | Search by label, and Edit opens on the first item with a value |
| 8 | Minimalist design | 108 balance-sheet rows at once overwhelm | 2 | Rows start collapsed, with an Expand all |

Each score-3 issue is resolved in the design above, and no issue scores 4.

### Accessibility Audit

- **WCAG AA** — Every pair reuses tokens already measured in the Thesis, data-table and import
  specs. New states go into `FIN_STATES` for the axe and 360 px walkers in light, dark, Thai
  light and Thai dark.
- **Keyboard flow** — Confirmed on paper for the section, the tree, the menus, both dialogs and
  Undo, and automated in `fin-keyboard.spec.ts`.
