---
version: 1.0
status: approved
date: 2026-12-13
requires: design.md
builds-on: ../../portfolios/v1.1/ux-design.md
---

# UX/UI Design: Portfolio Cash

As in the earlier slices, there are no mockups: this file draws only what is new or changed.
**No new shadcn component, colour or radius.** It uses `tabs`, `card`, `button`, `button-group`,
`dropdown-menu`, `dialog`, `alert-dialog`, `radio-group`, `field`, `input-group`, `popover`,
`command`, `badge`, `alert` and the shared `DataTable`, `DatePicker` and `DataTablePagination`,
all installed.

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists
  (field and form errors, focus, toasts, the contrast rule);
- the **Money** pattern (`$` / `฿` addon, `formatMoney` with 2 decimals for amounts, rates with
  their typed decimals, `tabular-nums`);
- the trade log's row menu, delete confirm (`SOLID_DESTRUCTIVE_LIGHT`), 5000 ms Undo toast and
  focus rules (`data-transaction-menu` → `data-cash-menu`);
- the nested-dialog pattern of **Set currency** in Portfolios v1.1 (the typed values stay, focus
  returns to the field that opened it).

## Screens in Scope

- **Portfolio detail, Cash tab** (`/portfolios/:id?tab=cash`) — balances, actions, cash log
  ([FR-008](requirements.md#fr-008), [FR-009](requirements.md#fr-009)).
- **Cash entry dialog** — Deposit, Withdraw, Convert, Dividend; add and edit
  ([FR-002](requirements.md#fr-002)..[FR-004](requirements.md#fr-004), [FR-007](requirements.md#fr-007)).
- **Delete cash entry** — confirm and Undo ([FR-007](requirements.md#fr-007)).
- **Trade dialog and first-buy card** — cash line, `insufficient_cash`, Add cash, Deposit field
  ([FR-010](requirements.md#fr-010), [FR-011](requirements.md#fr-011)).
- **Portfolios page card** — THB and USD balances ([FR-008](requirements.md#fr-008)).
- **Delete portfolio** and **Delete stock** dialogs — the new refusal texts
  ([FR-013](requirements.md#fr-013), [ADR-005](design.md#key-decisions)).

## Lo-fi Wireframes

### Portfolio detail — tabs

<pre>
Dime  [USD]                                                 [⋯]
US growth names
[ Stocks ] [ Weights ] [ Cash ]          ← always three tabs now (ADR-010)
</pre>

- Weights with nothing held shows its existing empty card. `tab=cash` is written with `replace`;
  Stocks stays unwritten.

### Cash tab — filled

<pre>
┌ Cash ─────────────────────────────────────────────────────────────┐
│ THB  ฿12,500.00                  USD  $310.25                     │  ← two figures, large
│                                                                   │
│ [+ Deposit] [− Withdraw] [⇄ Convert] [Dividend]      [Columns ▾]  │  ← ButtonGroup, outline sm
├───────────────────────────────────────────────────────────────────┤
│ Date ↓      Kind        Details                 THB        USD    ··│
│ 1 Dec 2026  Buy         ADBE · 5 @ $506.00      —      −2,530.00  ··│ ← trade row: link, no menu
│ 30 Nov 2026 Convert     ฿100,000.00 @ 35.2000  −100,000.00 +2,840.91 [⋯]
│ 28 Nov 2026 Deposit     Salary                 +112,500.00   —   [⋯]
│ 15 Nov 2026 Opening     Starting cash          —      +2,000.00 [⋯]
│ …                                                                 │
│ 1–50 of 132     Rows per page [50▾]   ‹ 1 2 3 ›                   │
└───────────────────────────────────────────────────────────────────┘
Columns: Date (pinned), Kind, Details, THB, USD, THB balance, USD balance (balances hidden from
the start below lg), menu.
</pre>

- **Layout notes** — One `Card`; the balances row above the actions; the table is the shared
  `DataTable` (`tableId` `cash`, Date pinned `always`, Kind `fromSm`). Newest first (the order of
  [ADR-002](design.md#key-decisions) reversed); no sorting in v1.0.
- **User flow** — An action opens the Cash entry dialog for that kind. After a save the log
  re-reads, the page that holds the new row is shown (`cpage`), focus goes to its `[⋯]`.
- **Annotations** — A trade row's Details is a `Link` to `/stocks/:id?tab=transactions#transactions`
  and has no menu ("Edit the trade on the stock page" in its `title`-free sr text). Amounts are
  signed: `+` for in, `−` (U+2212) for out, so the sign never depends on colour.

### Cash tab — empty, loading, error

<pre>
Empty (no entries, no trades):
│ THB  ฿0.00                       USD  $0.00                       │
│ [+ Deposit] [− Withdraw] [⇄ Convert] [Dividend]                   │  ← Withdraw/Convert/Dividend
│   No cash yet. Deposit money to start buying in this portfolio.   │     aria-disabled with a hint
Loading:  Skeleton for balances + 5 rows (aria-busy on the card only)
Error:    Alert "Cash couldn't be loaded."  [Try again]   (revalidate; never RouteError)
</pre>

### Cash entry dialog

<pre>
┌ Add cash entry ──────────────────────────── [×] ┐
│ Kind  (•) Deposit ( ) Withdraw ( ) Convert ( ) Dividend │   ← only on add; edit shows title
│                                                 │      "Edit deposit" etc. and no Kind row
│ Date [📅 13 Dec 2026]   Time [--:--]            │
│ Currency  (•) THB  ( ) USD                      │   ← deposit / withdraw
│ Amount   [฿ 50,000.00                ]          │
│ Note     [                           ]  0/500   │
│ After this: THB ฿62,500.00 · USD $310.25        │   ← live preview line (aria-live polite)
│                         [Cancel]  [Add deposit] │
└─────────────────────────────────────────────────┘

Convert:
│ Pay      (•) THB → USD  ( ) USD → THB           │
│ Amount paid [฿ 100,000.00           ]           │
│ Rate        [ 35.2               ] THB per 1 USD│
│ You receive $2,840.91                           │   ← computed, read-only
│ After this: THB ฿12,500.00 · USD $3,151.16      │

Dividend:
│ Stock  [ ADBE · Adobe Inc.        ▾ ]           │   ← combobox over stocks traded in this
│ Amount received (after tax) [$ 12.40 ]          │      portfolio; currency = portfolio's
│ (no Currency row; "Portfolio has no currency"   │
│  problem + Set currency when it is not set)     │

Withdraw that would go negative:
│ Amount [฿ 20,000.00 ]                           │
│ ⚠ Not enough THB on 13 Dec 2026: 7,500.00 short.│   ← FieldError on Amount, shown live
│   A same-day sell counts only if it has an      │      (second line only when a same-day
│   earlier time.                                 │       sell exists without a time; ADR-002)
</pre>

- **User flow** — Submit with a problem moves focus to the first invalid field and sends nothing.
  A server 409 `insufficient_cash` shows the same text on Amount (or on Date when the date moved).
  Edit with no change: "No changes to save" (as the trade dialog). Edit of a deposit that later
  buys need: the problem names the later date ("Removing this leaves USD short on 1 Dec 2026").
- **Annotations** — The preview line and the live problem come from the domain `cashLedger` over
  the loaded log, so they show before any request. Edit of an `opening` entry: title "Edit
  opening cash", fields Date, Amount, Note only.

### Delete cash entry

<pre>
┌ Delete this deposit? ──────────────────────────┐
│ ฿50,000.00 on 28 Nov 2026. Balances change     │
│ from the date on.                              │
│                         [Cancel]  [Delete]     │   ← Delete solid destructive
└────────────────────────────────────────────────┘
Refused (409): the alert shows "Deleting it leaves USD short by 2,219.75 on 1 Dec 2026." and
only [Close]; the entry stays.
Toast after delete: "Deposit deleted"  [Undo]   (5000 ms; Undo → restore)
</pre>

### Trade dialog and first-buy card

<pre>
┌ Add trade ─────────────────────────────── [×] ┐
│ Type      (•) Buy  ( ) Sell                   │
│ Portfolio [ Dime · USD                    ▾ ] │
│ Date [📅 1 Dec 2026]   Time [--:--]            │
│ Shares [ 5 ]   Price [$ 506 ]   Fee [$ 0 ]    │
│ Cash on 1 Dec 2026: $310.25 · after: −$2,219.75 │  ← new line (aria-live polite)
│ ⚠ Not enough USD: 2,219.75 short.  [Add cash] │  ← FieldError on Shares (form-level),
│ After this buy in Dime: 5 shares · avg $506.0000 │   Add cash = link button
│                          [Cancel]  [Add trade] │
└───────────────────────────────────────────────┘
Add cash → nested "Add cash entry" with Kind Deposit, Currency USD, Amount 2,219.75, Date 1 Dec
2026 (all editable). After save: nested dialog closes, cash re-reads, the problem clears, focus
returns to Shares, typed values stay.
Sell: the line reads "Cash on … · after: $3,550.25" and never shows a problem.
Edit trade that moves it to another portfolio: the line shows both portfolios' results.

First-buy card (Add stock):
│ ☑ I bought this stock                                         │
│ Portfolio [ Main (new) ▾ ]   Date [📅 13 Dec 2026]  Time [--:--] │
│ Shares [ 10 ]  Price [$ 120 ]  Fee [$ 1 ]                      │
│ Deposit [$ 1,201.00 ]  Cash added to Main before this buy.     │  ← shown when the portfolio
│                                                                │     lacks cash; filled with the
│                                                                │     missing amount until edited
</pre>

### Portfolios page card

<pre>
┌ Dime ─────────────── [USD] [⋯] ┐
│ US growth names                │
│ 7 held stocks · 42 trades      │
│ USD   $15,230.55   (at cost)   │
│ Cash  ฿12,500.00 · $310.25     │   ← new line, muted label, both currencies always
│                    [View →]    │
└────────────────────────────────┘
</pre>

### Delete portfolio and Delete stock

<pre>
Delete portfolio, not empty:   "This portfolio still has 42 trades and 6 cash entries. Move or
                                delete them first."   (existing alert, the count line extended)
Delete stock, refused (409):   "Deleting ADBE removes its sells, which leaves USD cash in Dime
                                short by 1,000.00 on 5 Dec 2026. Add cash to Dime first."
                                [Open Dime cash]  [Close]
</pre>

## Hi-fi Component Specs

### Spec: Cash tab

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Tab | `TabsTrigger value="cash"` | as v1.3 | — | selected, focus ring |
| Balance figure | `dl` with `dt` (THB / USD) and `dd` | — | `dd`: `text-2xl font-semibold tabular-nums`; `dt`: `text-sm text-muted-foreground` | — |
| Actions | `ButtonGroup` of `Button` | `outline` / `sm`, Lucide `Plus`, `Minus`, `ArrowLeftRight`, `HandCoins` (`aria-hidden`) | `flex-wrap` | default, hover, focus, `aria-disabled` + `aria-describedby` hint when empty |
| Table | `DataTable` + `ColumnsMenu` + `DataTablePagination` | — | amount cells `text-end tabular-nums` | page, loading (`Skeleton`), error (`Alert` + Try again) |
| Kind cell | `Badge` | `outline` | — | Opening in italic |
| Row menu | `DropdownMenu` (Edit, Delete…) | `ghost` / `icon-sm` | `data-cash-menu=<id>`, name "Actions for deposit 28 Nov 2026" | — |

### Spec: Cash entry dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Kind | `RadioGroup` in a `FieldSet` (`legend` Kind) | — | `flex flex-wrap gap-x-4` | — |
| Date | shared `DatePicker` (up to today) | — | — | error |
| Time | `Input type="time"` | — | `w-32` | — |
| Currency / Pay | `RadioGroup` | — | — | — |
| Amount | `InputGroup` + `InputGroupAddon` (`$`/`฿`) + `InputGroupInput inputMode="decimal"` | — | `tabular-nums` | error `aria-invalid`, `FieldError id="cash-amount-error"` |
| Rate | `InputGroup` + trailing addon "THB per 1 USD" | — | — | error (up to 6 decimals, > 0) |
| You receive | `output` (`for` amount and rate) | — | `font-medium tabular-nums` | — |
| Stock | `Popover` + `Command` combobox (the party picker pattern) | `outline` | `w-full justify-between` | error, empty list text |
| Preview | `p aria-live="polite"` | — | `text-sm text-muted-foreground tabular-nums` | — |
| Submit | `Button` | `default` | label per kind: Add deposit, Withdraw, Convert, Add dividend, Save | busy `aria-disabled` |

### Spec: Trade dialog additions

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Cash line | `p aria-live="polite"` | — | `text-sm tabular-nums`; the "after" figure `text-foreground` with `−` sign, never red alone | loading: "Cash: …" |
| Problem | `FieldError id="tx-cash-error"` linked from Shares and Price `aria-describedby` | — | — | live and on submit |
| Add cash | `Button` | `link` / `sm` | `h-auto p-0` | opens nested dialog, `returnFocusTo` Shares |
| Deposit (first buy) | `InputGroup` as Amount | — | — | hidden when the portfolio has enough cash |

### Accessibility

- **Contrast** — only existing tokens (`foreground`, `muted-foreground`, outline badge,
  destructive solid confirm); signs and words carry in/out, not colour. Measured in light, dark,
  Thai light and Thai dark by the a11y walker.
- **ARIA** — the balances are a `dl`; preview and cash lines are polite live regions that speak
  once per change (debounced 300 ms while typing); the table region is named by its caption
  "Cash entries of Dime"; disabled actions use `aria-disabled` so they keep focus and their hint.
- **Keyboard** — Tab: tab list → panel → Deposit … Dividend → Columns → table box → row menus →
  pagination. Dialog: Kind → Date → Time → Currency/Pay → Amount → (Rate) → (Stock) → Note →
  Cancel → Submit; Ctrl/Cmd+Enter submits (as the period dialog). Nested Add cash traps focus;
  Escape closes only it.

## Responsive summary

- 360 px: balances stack (THB above USD); the action group wraps to two rows; the table scrolls in
  its own box with Date pinned; balance columns start hidden below `lg` (Columns menu shows them).
- Dialog: radios wrap; the rate addon wraps under the input below `sm`.
- Card: the Cash line wraps after the `·`.

## Thai

- New namespace `cash` (en, th): tab "เงินสด", Deposit "ฝากเงิน", Withdraw "ถอนเงิน", Convert
  "แลกเงิน", Dividend "เงินปันผล", Opening "เงินสดตั้งต้น", "THB per 1 USD" "บาทต่อ 1 USD",
  "You receive" "ได้รับ", the short problem "{{currency}} ไม่พอ ขาด {{amount}}", Add cash
  "เพิ่มเงินสด". Final wording through the `translator-en-th` pass in the web task.
- `USD`, `THB`, tickers and numbers stay as they are (`englishLeaks` allowlist).

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | A buy could fail with no sign of cash before submit | 3 | Cash line with the after-balance on every trade, live |
| 3 | User control and freedom | Fixing missing cash by leaving the trade dialog loses the typed trade | 3 | Add cash nested dialog, values kept |
| 5 | Error prevention | Same-day withdrawal of a sell's proceeds is refused by the order rule (ADR-002) | 2 | The problem's second line says to give the sell an earlier time |
| 9 | Recover from errors | "Insufficient cash" alone doesn't say how much or when | 3 | Every problem names currency, amount and date |
| 4 | Consistency | Trade rows in the cash log can't be edited there | 2 | They link to the stock's trade log, which is where trades are edited; no menu on them |
| 6 | Recognition over recall | Rate direction (THB per USD vs USD per THB) is easy to mix up | 2 | Trailing unit addon and the computed "You receive" figure |

No unresolved issue at score 3 or 4.

### Accessibility Audit

- **WCAG AA** — existing tokens only; pass, to be measured by the walker states below.
- **Keyboard flow** — as above; confirmed against the trade dialog's order.
- **axe states** — Cash tab filled, empty, error; each dialog kind with an error; delete confirm
  and refused; trade dialog with the cash problem and the nested Add cash; first-buy card with
  Deposit; card with balances; Delete stock refused. Light, dark, Thai light, Thai dark.
