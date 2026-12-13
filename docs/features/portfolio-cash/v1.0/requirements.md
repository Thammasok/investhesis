---
version: 1.0
status: approved
date: 2026-12-13
source: owner request 2026-12-13 (OQ-3 of Exchange Rates v1.0); extends Portfolios v1.0, v1.1 and Stock Shares v1.0
---

# Requirements: Portfolio Cash

Today a portfolio holds trades only: a buy needs no money and a sell's proceeds go nowhere. This
slice gives every portfolio **cash in two currencies, THB and USD**, like a broker account. The
investor deposits and withdraws cash, records dividends, and **converts between THB and USD at the
rate they actually got**. A buy spends cash in the portfolio's currency and is **refused when
there is not enough**; a sell puts its proceeds back. The conversion rates recorded here become
the THB cost of USD cash, which [Exchange Rates v1.0](../../exchange-rates/v1.0/requirements.md)
uses to convert trades into the base currency. That is why this slice comes first.

## Decisions taken for this slice

All by the owner on 2026-12-13:

- **Build this before Exchange Rates.** It records the investor's own conversion rates, which
  are a truer cost than a provider's reference rate and cover dates before the first fetch.
- **A portfolio holds THB and USD cash at once.** Stocks still trade only in the portfolio's
  currency ([Portfolios v1.1](../../portfolios/v1.1/requirements.md)).
- **Cash comes in by deposit, by conversion between the two currencies, by dividend and by sell
  proceeds.** It goes out by withdrawal, by conversion and by buys.
- **A buy that needs more cash than the portfolio has is refused**, never saved with a negative
  balance.
- **Existing portfolios get an opening deposit** made by the migration, so no past trade breaks
  the rule.
- **A conversion has no fee of its own**; the typed rate includes the spread.
- **The first buy that creates Main carries its deposit**, filled with the buy's cost by default.
- **A portfolio with cash entries cannot be deleted** until they are deleted.
- **Cash shows as balances only**; it is not part of the Weights ring or any value total.

## Actors

