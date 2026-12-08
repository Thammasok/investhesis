---
version: 1.1
status: approved
date: 2026-12-08
source: owner request 2026-12-08 "change Currency in Add trade, move to settings on Portfolios, and remove Currency of Add trade"
builds-on: ../v1.0/requirements.md
---

# Requirements: Portfolio Currency

In [Portfolios v1.0](../v1.0/requirements.md) the trade dialog has **Currency** radios (USD,
THB). They show only for a stock's first trade, default to the stock's trading currency, and
are then locked for that stock ([Stock Shares FR-006](../../stock-shares/v1.0/requirements.md#fr-006),
[Portfolios FR-011](../v1.0/requirements.md#fr-011)). v1.0 left "a currency per portfolio"
out of scope. This slice moves the choice to the portfolio: **each portfolio has a currency,
set in its settings (New portfolio and Edit)**, and every new trade uses it. The Currency radios
leave the trade dialog.

## Decisions taken for this slice

These are owner decisions of 2026-12-08.

- **The currency belongs to the portfolio.** Every new trade takes its portfolio's currency. The
  Add trade and Edit trade dialogs have no Currency field.
- **One cost currency per stock stays.** A trade whose portfolio currency differs from the
  currency of the stock's existing trades is refused (the stock's average, lowest and highest
  prices stay in one currency). Totals, the holdings cache, concentration and exports do not
  change.
- **Existing portfolios start with no currency.** The migration writes none and does not rewrite
  any trade. The investor sets each portfolio's currency before adding a trade to it.
- **Locked once used.** A portfolio's currency can be changed only while it has no trades. A
  portfolio with no currency yet (from the migration) can be given one even if it has trades.
- **"Main" takes the stock's trading currency** when a first trade creates it automatically.

## Actors

- **Investor (owner)** — the signed-in user. Portfolios are private to their account.

## Use Cases

### UC-001

**Set a portfolio's currency** — When creating a portfolio, or in its Edit dialog, the investor
picks USD or THB (for example "Dime USD" or "Dime THB" for a Thai broker account that pays for
US shares in baht).

### UC-002

**Record a trade without choosing a currency** — The investor adds or edits a trade. Price and
fee are entered in the chosen portfolio's currency, which the dialog shows but does not let them
change.

### UC-003

**Finish setting up a migrated portfolio** — A portfolio from before this slice has no currency.
When the investor picks it in the trade dialog, the dialog says so and links to the portfolio's
settings, and the trade cannot be saved there until it has a currency.

## Functional Requirements

### FR-001

The system SHALL store a **currency** on every portfolio: `USD`, `THB`, or none (only on
portfolios that existed before this slice). A portfolio created after this slice always has one.

### FR-002

The **New portfolio** dialog SHALL have a required **Currency** choice (USD, THB) under the name
and description. No option is chosen in advance. Saving without one shows a field error, and no
request is sent.

### FR-003

The **Edit portfolio** dialog SHALL show the Currency choice. While the portfolio
has one or more trades and a currency is set, the choice is shown read-only with the hint "Locked
because this portfolio has trades". When the portfolio has no trades, or has no currency yet, the
investor can change or set it.

### FR-004

The API SHALL refuse a currency change on a portfolio that has trades and already has a currency
(409 `portfolio_currency_locked`), checked under the same lock as trade writes, so a trade saved
at the same moment cannot slip past the check.

### FR-005

The **Add trade** and **Edit trade** dialogs SHALL have no Currency field. Price and fee show
the currency symbol of the portfolio picked in the dialog (`$` USD, `฿` THB), and the preview's
average cost uses it. The **first buy** card of Add stock does the same with the portfolio it
picks.

### FR-006

A new trade SHALL take its portfolio's currency. The API SHALL treat `currency` in the body of
`POST` and `PATCH /stocks/{id}/transactions` as an unknown key (400 `validation_failed` on path
`currency`).

### FR-007

When the picked portfolio's currency differs from the currency of the stock's other trades, the
trade dialog SHALL show, before any request, an error on the Portfolio field naming both
currencies (for example "This stock's trades are in USD; Dime THB uses THB"), and Save SHALL send
nothing. The API SHALL refuse such a trade with the existing 409 `currency_mismatch`.

### FR-008

When the picked portfolio has no currency, the trade dialog SHALL say "Set a currency for
<portfolio> first" with a link that opens that portfolio's Edit dialog, and Save SHALL send
nothing. The API SHALL refuse a trade into such a portfolio with 409 `portfolio_currency_unset`.

### FR-009

Editing an existing trade SHALL keep its stored currency. Moving a trade to another portfolio
(the Portfolio field of Edit trade, or Move all transactions) SHALL keep each trade's currency
and SHALL NOT be checked against the target portfolio's currency ([OQ-1](#oq-1)).

### FR-010

When a first trade creates the "Main" portfolio automatically (the investor has no portfolios
yet), Main SHALL get the stock's trading currency.

### FR-011

The **Portfolios page** cards and the **portfolio detail** header SHALL show the portfolio's
currency, or "Currency not set" (in italic) with a Set currency action that opens the Edit dialog.

### FR-012

Undo after deleting a portfolio SHALL restore its currency too (`POST /portfolios/restore`
carries it).

### FR-013

The JSON backup SHALL carry each portfolio's currency (`BackupV8`, `formatVersion: 8`: `BackupV7`
with `currency: 'USD' | 'THB' | null` on each portfolio). The CSV export does not change.

### FR-014

Every new text (labels, hints, errors, the not-set state) SHALL exist in English and Thai, from
the `portfolios` and `transactions` catalogues.

## Non-Functional Requirements

### NFR-001

**Migration** — The migration adds the column without rewriting any trade or holding row, and it
can run on a populated database without error. No existing trade's currency, price or position
changes.

### NFR-002

**Atomicity** — The currency check of a trade write and the lock check of a currency change run
in the same database transaction as the write, under the existing per-investor locks.

### NFR-003

**Accessibility** — The Currency choice is a labelled combobox (a button that opens a list of USD and THB), the read-only state and its
hint are announced (`aria-describedby`), field errors follow the existing pattern, and the
dialogs pass axe (WCAG AA) in light and dark, English and Thai.

### NFR-004

**Privacy** — The currency is not a secret, but no log line gains a price, fee, share count or
portfolio name.

## Constraints

- Builds on the Stock Shares and Portfolios rules; the stack is unchanged (Supabase migration,
  Fastify module `portfolios`, domain `@investhesis/domain`, web `features/portfolios` and
  `features/transactions`).
- Currencies stay `USD` and `THB` only.

## Out of Scope

- Mixed currencies within one stock, or converting a trade's price between currencies.
- Rewriting the currency of existing trades, or deriving a currency for migrated portfolios.
- A base currency other than THB.
- A currency on lists or chains.

## Open Questions

### OQ-1

Should moving trades into a portfolio with a different currency be refused? **Resolved
2026-12-08 (owner): no.** Moves keep each trade's own currency and are not checked against the
target portfolio ([FR-009](#fr-009)), so a migrated portfolio holding USD and THB stocks can
still be emptied with Move all and deleted. A portfolio may therefore hold trades in a currency
other than its own; new trades always use the portfolio's currency.
