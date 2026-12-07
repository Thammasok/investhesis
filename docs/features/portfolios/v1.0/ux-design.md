---
version: 1.0
status: approved
date: 2026-12-07
requires: design.md
---

# UX/UI Design: Portfolios

As in the earlier slices, there are no mockups. The screens build on the `sidebar-08` shell, the
theme tokens in `apps/web/src/index.css` and the installed `ui/` components. **No new shadcn
component is needed**: this slice uses `card`, `badge`, `button`, `dialog`, `alert-dialog`,
`select`, `field`, `input`, `textarea`, `table`, `dropdown-menu`, `alert`, `skeleton`, `sonner`
and the shared `FilterToolbar`, `ScopeSelect` and `PageHeader`. No new colours or radii.

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists:
  page header and focus, loading, toasts, field and form errors, destructive confirm, the
  contrast rule;
- the **Money** pattern of [Holdings and Concentration](../../holdings-concentration/v1.0/ux-design.md):
  per-share prices up to 4 decimals (`$101.3333`), totals with 2 (`$1,520.00`), shares without
  trailing zeros, `tabular-nums` and right-aligned in tables, all through `lib/number-format.ts`;
- the **named container** pattern of Lists (card grid, `⋯` menu, name dialog that mounts its
  form with the dialog, `returnFocusTo`) and the **delete with Undo** pattern of chains
  (snapshot, 5000 ms toast);
- the Stock Shares stock page as it is today (Position card, Transactions card below Relations,
  buy/sell badges in pale emerald/red with the word, date picker and time field in the dialog).

## Screens in Scope