- **Investor (owner)** — the signed-in user. Cash entries are private to their account like
  every other row ([NFR-003](#nfr-003)).

## Use Cases

### UC-001

**Deposit or withdraw cash** — On a portfolio's page the investor adds THB or USD cash (money
sent to the broker) or takes it out.

### UC-002

**Convert currency** — The investor converts THB to USD (or back) inside a portfolio, typing the
amount paid and the rate they got: "100,000.00 THB at 35.20 = 2,840.9091 USD".

### UC-003

**Buy within the cash available** — When adding a buy, the investor sees the cash available in
the portfolio's currency and what is left after the trade. A buy that needs more is refused with
the amount missing.

### UC-004

**Sell and get the money back** — A sell adds its proceeds, less the fee, to the portfolio's cash.

### UC-005

**Record a dividend** — The investor records a dividend received for a stock held in the
portfolio, which adds cash.

### UC-006

**See the cash** — The investor sees each portfolio's THB and USD balances on its card and page,
and the dated history of every cash movement, trades included.

## Functional Requirements

### FR-001

The system SHALL keep a **cash log** per portfolio. Each entry has a kind (`deposit`,
`withdrawal`, `conversion`, `dividend`, `opening`), a date (no later than today), an optional time,
a note (optional, up to 500 characters) and its amounts, as positive decimals with up to 4
decimal places (the scale of trade amounts). Entries are ordered by date, then time (no time
first), then creation order, as trades are.

### FR-002

A **deposit** or **withdrawal** SHALL carry one currency (`THB` or `USD`) and an amount. A
deposit adds that amount to the balance in that currency; a withdrawal takes it out.

### FR-003

A **conversion** SHALL carry the currency paid (`from`), the amount paid and the rate as THB per
1 USD (positive, up to 6 decimal places). The amount received in the other currency is computed
exactly (THB to USD divides by the rate; USD to THB multiplies) and rounded half up to 4 decimal
places, and both are stored. It takes the amount paid from one balance and adds the amount
received to the other. A conversion has no fee ([OQ-1](#oq-1)).

### FR-004

A **dividend** SHALL carry a stock the portfolio holds or has held, an amount received (after any
tax withheld), and the portfolio's currency (a dividend is paid in the stock's trading currency,
which is the portfolio's currency). It adds that amount to the balance.

### FR-005

Trades SHALL move cash in the portfolio's currency: a buy takes shares × price + fee; a sell adds
shares × price − fee. The cash log shows these as read-only rows linked to the trade; they are
changed only by editing or deleting the trade.

### FR-006

**No balance may go below zero at any point in the log.** The system SHALL refuse, with a
409 `insufficient_cash` that names the currency, the first date the balance would go negative and
the amount missing, any write that would cause it: a buy, an edit of a trade (amount, date or
portfolio), a withdrawal, a conversion, an edit or delete of a deposit, dividend or conversion,
the restore of a deleted trade, and moving trades between portfolios. This is the same whole-log
check the trade log already does for shares (`negative_position`).

### FR-007

The system SHALL let the investor edit and delete deposits, withdrawals, conversions, dividends and
the opening deposit, with an Undo for 5 s after a delete (as trades have), subject to
[FR-006](#fr-006).

### FR-008

The system SHALL show each portfolio's **THB and USD balances** on its card on `/portfolios` and
on its page; a currency with no entries shows as 0.

### FR-009

The portfolio page (`/portfolios/:id`) SHALL get a **Cash** tab (beside Stocks and Weights,
`tab=cash`) with the two balances, the actions Deposit, Withdraw, Convert and Dividend, and the
cash log as a data table (date, kind, details, THB change, USD change, THB balance, USD balance;
newest first; paged; trade rows link to the stock's Transactions tab). The tab shows even for a
portfolio that holds no stock.

### FR-010

The trade dialog and the first-buy card SHALL show the cash available in the chosen portfolio's
currency on the trade's date and the balance after it, and SHALL show the `insufficient_cash`
problem on the form, with an **Add cash** action that opens a deposit for the missing amount
in that portfolio and currency, then returns to the trade.

### FR-011

When the first buy of an investor with no portfolio creates **Main** (Portfolios v1.0), that buy
needs cash too: the first-buy card SHALL ask for the deposit with the buy, and save both in one
transaction ([OQ-2](#oq-2)).

### FR-012

The migration SHALL give each portfolio with trades one **opening** deposit in its trades'
currency, dated the date of its first trade and ordered before it, for the smallest amount that
keeps the balance from going below zero over its whole log (with sells adding cash). A portfolio
with no trades gets none. Running it again changes nothing.

### FR-013

A portfolio that has cash entries other than trades (or a non-zero balance) SHALL count as **not
empty**: deleting it is refused with the existing 409 `portfolio_not_empty`, until its entries
are deleted ([OQ-3](#oq-3)).

### FR-014

The JSON backup SHALL carry the cash log (a new backup format version); trade rows are not
repeated, since they come from the trades. The CSV export is unchanged.

### FR-015

Every new text SHALL be in the English and Thai catalogues; amounts use the app's number formats
(`formatMoney`) with their currency, in both languages.

## Non-Functional Requirements

### NFR-001

**Performance** — Saving a trade or a cash entry, including the whole-log cash check, answers
within 500 ms p95 with 1,000 trades and 1,000 cash entries in the portfolio (local Supabase).
Opening the Cash tab with 1,000 entries shows the first page within 300 ms once its data is
loaded.

### NFR-002

**Consistency** — A trade and its cash check run in one transaction under a lock per portfolio,
so two writes at the same time (two tabs) can never leave a negative balance between them.

### NFR-003

**Security** — Every cash call needs a signed-in user; each investor reads and writes only their
own portfolios' entries; another investor's portfolio or entry answers 404.

### NFR-004

**Privacy** — Cash amounts, rates and notes are never sent to a third party and never written to
logs (the redaction rules extend to the new fields).

### NFR-005

**Accuracy** — All cash arithmetic is exact decimal (no floats); balances are shown to two
decimals for display, stored and checked at 4.

### NFR-006

**Accessibility** — The Cash tab and the cash dialogs meet WCAG 2.1 AA in light and dark themes,
in Thai and English, are operable by keyboard, and announce errors and saved results.

### NFR-007

**Usability** — The Cash tab works on a 360 px wide phone without the page scrolling sideways.

## Constraints

- Only THB and USD. A portfolio's trade currency rule (Portfolios v1.1) is unchanged.
- The trade log, its average-cost rule and `negative_position` stay as they are; cash is a new
  log beside it, checked in the same transaction.
- Reached only through the API; Supabase Postgres via Drizzle, a migration under
  `supabase/migrations/`, `user_id` on every row, RLS on and no policy.

## Out of Scope

- Converting values into a base currency, fetched rates and the Currency page (Exchange Rates
  v1.0).
- Cash in the Weights ring, concentration or chain values ([OQ-4](#oq-4)).
- Interest, fees not tied to a trade, tax records, and transfers between portfolios.
- Broker import or sync.

## Open Questions

### OQ-1

Resolved (owner, 2026-12-13): a conversion has no fee of its own; the typed rate includes the
spread, and any other charge can be a withdrawal with a note.

### OQ-2

Resolved (owner, 2026-12-13): the first-buy card has a deposit field, filled with the buy's cost
by default, saved in one transaction with the buy and the new Main ([FR-011](#fr-011)).

### OQ-3

Resolved (owner, 2026-12-13): deleting a portfolio with cash entries is refused until its entries
are deleted ([FR-013](#fr-013)).

### OQ-4

Resolved (owner, 2026-12-13): v1.0 shows the THB and USD balances only; cash is not a slice of
the Weights ring nor part of any value total.
