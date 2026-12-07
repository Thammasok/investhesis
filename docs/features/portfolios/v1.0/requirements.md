---
version: 1.0
status: approved
date: 2026-12-07
source: Multi-Market Stock Watchlist Brief.md (UC-003, FR-006); owner request 2026-12-07 "create portfolio and include transactions to portfolio"
builds-on: ../../stock-shares/v1.0/requirements.md
---

# Requirements: Portfolios

[Stock Shares v1.0](../../stock-shares/v1.0/requirements.md) gave each stock a log of buys and
sells, and the stock's position comes from that log. Nothing sits above the log, so the investor
cannot tell which shares are held at which broker or for which purpose. This slice adds
**portfolios**: named containers the investor creates (for example "Dime", "SBITO",
"Long-term"). **Every transaction belongs to exactly one portfolio.** A stock's position is
worked out per portfolio and in total, and portfolios become a page, a scope, a filter and a
breakdown on the stock page.

## Decisions taken for this slice

These are owner decisions of 2026-12-07.

- **A portfolio is a named container of transactions.** The investor can have several. A stock
  can be held in more than one portfolio at the same time.
- **The portfolio is required on every transaction.** The migration creates one portfolio per
  investor who has transactions, named "Main", and assigns every existing transaction to it
  (including the *Opening balance* buys of Stock Shares v1.0).
- **Stock trades only.** A portfolio has no cash ledger: there are no deposits, withdrawals,
  cash balance or dividends.
- **Four surfaces:** a portfolio page (list and detail), a portfolio entry in the Scope select
  of `/concentration` and `/chains`, a portfolio filter in the Filters sheet, and a per-portfolio
  breakdown on the stock page with a portfolio picker in the transaction dialog.

## Actors

- **Investor (owner)** — the signed-in user. Portfolios are private to their account, like every
  other row.

## Use Cases

### UC-001

**Organise holdings by portfolio** — The investor creates, renames and deletes portfolios, and
sees the list of portfolios with what each holds.

### UC-002

**Record a trade in a portfolio** — When adding or editing a transaction, the investor picks the
portfolio it belongs to. Moving a transaction to another portfolio is an edit.

### UC-003

**Review one portfolio** — The investor opens a portfolio and sees its held stocks, with shares,
average cost, cost basis and each stock's weight in that portfolio.

### UC-004

**Analyse by portfolio** — The investor narrows `/concentration`, `/chains` and the stock tables
to one portfolio, and the figures (value at cost, shares) are those of that portfolio only.

### UC-005

**See a stock across portfolios** — On a stock page, the investor sees the total position plus
one line per portfolio that holds the stock, and can narrow the transaction list to one
portfolio.

## Functional Requirements

### FR-001

The system SHALL let the investor **create a portfolio** with a **name** (required, 1 to 60
characters counted in code points, trimmed) and an optional **description** (1 to 500 code
points, trimmed; empty means none). Names are unique per investor, compared case-insensitively
after trimming; a taken name is refused and names the existing portfolio.

### FR-002

