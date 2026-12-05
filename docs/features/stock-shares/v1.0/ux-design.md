---
version: 1.0
status: approved
date: 2026-12-05
requires: design.md
---

# UX/UI Design: Stock Shares (transaction log)

As in the earlier slices, there are no mockups. The screens build on the `sidebar-08` shell, the
theme tokens in `apps/web/src/index.css` and the installed `ui/` components. **No new shadcn
component is needed.** This slice uses `card`, `badge`, `button`, `dialog`, `alert-dialog`,
`radio-group`, `checkbox`, `field`, `input`, `input-group`, `textarea`, `table`,
`dropdown-menu`, `alert`, `skeleton` and `sonner`. No new colours or radii. The time field is a
native `<input type="time">` wrapped in the `Input` styles.

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists:
  page header and focus, loading, toasts, field and form errors, destructive confirm, and the
  contrast rule;
- the **Money** pattern of [Holdings and Concentration](../../holdings-concentration/v1.0/ux-design.md):
  - per-share prices keep their entered decimals, up to 4: `$95`, `฿42.25`;
  - totals have 2 decimals: `$1,520.00`;
  - shares are shown without trailing zeros;
  - numbers are `tabular-nums` and right-aligned in tables;
- the **Entry type** badge pattern of [Thesis Log](../../thesis-log/v1.0/ux-design.md): a neutral
  `Badge variant="secondary"` with an icon and the word. Here Buy uses `ArrowDownToLineIcon` and
  Sell `ArrowUpFromLineIcon`, and neither uses colour ([NFR-006](requirements.md#nfr-006));
- the **Plain text block** for notes, and dates shown as `24 Nov 2026` built from the
  `YYYY-MM-DD` text. A time shows as stored, after the date: `24 Nov 2026 · 14:30`.

## Screens in Scope

- **Position card on the stock page** (replaces the Holding card) — `/stocks/:id`, right
  column. States: with figures, sold out, held with no amount, not held, loading and load error
  ([FR-005](requirements.md#fr-005), [FR-007](requirements.md#fr-007),
  [FR-008](requirements.md#fr-008)).
- **Transactions section on the stock page** — `/stocks/:id`, left column under Classification:
  table (`sm` and up), stacked rows (below `sm`), empty state and the limit note
  ([FR-003](requirements.md#fr-003), [FR-008](requirements.md#fr-008),
  [FR-015](requirements.md#fr-015)).
- **Transaction dialog** — add and edit, with the position preview and the negative and currency
  errors ([FR-001](requirements.md#fr-001), [FR-002](requirements.md#fr-002),
  [FR-004](requirements.md#fr-004), [FR-006](requirements.md#fr-006)).
- **Delete transaction** — confirm, then a toast with Undo, or a refusal when a later sell
  depends on the entry ([FR-002](requirements.md#fr-002), [FR-004](requirements.md#fr-004)).
- **First buy card in the Add stock form** (replaces the Holding card); **Edit stock** form note
  ([FR-010](requirements.md#fr-010)).

The stocks table's Held column and `/concentration` do not change visually
([FR-009](requirements.md#fr-009), [FR-011](requirements.md#fr-011)).

## Lo-fi Wireframes

### Stock page layout

<pre>
│ Stocks › NVDA                                                                     │
│ NVDA  NVIDIA Corporation                                      [Edit]  [⋯]         │
│ ┌ Classification ─────────────────────────────┐ ┌ Position ───────────────────┐   │
│ │ …                                            │ │ (see Position card)         │   │
│ └──────────────────────────────────────────────┘ └─────────────────────────────┘   │
│ ┌ Transactions · 4 ─────────────────── [+ Add] ┐ ┌ Lists ──────────────────────┐   │
│ │ (see Transactions section)                   │ └─────────────────────────────┘   │
│ └──────────────────────────────────────────────┘ ┌ Thesis ─────────────────────┐   │
│ ┌ Value chains ────────────────────────────────┐ │ …                           │   │
│ ┌ Relations ───────────────────────────────────┐ └─────────────────────────────┘   │
</pre>

- **Layout notes** — The Transactions table needs width, so it goes in the wide left column
  (`lg:col-span-2`), directly under Classification. Position takes the Holding card's place at
  the top of the right column. Below `lg` everything stacks in this order: Classification,
  Position, Transactions, Value chains, Relations, Lists, Thesis. To get that order, Position is
  rendered twice with `lg:hidden` and `hidden lg:block`; see [Layout — stock page](#layout--stock-page).

### Position card

<pre>
Held, with figures                          Sold out
┌ Position ─────────────── [+ Add trade] ┐  ┌ Position ─────────────── [+ Add trade] ┐
│ Shares            15                   │  │ (i) Sold out · 6 trades, last 2 Nov 2026│
│ Average cost      $101.3333            │  │ Lowest buy        $95                  │
│ Cost basis        $1,520.00            │  │ Highest buy       $110                 │
│ Lowest buy        $95                  │  └────────────────────────────────────────┘
│ Highest buy       $110                 │
│ 4 trades · since 10 Jan 2026           │  Not held (no trades)
│ Fees are included in the average.      │  ┌ Position ──────────────────────────────┐
└────────────────────────────────────────┘  │ Not held.                              │
                                            │ [+ Add buy]  [Mark as held, no amount] │
Held, amount unknown                        └────────────────────────────────────────┘
┌ Position ──────────────────────────────┐
│ Held · amount not recorded             │  Loading: 5 skeleton rows.
│ [+ Add buy]   [Clear held mark]        │  Error: "Couldn't load your trades." [Retry]
└────────────────────────────────────────┘
</pre>

- **User flow:**
  - *Add trade* opens the Transaction dialog (Buy selected).
  - *Mark as held, no amount* and *Clear held mark* submit `set-held-unknown` at once, with a
    toast. They show only while the stock has no trades.
- **Annotations:**
  - The figures are a description list (`dl`).
  - "Lowest buy" and "Highest buy" cover every buy in the log, sold-out periods included
    ([OQ-1](requirements.md#oq-1)). An empty log shows no price lines.
  - The card's text figures come from the same unawaited read as the Transactions section, so
    both show the skeleton together.
  - While the trades are loading, the card heading and Add trade show at once; Add trade is
    disabled with `aria-disabled` until the read is in.

### Transactions section

<pre>
sm and up
┌ Transactions · 4 ───────────────────────────────────────────────── [+ Add trade] ┐
│ Date ▾            Type     Shares    Price      Fee     Value        Note     [ ] │
│ 2 Nov 2026 14:30  [↑ Sell]      5   $120.00   $1.50     $600.00       —      [⋯] │
│ 8 Aug 2026        [↓ Buy]      10   $110        —     $1,100.00   Added dip  [⋯] │
│ 10 Jan 2026       [↓ Buy]       5    $95      $2.00     $475.00       —      [⋯] │
│ 1 Dec 2026        [↓ Buy] Opening balance  …                                 [⋯] │
└───────────────────────────────────────────────────────────────────────────────────┘
Below sm (stacked rows)
┌ Transactions · 4 ─────── [+ Add] ┐
│ [↑ Sell] 2 Nov 2026 · 14:30  [⋯] │
│ 5 × $120.00 = $600.00            │
│ Fee $1.50                        │
├──────────────────────────────────┤
│ [↓ Buy] 8 Aug 2026          [⋯] │
│ 10 × $110 = $1,100.00            │
│ Added on the dip                 │
└──────────────────────────────────┘
Empty:  "No trades yet. Add your first buy to track shares and average cost." [+ Add buy]
Limit:  Add trade aria-disabled · note "A stock can hold up to 1,000 trades."
</pre>

- **Layout notes:**
  - The list runs newest first. The table is not sortable in v1; its order is the
    chronological rule of [FR-003](requirements.md#fr-003), reversed.
  - Long notes wrap; there is no truncation, because notes are short (500 characters).
- **Annotations:**
  - The row menu `[⋯]` holds Edit and Delete…. The *Opening balance* label is an outline badge
    after the type badge.

### Transaction dialog

<pre>
┌ Add trade · NVDA ──────────────────────────────────── [×] ┐
│ Type        (•) Buy   ( ) Sell                            │
│ Date *      [ 2026-12-05 ]    Time  [ --:-- ]  (optional) │
│ Shares *    [ 10        ]                                 │
│ Price per share *   [$][ 110       ]                      │
│ Fee         [$][           ]  (optional)                  │
│ Currency    USD  · "Set by this stock's first trade."     │
│ Note        [                                   ] 0/500   │
│ ┌──────────────────────────────────────────────────────┐  │
│ │ After this trade: 25 shares · average $104.5333       │  │
│ └──────────────────────────────────────────────────────┘  │
│                                     [Cancel]  [Add trade] │
└───────────────────────────────────────────────────────────┘
Sell that goes negative (from client check or 409):
│ Shares *    [ 30        ]                                 │
│ ⚠ Only 15 shares are held on 2 Nov 2026. A sell can't     │
│   take the total below 0.                                 │
Delete or edit refused (409 negative_position):
│ ⚠ A later sell on 2 Nov 2026 needs these shares.          │
</pre>

- **User flow:**
  - Add: fill in the fields, then *Add trade*. The dialog closes, a toast says "Buy added", and
    focus goes to the new row's menu.
  - Edit: the title is "Edit trade" and the button "Save changes". With no change, the toast is
    "No changes to save".
- **Annotations:**
  - **Currency** is a pair of radios (USD, THB) only while the stock has no other trade.
    Otherwise it is shown as text with the hint "Set by this stock's first trade."
  - **Price and fee** show the currency symbol as an input-group addon.
  - **The preview** is a polite live region. It shows nothing while a field is invalid.
  - **Date** defaults to the local today on add.

### Delete transaction

<pre>
┌ Delete this trade? ───────────────────────────────┐
│ Buy · 10 shares at $110 on 8 Aug 2026.            │
│ Your position will be recalculated.               │
│                              [Cancel]  [Delete]   │
└───────────────────────────────────────────────────┘
Toast:  "Trade deleted"   [Undo]   (5 s)
Refused: the dialog stays open with an error alert naming the date
         (see the Transaction dialog), and Delete is disabled.
</pre>

### First buy card (Add stock form) and Edit stock note

<pre>
Add stock form
┌ Holding ─────────────────────────────────────────────┐
│ [ ] I already hold this stock                         │
│     ( ) I know the trade  ( ) Amount not recorded     │   ← shown after ticking
│     Date * [   ]  Time [  ]  Shares * [  ]            │   ← when "I know the trade"
│     Price per share * [$][  ]  Fee [$][  ]            │
│     Currency (•) USD ( ) THB   Note [            ]    │
└───────────────────────────────────────────────────────┘
Edit stock form
┌ Holding ─────────────────────────────────────────────┐
│ Shares are now tracked as trades.                     │
│ Go to Position on the stock page →                    │
└───────────────────────────────────────────────────────┘
</pre>

- **Annotations:**
  - Unticked sends neither `firstBuy` nor `holding`.
  - *Amount not recorded* sends `holding: {}`.
  - *I know the trade* sends `firstBuy`. Its field errors come back from `firstBuy.*`.
  - Currency defaults to the market's currency, as the old card did.
  - The Edit stock link goes to `/stocks/:id#position`, and the Position card takes focus.

## Hi-fi Component Specs

### Spec: Stock page: Position card and Transactions section

#### Layout — stock page

- **Wrapper:** `stock-detail.tsx` keeps `grid gap-6 lg:grid-cols-3`.
  - The left column holds `ClassificationCard`, `TransactionsSection`, `StockChainsCard` and
    `RelationsPanel`.
  - The right column holds `PositionCard`, `StockListsCard` and `ThesisPanel`.
- **Position is rendered twice**, with `lg:hidden` and `hidden lg:block`. Only one is in the
  accessibility tree at a time, because `display: none` removes the other.
  - The mobile copy sits after Classification in the left column.
  - Both copies read one `TransactionsPanel` state, provided by context, so the dialogs mount
    once.
- **Responsive:**
  - **Below `sm`:** transactions are a `ul` of stacked rows, each `flex flex-col gap-1 py-3`
    with a border between rows.
  - **`sm` and up:** a `Table` with `overflow-x-auto` on the card content only, so the page never
    scrolls sideways ([NFR-007](requirements.md#nfr-007)).
  - **`lg` and up:** the two-column grid described above.

#### Components — stock page

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Position card | `Card` + `CardHeader`/`CardTitle` (h2 "Position", `id="position"`, `tabIndex={-1}`) + `CardAction` | — | `scroll-mt-20` | loading (`Skeleton` × 5), error (`Alert` + Retry `Button variant="outline" size="sm"`), with figures, sold out, held-unknown, not held |
| Figures | `dl` | — | `grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm`; `dd` `text-right tabular-nums font-medium` | — |
| Sold out line | `Alert` | default | icon `InfoIcon` `aria-hidden` | — |
| Add trade | `Button` | `outline` / `sm` | icon `PlusIcon` | default, hover, focus ring, `aria-disabled` while loading or at the limit |
| Mark held / Clear mark | `Button` | `ghost` / `sm` | — | busy: spinner `motion-reduce:animate-none`, `aria-disabled` |
| Transactions card | `Card`, h2 "Transactions" plus a count badge `Badge variant="secondary"` | — | — | loading, error, empty, list, limit |
| Table | `Table` (`TableHeader`, `TableRow`, `TableCell`) | — | number cells `text-right tabular-nums`; Date `whitespace-nowrap`; Note `whitespace-pre-wrap wrap-anywhere max-w-64` | row hover `bg-muted/50` (stock) |
| Type badge | `Badge` | `secondary` | icon `size-3` `aria-hidden` + word | — |
| Opening balance | `Badge` | `outline` | `border-muted-foreground` (3:1 border, as filter checkboxes) | — |
| Row menu | `DropdownMenu` + `Button variant="ghost" size="icon"` | — | `aria-label` "Actions for {type} on {date}", via `t()`; `data-transaction-menu=<id>` | Edit, Delete… (`variant="destructive"` item: the known F-4 contrast finding, already tracked) |
| Empty state | `div` inside `CardContent` | — | `text-muted-foreground text-sm` + `Button variant="default" size="sm"` Add buy | — |

#### Accessibility — stock page

- **Contrast:**
  - All text uses `foreground` or `muted-foreground` (0.54), which already pass AA in both
    themes (Stock Lists audit).
  - Badges are `secondary` text on `secondary`, as in Thesis, measured at 4.5:1 or more.
  - The outline badge border reaches 3:1 with `border-muted-foreground`.
  - No destructive tint is used for Sell.
- **ARIA:**
  - The table has a visually hidden `caption` ("Trades for NVDA, newest first").
  - Number headers use `scope="col"`.
  - The stacked list is a `ul`, and each `li` has an `aria-label` that sums up the row.
  - The count badge is part of the heading text ("Transactions, 4").
- **Keyboard:**
  - Tab order is Add trade, then each row's menu button.
  - Menus close with Escape and return focus to their button.
  - After a save, focus goes to the saved row's menu button; after a delete, to the neighbour's
    menu, or to the section heading when the list is empty.

### Spec: Transaction dialog

#### Components — dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog` + `DialogContent` | — | `sm:max-w-lg`; content `max-h-[90dvh] overflow-y-auto` | open, submitting |
| Type | `RadioGroup` (`role="radiogroup"`, legend "Type") | — | `flex gap-4` | — |
| Date | `Field` + `Input type="date"` | — | `max` = local today | error |
| Time | `Field` + `Input type="time"` | — | `step=60`; label "Time (optional)" | — |
| Shares | `Field` + `Input inputMode="decimal"` | — | `tabular-nums` | error, including the negative-position message |
| Price, Fee | `Field` + `InputGroup` (addon `$` or `฿`) | — | — | error |
| Currency | `RadioGroup`, or `p` text + `FieldDescription` | — | — | locked |
| Note | `Field` + `Textarea` | — | `rows=3`; counter `aria-live="off"`, read as the description | error at more than 500 |
| Preview | `div role="status"` | — | `rounded-md bg-muted p-3 text-sm` | hidden when invalid |
| Form error | `Alert` | `destructive`, with text in `text-foreground` (the import-wizard rule) | — | 409 and network |
| Submit | `Button` | `default` | spinner `motion-reduce:animate-none` | busy: `aria-disabled`, text "Saving…" |

#### Accessibility — dialog

- **Focus:**
  - Opening the dialog focuses the Type radios on add, or the field the investor chose on edit
    (Shares by default).
  - Focus is trapped inside the dialog.
  - Closing returns focus to the opener, found again by `data-transaction-menu` after the
    re-read.
- **Errors:**
  - Each field error is linked to its field (`aria-describedby`, `aria-invalid`).
  - On a failed submit, focus goes to the first invalid field, or to the form alert for a
    problem with no field.
- **Radios:** keyboard tests wait for focus and confirm with Space; see the Relations note in
  `CLAUDE.md`.

### Spec: Delete transaction

#### Components — delete

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Confirm | `AlertDialog` | — | — | open, busy, refused |
| Delete | `AlertDialogAction` | — | `SOLID_DESTRUCTIVE_LIGHT` | busy, `aria-disabled` when refused |
| Toast | `sonner` `toast` with an `action` Undo | — | 5000 ms | Undo failed: `toast.error` |

#### Accessibility — delete

- Cancel has initial focus. When the delete is refused, the alert inside the dialog is announced
  (`role="alert"`).

### Spec: First buy card

#### Components — first buy

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Card | `Card`, title "Holding" | — | — | — |
| Hold toggle | `Checkbox` + `Label` | — | `border-muted-foreground` | checked or unchecked |
| Mode | `RadioGroup` (I know the trade / Amount not recorded) | — | shown only when ticked | — |
| Trade fields | as in the Transaction dialog (no Type: always Buy) | — | `grid gap-4 sm:grid-cols-2` | error from `firstBuy.*` |
| Edit-mode note | `p` + `Link` (`Button variant="link"`) | — | — | — |

#### Accessibility — first buy

- Revealed fields follow the checkbox in DOM order, and are not rendered while it is unticked.

## Responsive summary

| Width | Stock page | Dialog |
|---|---|---|
| < 640 px | one column; Position after Classification; trades as stacked rows | full width, scrolls inside |
| 640 to 1023 px | one column; trades as a table (scrolls inside the card when needed) | `max-w-lg` |
| 1024 px and up | two columns; Position at the top of the right column | `max-w-lg` |

## Thai

- New `shares` namespace strings, including the type words (ซื้อ, ขาย) and
  "Opening balance" (ยอดยกมา).
- Numbers stay `en-US` with Arabic digits. Dates come from `formatDay`, so Thai shows Thai month
  names and CE years.
- Badges use the existing `:lang(th)` height fix.
- Every screen state above is checked with `englishLeaks` in Thai.

## Design Review

The review covers the critical flow: a sell, and an edit or delete that would make the position
negative.

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | Position recomputes after a save; the investor may not see what changed | 2 | The live preview "After this trade" in the dialog, plus a toast naming the type |
| 3 | User control and freedom | Deleting a trade by mistake | 2 | Undo for 5 s restores the entry in its old place (`seq` kept) |
| 5 | Error prevention | A sell larger than the shares held | 3 | Checked in the dialog from the loaded log before sending, with the date named; the 409 from the server is shown the same way |
| 5 | Error prevention | Mixing currencies | 3 | The currency is locked after the first trade, with the reason shown |
| 6 | Recognition rather than recall | What the *Opening balance* entry is | 2 | A badge, plus a tooltip-free description in the delete and edit dialogs ("Created from your earlier holding") |
| 9 | Help users recover from errors | Why Delete is refused | 3 | The alert names the later sell's date; the investor can edit or delete that sell first |
| 10 | Help and documentation | How the average is computed | 1 | The line "Fees are included in the average." on the card |

No critical (4) issue remains open. The major (3) issues are resolved in the specs above.

### Accessibility Audit

- **WCAG AA:** passes, by reuse of measured tokens. The one known failure is the destructive menu
  item (Stock Lists F-4), which is already tracked in Carried work. E2E axe states run in the
  four variants: light, dark, Thai light and Thai dark.
- **Keyboard flow:** confirmed on paper. Add trade → dialog (trapped) → save → row menu; row
  menu → Delete → alert dialog (Cancel first) → Undo toast reachable through sonner's hotkey
  region. E2E keyboard specs prove it.