- **Sidebar entry "Portfolios"** — after Favorites, `BriefcaseIcon`, active on `/portfolios` and
  below ([FR-012](requirements.md#fr-012)).
- **Portfolios page** — `/portfolios`: card grid, empty, loading, error, limit
  ([FR-012](requirements.md#fr-012), [FR-019](requirements.md#fr-019)).
- **Portfolio dialog** — New portfolio and Edit (name, description, name taken)
  ([FR-001](requirements.md#fr-001), [FR-002](requirements.md#fr-002)).
- **Move all transactions dialog** ([FR-004](requirements.md#fr-004)).
- **Delete portfolio** — confirm, Undo, and the disabled reasons
  ([FR-003](requirements.md#fr-003), [OQ-2](requirements.md#oq-2)).
- **Portfolio detail page** — `/portfolios/:id`: summary, toolbar, holdings table / stacked rows,
  empty, no-rate note, not found ([FR-013](requirements.md#fr-013)).
- **Scope select and Filters sheet** — the Portfolios group and the Portfolio filter section
  ([FR-014](requirements.md#fr-014), [FR-015](requirements.md#fr-015)).
- **Stock page** — Position breakdown, Transactions Portfolio column and picker
  ([FR-016](requirements.md#fr-016)).
- **Transaction dialog and First buy card** — Portfolio select
  ([FR-005](requirements.md#fr-005), [FR-006](requirements.md#fr-006),
  [FR-008](requirements.md#fr-008)).

## Lo-fi Wireframes

### Portfolios page

<pre>
│ Portfolios                                                                         │
│ Portfolios                                                     [+ New portfolio]   │
│ Total at cost ฿2,145,881.95 · 3 portfolios                                         │
│ ┌ Dime ──────────────────────── [⋯] ┐ ┌ SBITO ─────────────────────── [⋯] ┐        │
│ │ US growth names                   │ │                                   │        │
│ │ 7 held stocks · 42 trades         │ │ 5 held stocks · 18 trades         │        │
│ │ USD   $15,230.55                  │ │ THB   ฿1,620,000.00               │        │
│ │ ≈ ฿525,881.95 at ฿34.5281/USD     │ │                                   │        │
│ │                        [View →]   │ │                        [View →]   │        │
│ └───────────────────────────────────┘ └───────────────────────────────────┘        │
│ ┌ Main ──────────────────────── [⋯] ┐                                              │
│ │ 0 held stocks · 3 trades (sold out)│                                             │
│ └───────────────────────────────────┘                                              │
No rate saved:  USD line shown, "≈" line replaced by "USD not converted: no USD/THB rate.
                Set it in Concentration settings." (link)
Empty:          "No portfolios yet. A portfolio groups your trades, for example by broker."
                [+ New portfolio]   ("Main" is created with your first trade if you skip this.)
Limit (50):     [+ New portfolio] aria-disabled · note "You can have up to 50 portfolios."
Loading:        PageSkeleton.  Error: RouteError.
</pre>

- **Layout notes** — Cards in `grid gap-4 sm:grid-cols-2 xl:grid-cols-3`, in name order. The
  total line under the header sums every portfolio's converted cost (USD left out without a
  rate, same note).
- **User flow** — New portfolio → dialog → card appears, focus on its `⋯`. View → detail page.
- **Annotations** — `⋯` holds Edit…, Move all transactions…, Delete…. The card title is the
  portfolio name as typed (`h2`), the description is plain text (`whitespace-pre-wrap`).

### Portfolio dialog

<pre>
┌ New portfolio ───────────────────────────── [×] ┐   Edit: title "Edit portfolio",
│ Name                                            │         button "Save"
│ [Dime                                         ] │
│ Description (optional)                          │
│ [US growth names                              ] │
│                                       0/500     │
│ ⚠ "Dime" already exists.  [Open Dime]           │  ← 409 portfolio_exists, on the field
│                         [Cancel]  [Create]      │
└─────────────────────────────────────────────────┘
</pre>

- **Annotations** — Name 1-60 (cut at 60 code points, no `maxLength`, as chain names);
  validation with the domain `PortfolioInput`; an unchanged edit closes with "No changes to
  save". A case-only rename of the same portfolio is allowed.

### Move all transactions dialog

<pre>
┌ Move all transactions from Main ─────────── [×] ┐
│ 3 trades in 2 stocks move to:                   │
│ [ Dime                                    ▾ ]   │
│ Shares and average cost are worked out again in │
│ the target portfolio. Main will be empty.       │
│                           [Cancel]  [Move]      │
└─────────────────────────────────────────────────┘
Only one portfolio: the menu item is aria-disabled, description
"Create another portfolio first."
Empty source: the item is aria-disabled, "No trades to move."
</pre>

- **User flow** — Move → toast "Moved 3 trades to Dime" → both cards re-read; focus on the
  source card's `⋯` (so Delete is one step away).

### Delete portfolio

<pre>
┌ Delete "Main"? ─────────────────────────────────┐
│ The portfolio has no trades. You can undo this. │
│                         [Cancel]  [Delete]      │
└─────────────────────────────────────────────────┘
Toast: "Deleted Main"  [Undo]   (5 s)
Disabled menu item, with its reason as description:
  has trades  → "Move its trades out first (Move all transactions…)."
  last one    → "You need at least one portfolio."
</pre>

### Portfolio detail page

<pre>
│ Portfolios › Dime                                                                  │
│ Dime                                                         [Edit] [⋯]            │
│ US growth names                                                                    │
│ 7 held stocks · Cost $15,230.55 · ≈ ฿525,881.95         [See concentration →]      │
│ [🔍 Search ticker or name     ] [Filters (1)]   Showing 7 of 7 stocks              │
│ Ticker ▾  Name              Mkt  Shares   Avg cost    Cost basis    Weight         │
│ NVDA      NVIDIA Corp.      US       15   $101.3333   $1,520.00      10.0%         │
│ MSFT      Microsoft Corp.   US       10   $310.00     $3,100.00      20.4%         │
│ …                                                                                  │
Below sm (stacked rows)
│ NVDA · NVIDIA Corp.            10.0%  │
│ 15 × $101.3333 = $1,520.00            │
No rate:  Weight shows "—" for USD rows; note "USD rows have no weight: no USD/THB rate."
Empty:    "Nothing held in Dime. Add a trade from a stock's page and pick this portfolio."
          (sold-out stocks are not listed, OQ-3)
No match: the shared NoMatches card (Clear filters).
Unknown id: the not-found page.
</pre>

- **Annotations** — `[⋯]` = Move all transactions…, Delete… (same rules as the card). The
  ticker links to `/stocks/:id#position`. Sort keys: ticker, shares, cost basis, weight.

### Scope select and Filters sheet

<pre>
Scope  [ All stocks (40)           ▾ ]
        All stocks (40)
        Held (21)
        Favorites (6)
        ── Portfolios ──
        Dime (7)
        SBITO (5)
        ── Lists ──
        Tech watch (12)

Filters sheet, new section after "Favorite":
  Portfolio
  [ ] Dime, 7 stocks
  [ ] SBITO, 5 stocks
  [ ] Not held in any portfolio, 19 stocks   (italic, last)
</pre>

- **Annotations** — In a portfolio scope, `/concentration` and `/chains` add one status line:
  "Figures are for Dime only." A deleted portfolio in the address falls back to All with the
  existing "scope is gone" note.

### Stock page: Position card and Transactions

<pre>
┌ Position ─────────────────────── [+ Add trade] ┐
│ Shares            25                           │
│ Average cost      $105.2000                    │
│ Cost basis        $2,630.00                    │
│ Lowest buy        $95   Highest buy  $120      │
│ 6 trades · since 10 Jan 2026                   │
│ By portfolio                                   │  ← only when trades span 2+ portfolios
│   Dime     15  $101.3333  $1,520.00            │
│   SBITO    10  $111.0000  $1,110.00            │
│   Main     Sold out                            │
└────────────────────────────────────────────────┘

┌ Transactions · 6 ── [Portfolio: All portfolios ▾] ──────────────── [+ Add trade] ┐
│ Date ▾            Type    Portfolio  Shares   Price     Fee    Value       Note [⋯]│
│ 2 Nov 2026 14:30  [Sell]  Dime            5  $120.00  $1.50   $600.00       —   [⋯]│
Below sm: the portfolio name is a line under the type and date: "Dime".
Picker filtered: header count reads "Transactions · 2 of 6"; empty result "No trades in SBITO."
</pre>

- **Annotations** — The breakdown rows link to `/portfolios/:id`. The picker shows only when the
  stock has trades in 2+ portfolios; its choice is component state and resets when the stock
  changes.

### Transaction dialog and First buy card

<pre>
┌ Add trade ─────────────────────────────── [×] ┐
│ Type      (•) Buy  ( ) Sell                   │
│ Portfolio [ Dime                         ▾ ]  │   ← new, after Type
│ Date [📅 7 Dec 2026]   Time [--:--]            │
│ Shares [ 5 ]   Price [$ 120 ]   Fee [$ 1.5 ]  │
│ …                                             │
│ After this sell in Dime: 10 shares · avg $101.3333 │
│ ⚠ Not enough shares in Dime on 2 Nov 2026.    │  ← on Shares (409 or local check)
└───────────────────────────────────────────────┘
No portfolio yet: the select shows one option "Main (new)", description
"Your first portfolio is created with this trade. You can rename it later."
</pre>

## Hi-fi Component Specs

### Spec: Portfolios page

#### Layout — portfolios

- **Wrapper:** `PageHeader` (h1 "Portfolios", action New portfolio) + `p` total line +
  `ul` of cards (`grid gap-4 sm:grid-cols-2 xl:grid-cols-3`), each `li` a `Card`.
- **Responsive:** one column below `sm`, two from `sm`, three from `xl`; nothing scrolls
  sideways at 360 px ([NFR-008](requirements.md#nfr-008)).

#### Components — portfolios

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| New portfolio | `Button` | `default` / `sm`, icon `PlusIcon` | — | default, hover, focus ring, `aria-disabled` at 50 with `aria-describedby` the limit note |
| Portfolio card | `Card`, `CardHeader` with `CardTitle` (h2, `data-portfolio-heading=<id>`, `tabIndex={-1}`) and `CardAction` | — | name `wrap-anywhere`; description `text-muted-foreground text-sm whitespace-pre-wrap` | — |
| Counts line | `p` | — | `text-sm text-muted-foreground` | — |
| Cost lines | `dl` | — | `grid grid-cols-[auto_1fr] gap-x-3 text-sm`, `dd` `text-right tabular-nums` | no rate note |
| Card menu | `DropdownMenu` + `Button variant="ghost" size="icon"` | — | `aria-label` "Actions for {name}" via `t()`; `data-portfolio-menu=<id>` | Edit…, Move all transactions…, Delete… (`variant="destructive"`; disabled items `aria-disabled` + description text) |
| View | `Button asChild` + `Link` | `outline` / `sm` | — | — |
| Empty state | `Card` | — | `text-center text-muted-foreground` | — |

#### Accessibility — portfolios

- **Contrast** — only `foreground`/`muted-foreground` text and existing button variants; the
  destructive item is the known F-4, already tracked.
- **ARIA** — the grid is a `ul` labelled by the h1; each card's h2 is the portfolio name; the
  disabled menu items keep focusable `aria-disabled` with their reason read as description.
- **Keyboard** — Tab order: New portfolio, then per card `⋯`, View. After create or edit focus
  goes to that card's `⋯`; after a move to the source card's `⋯`; after a delete to the next
  card's `⋯`, else the previous, else the h1 (`FocusRequest`, placed once no fetcher is busy).

### Spec: Portfolio, Move and Delete dialogs

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Portfolio dialog | `Dialog` + `DialogContent` | — | `sm:max-w-md` | open, submitting |
| Name | `Field` + `Input` | — | — | error (required, too long, taken with `Button variant="link"` "Open {name}") |
| Description | `Field` + `Textarea` | — | `rows=3`; counter as description | error above 500 |
| Move dialog | `Dialog` | — | `sm:max-w-md` | open, submitting, error |
| Target | `Select` (other portfolios, name order) | — | `w-full` | required |
| Delete confirm | `AlertDialog` | — | confirm `SOLID_DESTRUCTIVE_LIGHT` | Cancel has initial focus |
| Submit buttons | `Button` | `default` | spinner `motion-reduce:animate-none` | busy: `aria-disabled`, "Saving…" / "Moving…" |
| Form error | `Alert` | `destructive` with `text-foreground` text | — | 404, 409, network |

- **Accessibility** — focus trapped; first field focused on open (Name, or Target); Escape and
  Cancel return focus to `returnFocusTo` (the menu button or New portfolio, since the menu is
  gone by then).

### Spec: Portfolio detail page

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Header | `PageHeader` (h1 = name), Edit `Button variant="outline" size="sm"`, `⋯` menu | — | — | — |
| Summary | `p` | — | `text-sm text-muted-foreground tabular-nums` | no-rate note |
| See concentration | `Button asChild` + `Link` | `link` | — | — |
| Toolbar | `FilterToolbar` (shared) | — | — | filtered, no match |
| Holdings table | `Table`, sortable headers as `StockTable` (`aria-sort`) | — | number cells `text-right tabular-nums`; wrapper `overflow-x-auto` on the card only | sorted, hover row `bg-muted/50` |
| Stacked rows (below `sm`) | `ul` | — | `flex flex-col gap-1 py-3 border-b` | — |
| Weight "—" | `span` + sr-only "no weight" | — | `text-muted-foreground` | — |
| Empty | `Card` | — | `text-muted-foreground` | — |

- **Accessibility** — the table has a visually hidden caption ("Stocks held in {name}");
  each stacked `li` has an `aria-label` summing the row; sort buttons announce the order.

### Spec: Scope select and Filters sheet

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Portfolios group | `SelectGroup` + `SelectLabel` "Portfolios" | — | — | only when the investor has a portfolio |
| Scope note | existing status line (`role="status"`) | — | — | portfolio scope |
| Portfolio filter | the sheet's checkbox section (shared) | — | each checkbox `aria-label` "{name}, {N} stocks", `border-muted-foreground`; "Not held in any portfolio" italic, last | checked, unchecked |

### Spec: Stock page and Transaction dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| By portfolio | `h3` "By portfolio" + `dl` per portfolio (or a small `Table` without header styling) | — | `mt-3 border-t pt-3 text-sm`; names as `Link` `underline-offset-4 hover:underline` | sold-out row: `text-muted-foreground` "Sold out" |
| Portfolio picker | `Select` `size="sm"` | — | `w-44` in `CardAction` before Add trade; `aria-label` "Show trades from" | only with 2+ portfolios |
| Portfolio column | `TableCell` | — | `whitespace-nowrap wrap-anywhere max-w-40` | — |
| Dialog Portfolio | `Field` + `Select` | — | `w-full` | default chosen ([FR-006](requirements.md#fr-006)); "Main (new)" with description; error 404 "This portfolio no longer exists." |
| Negative message | `FieldError` on Shares | — | — | "Not enough shares in {portfolio} on {date}." |
| Preview | existing `div role="status"` | — | — | names the portfolio |

- **Accessibility** — the dialog's tab order gains Portfolio after Type; the Select is a
  `combobox` with its label; Position's breakdown is read after the total figures.

## Responsive summary

| Width | Portfolios | Portfolio detail | Stock page |
|---|---|---|---|
| < 640 px | one card per row | stacked rows; toolbar wraps | breakdown under figures; portfolio as a line in stacked trades; picker moves under the heading |
| 640 to 1279 px | two columns | table, scrolls inside the card when needed | table with Portfolio column |
| 1280 px and up | three columns | table | unchanged layout |

## Thai

- New `portfolios` namespace: พอร์ต (Portfolios / portfolio), "ย้ายรายการทั้งหมด…" (Move all
  transactions…), "ไม่ได้ถืออยู่ในพอร์ตใด" (Not held in any portfolio), "ตามพอร์ต" (By portfolio).
  Final wording goes through the `translator-en-th` pass in the web task.
- Portfolio names, including the stored "Main", show as typed ([FR-020](requirements.md#fr-020)).
- Every screen state above is checked with `englishLeaks` in Thai (the stored name "Main" and
  the test portfolio names go in that check's allowlist as user data).

## Design Review

The review covers the critical flows: moving a trade between portfolios (where a sell can lose
its cover), and deleting or emptying a portfolio.

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | After a move-all the investor may not see where trades went | 2 | Toast names the target and count; both cards re-read; focus on the source card |
| 2 | Match with the real world | "Main" appears for users who never made a portfolio | 2 | The "Main (new)" option explains it in the dialog; the name is editable |
| 3 | User control and freedom | Deleting a portfolio by mistake | 2 | Only empty ones can be deleted, with Undo for 5 s |
| 5 | Error prevention | Editing a buy into another portfolio leaves a sell uncovered | 3 | Local check in the dialog from the loaded log before sending, naming the portfolio and date; the server 409 is shown the same way |
| 5 | Error prevention | Deleting a portfolio that has trades | 3 | Not offered; the disabled item says how to empty it ([OQ-2](requirements.md#oq-2)) |
| 6 | Recognition rather than recall | Which portfolio a figure on `/concentration` belongs to | 2 | The scope label plus the "Figures are for X only" status line |
| 8 | Aesthetic and minimalist design | The breakdown on single-portfolio stocks is noise | 1 | Shown only when trades span 2+ portfolios; picker likewise |

No critical (4) issue remains open. The major (3) issues are resolved in the specs above.

### Accessibility Audit

- **WCAG AA** — passes by reuse of measured tokens and components; the destructive menu item is
  the tracked F-4. E2E axe states `PF_STATES` run in light, dark, Thai light and Thai dark.
- **Keyboard flow** — New portfolio → dialog (trapped) → save → card `⋯`; `⋯` → Move… → dialog
  → Move → source `⋯` → Delete… → alert (Cancel first) → Undo toast via sonner's hotkey region.
  Stock page: Add trade → Type → Portfolio → … → save → row menu. Proved by `pf-keyboard`.