The system SHALL let the investor **rename** a portfolio and edit its description, with the same
rules as [FR-001](#fr-001).

### FR-003

The system SHALL let the investor **delete** a portfolio that has no transactions, with an Undo
offered for 5 seconds that restores the same portfolio (id, name, description). A portfolio that
has transactions cannot be deleted until they are moved out ([FR-004](#fr-004), [OQ-2](#oq-2)).
The investor's **last portfolio cannot be deleted**.

### FR-004

The system SHALL let the investor **move every transaction** of one portfolio into another
portfolio in one atomic step. The dialog names how many transactions and stocks move. Afterwards
the source portfolio is empty and can be deleted. (Merging two logs that are each never negative
can never go negative, so this move is never refused for [FR-008](#fr-008).)

### FR-005

The system SHALL ensure every investor has **at least one portfolio**. An investor who has none
when they save their first transaction (from the stock page or the Add stock form) gets one named
"Main" in the same database transaction.

### FR-006

The system SHALL require a **portfolio** on every transaction (Stock Shares
[FR-001](../../stock-shares/v1.0/requirements.md#fr-001)). The transaction dialog and the Add
stock first-buy card show a Portfolio select. The default is the portfolio of the stock's latest
transaction; if the stock has none, the default is the investor's first portfolio in display
order. A transaction cannot name another investor's portfolio.

### FR-007

The system SHALL let the investor **change a transaction's portfolio** by editing it, under the
same checks as any other edit ([FR-008](#fr-008)).

### FR-008

The system SHALL apply Stock Shares
[FR-004](../../stock-shares/v1.0/requirements.md#fr-004) (no running total below 0) **per
portfolio**. A sell must be covered by the shares held **in its own portfolio** on its date, and
an add, edit (including a portfolio change) or delete that would make any portfolio's running
total fall below 0 is refused, naming the portfolio and the date.

### FR-009

The system SHALL compute a **position per portfolio** with the Stock Shares
[FR-005](../../stock-shares/v1.0/requirements.md#fr-005) rules (weighted average, fees in, a sell
leaves the average unchanged, reset at 0), using only that portfolio's transactions. Lowest and
highest buy price, transaction count and first and last dates are also given per portfolio.

### FR-010

The system SHALL compute the stock's **total position** from its per-portfolio positions:
total shares = sum of the portfolios' shares; total cost basis = sum of the portfolios' cost
bases; average cost = total cost basis ÷ total shares, rounded half up to 4 decimals; lowest and
highest buy over every buy of the stock ([OQ-1](#oq-1)). The `holding` field, the Held column,
concentration in the `all` and `held` scopes, the filters and the exports read this total.

### FR-011

The system SHALL keep **one cost currency per stock** across all its portfolios (Stock Shares
[FR-006](../../stock-shares/v1.0/requirements.md#fr-006) is unchanged). A portfolio can therefore
hold USD stocks and THB stocks side by side.

### FR-012

The system SHALL show a **Portfolios page** at `/portfolios`, reached from a sidebar entry
"Portfolios". It lists every portfolio in display order (by name, code-unit order after case
folding) with: name, description, number of held stocks, number of transactions, and cost basis
as a USD total and a THB total, plus a THB-converted total at the saved USD/THB rate. The
converted total leaves out USD amounts when no rate is saved and says so. The page has New
portfolio, and per portfolio a menu with Rename, Move all transactions…, and Delete.

### FR-013

The system SHALL show a **portfolio detail page** at `/portfolios/:id` (breadcrumb = portfolio
name) with the portfolio's held stocks in a table: ticker, name, market, shares, average cost,
cost basis, and weight (the stock's cost basis converted to THB ÷ the portfolio's converted
total, one decimal, exact half up; USD stocks without a rate get no weight and are named in a
note). The table is sortable and uses the shared search box and Filters sheet. It links to
`/concentration?scope=<portfolio>` and to each stock's page. A portfolio with no held stocks shows
an empty state. A stock sold out in this portfolio is not listed ([OQ-3](#oq-3)).

### FR-014

The system SHALL add each portfolio to the **Scope** select of `/concentration` and `/chains`,
labelled with its name and held-stock count. In a portfolio scope, the stocks are those **held in
that portfolio** and every figure (count, value at cost, shares) uses **that portfolio's
position**, not the stock's total. The scope lives in the address like the other scopes; an
unknown or deleted portfolio falls back to `all` with one note, as a deleted list does today.

### FR-015

The system SHALL add a **Portfolio** filter to the Filters sheet on `/stocks`, `/lists/:id`,
`/concentration`, `/chains` and `/portfolios/:id`. Its options are the investor's portfolios, each
with its count of stocks held there; a stock matches when it is held in any chosen portfolio (OR
within the filter, AND with the other filters, as today). A stock held in no portfolio matches
"Not held in any portfolio", which is listed last. The filter is a repeatable address param
carrying the portfolio id.

### FR-016

The system SHALL extend the stock page:

- The **Position** card shows the total position ([FR-010](#fr-010)) and, when the stock has
  transactions in more than one portfolio, one row per portfolio with shares, average cost and
  cost basis (a sold-out portfolio row says "Sold out" and is kept while it has transactions).
- The **Transactions** section shows each entry's portfolio and has a portfolio picker ("All
  portfolios" by default) that narrows the list in the browser without a request.

### FR-017

The system SHALL include portfolios in the **JSON backup** as a new format version: a
`portfolios` array (id, name, description, created and updated times) and a `portfolioId` on every
transaction. The CSV export keeps its columns and writes the total position, as today.

### FR-018

The system SHALL **migrate** existing data in one migration: for each investor with at least one
transaction, create one portfolio named "Main" and set every transaction's portfolio to it; then
make the portfolio required. The migration SHALL run safely on populated data, and a second run
SHALL change nothing. With the migrated data, every figure on every page SHALL equal the figure
shown before the upgrade.

### FR-019

The system SHALL limit an investor to **50 portfolios**. At the limit New portfolio is disabled
with a note giving the limit, and the API answers `409 portfolio_limit`.

### FR-020

The system SHALL show every new label, message and empty state in **Thai and English**
(i18n v2.0). Portfolio names are shown as typed in both languages; the default name "Main" is the
stored text, not a translated label. Addresses, files and request bodies stay canonical.

## Non-Functional Requirements

### NFR-001

**Performance** — Creating, renaming or deleting a portfolio, and adding, editing or deleting a
transaction, respond within 500 ms (API p95, local Supabase, single user, a stock with 1,000
transactions spread over 10 portfolios). Moving every transaction of a portfolio with 1,000
transactions responds within 1 s p95.

### NFR-002

**Performance** — With 200 stocks of 100 transactions each over 10 portfolios, `GET /stocks`
(carrying the per-portfolio positions) answers within 500 ms p95, and `/portfolios` and
`/portfolios/:id` render within 300 ms after their data arrives. Changing scope, filter, search
or sort on any page sends no request, and a regroup stays under 200 ms, as in Holdings
[NFR-001](../../holdings-concentration/v1.0/requirements.md#nfr-001).

### NFR-003

**Security** — Every portfolio call needs a signed-in user, and each user reads and writes only
their own rows. Another user's portfolio, or a transaction pointing at it, answers
`404 not_found`. The new table has RLS on, no policy, and the transaction-to-portfolio link is a
composite `(portfolio_id, user_id)` foreign key, so a transaction can never belong to another
user's portfolio.

### NFR-004

**Privacy** — Portfolio names and descriptions can name a broker or a purpose, so they are
treated like notes: never sent to a third party, never written to logs or error reports. Log
redaction covers the new fields by name, and no request body carrying them is logged.

### NFR-005

**Accuracy** — Per-portfolio and total figures use exact decimal arithmetic on strings and
BigInt, never floats. A property-based test checks over random logs spread over random portfolios
that each portfolio's figures match a reference computation, that the totals equal the sums of
[FR-010](#fr-010), and that a one-portfolio log gives exactly the Stock Shares v1.0 figures.

### NFR-006

**Atomicity** — Every write that touches more than one row (move all transactions, first
transaction with the implicit "Main", delete with its checks) runs in one database transaction;
a failure leaves nothing changed.

### NFR-007

**Accessibility** — The portfolio pages, dialogs, Scope and filter entries, the Position
breakdown and the transaction portfolio picker are keyboard-operable, keep focus in a predictable
place after each action, and meet WCAG 2.1 AA contrast in light and dark themes, in English and
Thai (axe clean).

### NFR-008

**Usability** — `/portfolios` and `/portfolios/:id` work on a 360 px wide phone without
horizontal page scrolling; below `sm` the detail table becomes stacked rows, as the transactions
list does.

### NFR-009

**Compatibility** — `GET /stocks` and `GET /stocks/{id}` keep the `holding` shape (the total,
[FR-010](#fr-010)) and the transaction routes keep their paths; the new `portfolioId` is added to
transaction bodies and answers. Concentration and chains code paths that read `holding` keep
working in the `all`, `held`, `favorites` and list scopes unchanged.

## Constraints

- The per-portfolio and total position rules live in `@investhesis/domain`, so the API and the
  web compute the same figures.
- Data is reached only through the API, on Supabase Postgres via Drizzle; one migration under
  `supabase/migrations/`; every new row carries a `user_id`.
- No live prices: there is no market value, unrealised gain or performance per portfolio.

## Out of Scope

- A cash ledger: deposits, withdrawals, cash balance, buying power, dividends.
- Transfers of shares between portfolios as their own transaction type (a move is an edit of the
  transaction's portfolio, [FR-007](#fr-007)).
- A currency per portfolio, or a base currency other than THB.
- Realised and unrealised gain, returns, time-weighted or money-weighted performance.
- Importing transactions or portfolios from a broker statement or CSV.
- Sharing a portfolio with another user, and portfolio targets or rebalancing.
- Ordering portfolios by hand (they are ordered by name).

## Open Questions

### OQ-1

How is the **total average cost** worked out when a stock's trades are split over portfolios?
**Proposed:** total cost basis ÷ total shares, where each portfolio's cost basis comes from its own
weighted average ([FR-010](#fr-010)). This is consistent with what each portfolio shows, and it is
exactly today's figure while everything sits in "Main". The alternative (one weighted average over
the whole log, ignoring portfolios) can disagree with the sum of the portfolio rows after a sell.
**Resolved 2026-12-07:** approved as proposed.

### OQ-2

What happens on **Delete** of a portfolio that still has transactions? **Proposed:** Delete is
offered only for an empty portfolio; for a non-empty one the menu explains why and points to
"Move all transactions…" ([FR-003](#fr-003), [FR-004](#fr-004)). Deleting the trades with the
portfolio is not offered, so no trade history is lost by accident.
**Resolved 2026-12-07:** approved as proposed.

### OQ-3

What counts as **"in a portfolio"** for the detail page, the scope and the filter? **Proposed:**
the stock is **held** there (that portfolio's shares > 0). A stock whose trades in that portfolio
are all sold out is not listed; its trades stay visible on the stock page under that portfolio.
**Resolved 2026-12-07:** approved as proposed.
