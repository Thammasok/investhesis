---
version: 1.1
status: approved
date: 2026-12-08
requires: design.md
builds-on: ../v1.0/ux-design.md
---

# UX/UI Design: Portfolio Currency

As in the earlier slices, there are no mockups. This slice changes four screens of
[Portfolios v1.0](../v1.0/ux-design.md) and draws only the parts that change. **No new shadcn
component, colour or radius**: it uses `popover`, `command`, `field`, `badge`, `button`, `select`,
`dialog` and `alert`, all installed.

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists
  (field and form errors, focus, toasts, the contrast rule);
- the **Money** pattern of Holdings and Concentration (`$` / `฿` addon, 4 decimals for prices,
  through `lib/number-format.ts`);
- the v1.0 [Portfolio dialog](../v1.0/ux-design.md#portfolio-dialog) (name cut at 60, the form
  mounted with the dialog, `returnFocusTo`, "No changes to save");
- the Currency choice used today by the trade dialog (USD and THB), which moves into the portfolio
  dialog as a combobox (the hand-built `Popover` + `Command` pattern of the party and list pickers).

## Screens in Scope

- **Portfolio dialog** — New portfolio and Edit portfolio gain **Currency**: required, read-only
  when locked, a 409 race error ([FR-002](requirements.md#fr-002), [FR-003](requirements.md#fr-003),
  [FR-004](requirements.md#fr-004)).
- **Portfolios page cards and portfolio detail header** — the currency badge, or "Currency not
  set" with Set currency ([FR-011](requirements.md#fr-011)).
- **Transaction dialog** (Add trade and Edit trade) — Currency removed; the Portfolio select shows
  each portfolio's currency; the not-set and mismatch problems; Set currency on top
  ([FR-005](requirements.md#fr-005), [FR-007](requirements.md#fr-007), [FR-008](requirements.md#fr-008),
  [FR-009](requirements.md#fr-009)).
- **Add stock first-buy card** — the Cost currency radios are removed; the same Portfolio select
  and problems ([FR-005](requirements.md#fr-005), [FR-008](requirements.md#fr-008),
  [FR-010](requirements.md#fr-010)).

## Lo-fi Wireframes

### Portfolio dialog

<pre>
┌ New portfolio ───────────────────────────── [×] ┐
│ Name                                            │
│ [Dime THB                                     ] │
│ Description (optional)                          │
│ [Thai account, US shares paid in baht         ] │
│                                       0/500     │
│ Currency                                        │
│ ( ) USD   ( ) THB                               │   ← nothing chosen in advance
│ Trades in this portfolio use this currency.     │   ← FieldDescription
│ ⚠ Choose a currency.                            │   ← on Create with none (no request)
│                         [Cancel]  [Create]      │
└─────────────────────────────────────────────────┘

Edit, portfolio with trades and a currency (locked):
│ Currency                                        │
│ (•) USD   ( ) THB          (both disabled)      │
│ Locked because this portfolio has trades.       │

Edit, migrated portfolio with no currency:
│ Currency                                        │
│ ( ) USD   ( ) THB                               │
│ Set the currency new trades in this portfolio   │
│ will use. Existing trades keep theirs.          │

Race (409 portfolio_currency_locked):
│ ⚠ This portfolio now has trades, so its         │
│   currency can't change.                        │   ← on the field; combobox switches to locked
</pre>

- **Layout notes** — Currency sits under Description, the last field before the buttons.
- **User flow** — Create without a currency → field error, focus on the Currency combobox. Create →
  the card appears (as v1.0). Edit with only a currency change → Save sends `{ currency }`.
- **Annotations** — When opened from **Set currency** (card or trade dialog), the dialog opens as
  Edit and focuses the Currency combobox instead of Name.

### Portfolios page card and detail header

<pre>
┌ Dime ─────────────── [USD] [⋯] ┐   ┌ Main ──────────────────────── [⋯] ┐
│ US growth names                │   │ Currency not set  [Set currency]  │  ← italic muted text
│ 7 held stocks · 42 trades      │   │ 4 held stocks · 18 trades         │     + ghost sm button
│ USD   $15,230.55               │   │ USD   $8,100.00                   │
│ ≈ ฿525,881.95 at ฿34.5281/USD  │   │ THB   ฿120,000.00                 │
│                    [View →]    │   │                        [View →]   │
└────────────────────────────────┘   └───────────────────────────────────┘

Detail page header:   Dime  [USD]                     [⋯]
                      Main  Currency not set [Set currency]
</pre>

- **Annotations** — The badge sits after the name in the card title row (before `⋯`). The cost
  lines stay per currency as in v1.0: a migrated portfolio can hold both, and after a move
  ([FR-009](requirements.md#fr-009)) any portfolio can.

### Transaction dialog

<pre>
┌ Add trade ─────────────────────────────── [×] ┐
│ Type      (•) Buy  ( ) Sell                   │
│ Portfolio [ Dime THB · THB               ▾ ]  │   ← options: "name · USD|THB" or
│                                               │      "name · Currency not set"
│ Date [📅 8 Dec 2026]   Time [--:--]            │
│ Shares [ 5 ]   Price [฿ 4,100 ]   Fee [฿ 15 ] │   ← symbol from the portfolio
│ Note [                                     ]  │
│ After this buy in Dime THB: 5 shares · avg ฿4,103.0000 │
│                          [Cancel]  [Add trade] │
└───────────────────────────────────────────────┘
   (no Currency row any more)

Portfolio without a currency (FR-008):
│ Portfolio [ Main · Currency not set      ▾ ]  │
│ ⚠ Set a currency for Main first.  [Set currency] │  ← on the field, button = link variant
│ Shares [ 5 ]   Price [ 4,100 ]   Fee [   ]    │  ← no symbol addon, no preview line

Currency differs from the stock's trades (FR-007):
│ Portfolio [ Dime THB · THB               ▾ ]  │
│ ⚠ This stock's trades are in USD; Dime THB    │
│   uses THB. Pick a USD portfolio.             │

No portfolio yet (Main is created):
│ Portfolio [ Main (new)                   ▾ ]  │
│ Your first portfolio is created with this     │
│ trade, in USD (this stock's currency).        │

Edit trade:  the symbol and preview use the trade's own currency; moving it to another
             portfolio shows no currency problem (FR-009).
</pre>

- **User flow** — Pick a portfolio → symbol and preview follow at once. On a problem, Add trade
  stays enabled; pressing it moves focus to the Portfolio select and sends nothing (the form's
  usual "first invalid field" rule). **Set currency** opens the Edit portfolio dialog on top
  ([ADR-003](design.md#key-decisions)); after Save the dialog closes, the portfolio list
  re-reads, the problem clears, focus returns to the Portfolio select, and the typed values stay.
- **Annotations** — The problem shows as soon as the pick is made (not only on submit), because it
  can't be fixed by typing. A server 409 `currency_mismatch` / `portfolio_currency_unset` shows
  the same text on the same field.

### Add stock first-buy card

<pre>
│ ☑ I bought this stock                                       │
│ Portfolio [ Dime THB · THB  ▾ ]   Date [📅 8 Dec 2026] Time [--:--] │
│ Shares [ 10 ]   Price [฿ 4,100 ]   Fee [฿ 15 ]              │
│ Note [                         ]                            │
   (the "Cost currency  ( ) USD ( ) THB" row is removed)

No portfolios yet: "Main (new)", hint "…in USD (this stock's currency)", the symbol follows the
market (USD before a market is chosen, as today).
Portfolio without a currency: the same "Set a currency for Main first. [Set currency]" problem;
Save stock sends nothing and focuses the Portfolio select.
</pre>

- **Annotations** — A new stock has no trades, so there is no mismatch case here.

## Hi-fi Component Specs

### Spec: Portfolio dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Currency combobox | `Field` + `FieldLabel` (`htmlFor="portfolio-currency"`) + `Popover` with a `Button role="combobox"` trigger (`aria-expanded`, `aria-describedby` hint and error) | `outline` | `w-full justify-between font-normal` | default, focus ring, error (`data-invalid`, `FieldError id="portfolio-currency-error"`), disabled (locked or pending) |
| Currency option | `Command` (hidden input named Currency, no visible search) + `CommandList` named Currency + two `CommandItem`s (USD, THB) with the item check mark on the chosen one | — | popover as wide as the trigger, `p-0` | chosen, active, closed on select (focus returns to the trigger) |
| Hint | `FieldDescription` (`id="portfolio-currency-hint"`) | — | — | create, locked, not-set wording |
| Submit | `Button` | `default` | as v1.0 | busy `aria-disabled` |

- **Placeholder** — an empty combobox reads "Select a Currency" (muted; its own text, `currency.select`).
  The card badge, the detail header and the trade dialog's Portfolio option keep "Currency not set",
  which is a status, not a prompt.
- **Locked** — the combobox trigger is `disabled` (out of the tab order); the hint is still read
  through `aria-describedby` on it, and the label stays in the dialog's reading order.
- **Keyboard** — Enter or Space on the trigger opens the list, ArrowUp/ArrowDown move, Enter picks,
  typing U or T narrows; Esc closes only the list; picking closes it and focus returns to the trigger.

### Spec: Card and detail header

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Currency badge | `Badge` | `outline` | `tabular-nums`; `data-portfolio-currency=<id>` | — |
| Not set text | `span` | — | `text-sm italic text-muted-foreground` | — |
| Set currency | `Button` | `ghost` / `sm` | — | hover, focus ring; `aria-describedby` the not-set text; opens Edit with `returnFocusTo` = this button |

### Spec: Transaction dialog and first-buy card

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Portfolio option | `SelectItem` | — | name, then `<span className="text-muted-foreground"> · USD</span>` (not set: italic "Currency not set") | — |
| Portfolio problem | `FieldError id="tx-portfolio-error"` (`stock-buyPortfolio-error` on Add stock), with a `Button variant="link" size="sm"` "Set currency" after the text | — | `h-auto p-0` on the button | shown on pick and on submit |
| Price / Fee addon | `InputGroupAddon` | — | as today | `$`, `฿`, or no addon while the currency is unknown |
| Preview line | `p` | — | as today | hidden while the currency is unknown |
| Removed | the `FieldSet data-field="currency"` of the trade dialog and the "Cost currency" `FieldSet` of Add stock | — | — | — |

- **Accessibility** — The Select trigger keeps `aria-invalid` and `aria-describedby`
  (`tx-portfolio-error`, plus the Main hint when shown). The Set currency button sits inside the
  error text, after it in tab order. The error text has no `role="alert"` (field errors follow
  the existing `FieldError` pattern). The nested dialog traps focus; Escape closes only it, and
  focus goes back to the Portfolio select.

## Responsive summary

- Portfolio dialog: the combobox fills the dialog width at 360 px.
- Card title row: the name wraps (`wrap-anywhere`) and the badge stays beside `⋯`; "Currency not
  set" and Set currency wrap onto their own line under the name below `sm`.
- Transaction dialog: the problem text wraps; the Set currency button may wrap to the next line.
  Nothing scrolls sideways at 360 px.

## Thai

- New keys: `portfolios`: `currency.label` "สกุลเงิน", `currency.hint` "รายการซื้อขายในพอร์ตนี้ใช้สกุลเงินนี้",
  `currency.locked` "ล็อกไว้เพราะพอร์ตนี้มีรายการซื้อขายแล้ว", `currency.notSet` "ยังไม่ได้ตั้งสกุลเงิน",
  `currency.set` "ตั้งสกุลเงิน", `currency.required`, `currency.lockedRace`, `currency.notSetHint`;
  `transactions`: `dialog.portfolioUnset` "ตั้งสกุลเงินของ {{name}} ก่อน", `dialog.portfolioMismatch`,
  and the Main hint with the currency. Removed: `transactions` `dialog.currency`,
  `dialog.currencyHint`, and `stocks` `form.costCurrency`. Final wording goes through the
  `translator-en-th` pass in the web task.
- `USD` and `THB` stay as codes in both languages (they are in the `englishLeaks` allowlist).

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | The trade's currency was only implied by the symbol | 2 | Each Portfolio option shows its currency; the symbol and preview follow the pick |
| 3 | User control and freedom | Fixing a not-set portfolio by leaving the dialog would lose the typed trade | 3 | Set currency opens a nested dialog and keeps the values (ADR-003) |
| 5 | Error prevention | A mismatched pick was only refused on save | 2 | The problem shows on pick, before any request |
| 9 | Help users recognise and recover from errors | "Locked" alone doesn't say why | 2 | The hint names the reason ("has trades") |
| 4 | Consistency and standards | The Currency row moves from one dialog to another | 1 | Same Currency choice, same codes |

No unresolved issue at score 3 or 4.

### Accessibility Audit

- **WCAG AA** — only existing tokens: `foreground`, `muted-foreground` (measured 4.5:1 or more in
  both themes by the v1.0 suites), the outline badge (`border-muted-foreground`), link and ghost
  buttons. Pass.
- **Keyboard flow** — Portfolio dialog: Name → Currency (one tab stop: a combobox
  that opens a list with the arrow keys; skipped when locked) → Description → Cancel → Create. Trade dialog: Type → Portfolio →
  (Set currency when shown) → Date → … . Confirmed against the existing tab order.
- **axe** — the new states join the a11y walker (light, dark, Thai): New portfolio with the
  currency error, Edit locked, Edit not set, a card with Currency not set, the trade dialog with
  the not-set and mismatch problems, and the nested Edit dialog over the trade dialog.
