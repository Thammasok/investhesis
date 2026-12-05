---
version: 1.0
status: approved
date: 2026-12-05
source: Multi-Market Stock Watchlist Brief.md (UC-003, FR-006; open question "holdings lots vs average cost")
replaces: ../../holdings-concentration/v1.0/requirements.md (FR-001, FR-002, FR-004)
---

# Requirements: Stock Shares (transaction log)

Today a held stock stores one hand-typed total: shares, average cost and a cost currency
([Holdings and Concentration v1.0](../../holdings-concentration/v1.0/requirements.md)). This slice
replaces that total with a **log of share transactions** (buys and sells) per stock. The stock's
position is then worked out from the log: **total shares, average cost, lowest and highest buy
price**. The concentration view, the Held marker and the exports read the same figures as before,
but those figures now come from the log.

## Decisions taken for this slice

These are owner decisions of 2026-12-05.

- **Buys and sells.** A buy adds shares and a sell removes them. There are no splits, stock
  dividends or transfers. This closes brief open question "holdings lots vs average cost" in
  favour of a transaction log, with the position derived by the weighted-average method (no
  lot matching).
- **Each transaction records** its type, a date with an optional time, shares, price per share,
  an optional fee, a currency and an optional note.
- **One currency per stock.** The stock's first transaction sets its cost currency (default: the
  stock's trading currency). Every later transaction of that stock uses the same currency, so the
  average, lowest and highest prices are always in one currency.
- **Existing holdings become one opening buy.** A held stock with known shares and average cost
  becomes one buy marked *Opening balance*. A stock held with an unknown amount stays
  "held, no transactions".
- **Lowest and highest price** come from buy prices per share, without fees. Concentration's
  value at cost is total shares × average cost.

## Actors

- **Investor (owner)** — the signed-in user. Transactions are private to their account, like
  every other row ([NFR-003](#nfr-003)).

## Use Cases

### UC-001

**Record a trade** — On a stock's page the investor adds a buy or a sell with its date, shares,
price, fee and note. The position summary updates straight away.

### UC-002

**Correct the log** — The investor edits or deletes a past transaction (a typo, a missed fee).
They can undo a delete for a few seconds.

### UC-003

**See my position** — On the stock page the investor sees total shares, average cost, cost
basis, lowest and highest buy price, and the transactions in date order. On the stocks table and
the list page they see the held shares.

### UC-004

**Start holding when adding a stock** — In the Add stock form the investor can enter the first
buy, so a new stock does not need a second step.

### UC-005

**Keep my existing data** — After the upgrade, every holding saved before it shows up as an
opening buy with the same shares and cost. Concentration figures are unchanged.

## Functional Requirements

### FR-001

The system SHALL let the investor add a **transaction** to a saved stock, with these fields:
**type** `buy | sell`; **date** (required, a real calendar date no later than the investor's today);
**time** (optional, `HH:mm`, the investor's local time, with no time zone stored); **shares**
(greater than 0, up to 4 decimal places); **price per share** (0 or more, up to 4 decimal places);
**fee** (optional, 0 or more, up to 4 decimal places, in the transaction currency); **currency**
(`USD | THB`); and **note** (optional, 1 to 500 characters counted in code points, trimmed, and an
empty note means none).

### FR-002

The system SHALL let the investor edit any field of a transaction, and delete a transaction with
an Undo offered for 5 seconds that restores the same entry.

### FR-003

The system SHALL order a stock's transactions **chronologically**: by date, then by time (an
entry with no time comes before any timed entry on the same day), then by the order in which they
were created. Every figure in [FR-005](#fr-005) is computed in this order. The page lists the
transactions newest first.

### FR-004

The system SHALL refuse any add, edit or delete that would make the running share total **fall
below 0** at any point in the chronological order: a sell larger than the shares held on its
date, or a change to an earlier buy that a later sell depends on. The refusal SHALL name the
date where the total would go negative, and SHALL leave the log unchanged.

### FR-005

The system SHALL compute a stock's **position** from its transactions, using exact decimals:

- **Total shares** = sum of buy shares − sum of sell shares.
- **Average cost per share** (weighted average, fees included): each buy adds
  `shares × price + fee` to the cost basis and its shares to the total. Each sell takes shares out
  at the current average, so a sell does not change the average. When the total reaches 0, both
  the cost basis and the average reset, and the next buy starts a new average.
- **Cost basis** = total shares × average cost.
- **Lowest buy price** and **highest buy price** = the lowest and highest price per share among
  the buys, without fees ([OQ-1](#oq-1)).
- **Transaction count**, and the date of the first and the last transaction.

A sell's fee is stored and shown, but it does not change the average cost. Realised gain is out
of scope.

### FR-006

The system SHALL keep **one cost currency per stock**. A stock with no transactions takes its
currency from its first transaction, which defaults to the stock's trading currency. Any later
transaction in another currency SHALL be refused. While the stock has transactions, the form shows
the currency without letting it change. The investor can change the currency only by deleting
every transaction first.

### FR-007

The system SHALL treat a stock as **held** when its total shares are greater than 0, or when it
is marked *held, amount unknown* and has no transactions. The investor can set or clear that mark
on a stock with no transactions. Adding a transaction replaces the mark. When a stock's sells bring
its total to 0, it is **not held**, and the page says "Sold out".

### FR-008

The system SHALL show a **Position** card on the stock page with total shares, average cost
(currency symbol, up to 4 decimals), cost basis (currency symbol, 2 decimals), lowest and highest
buy price, and the transaction count. It SHALL also show a **Transactions** list with one row per
entry: type, date and time, shares, price, fee, value (`shares × price`), note, and an *Opening
balance* label when the entry has one. Each row has Edit and Delete actions. A stock with no
transactions shows an empty state with Add buy, plus the held-unknown mark when it applies.

### FR-009

The system SHALL keep the **Held** column on the stocks table and the list page. It reads the
total shares from [FR-005](#fr-005), and still sorts held stocks first, then by shares from most
to fewest with an exact compare, then by ticker.

### FR-010

The system SHALL let the **Add stock** form record an optional first buy (date, time, shares,
price, fee, currency, note), saved in the same transaction as the stock. The **Edit stock** form
no longer edits the holding. It links to the stock page's Position card instead.

### FR-011

The system SHALL compute the **concentration value at cost** from [FR-005](#fr-005)
(total shares × average cost, in the stock's cost currency, converted from USD at the saved rate).
A held-unknown stock stays in the left-out list, as today. With the same data, every
concentration figure SHALL equal the figure shown before the upgrade.

### FR-012

The system SHALL **migrate** existing data in one database migration:

- A held stock with both shares and average cost becomes one buy with that shares, price and
  currency, no fee, dated on the migration day with no time, and marked *Opening balance*.
- A held stock missing either amount becomes *held, amount unknown*, with no transactions.
- A stock that is not held is left unchanged.

The migration SHALL run safely on populated data, and a second run SHALL change nothing.

### FR-013

The system SHALL include transactions in the **JSON backup** as a new format version, with every
field and the opening-balance mark. It SHALL write the derived `shares`, `average_cost` and
`cost_currency` columns in the CSV export as before, so existing spreadsheets keep working. The CSV
import keeps ignoring those columns, as it does today.

### FR-014

The system SHALL show every new label, message and empty state in **Thai and English**
(i18n v2.0). Numbers, dates in files and the data sent to the API stay canonical in both
languages.

### FR-015

The system SHALL limit a stock to **1,000 transactions**. When the limit is reached, Add is
disabled with a note giving the limit, and the API answers `409 transaction_limit`.

## Non-Functional Requirements

### NFR-001

**Performance** — Adding, editing or deleting a transaction responds within 500 ms
(API p95, local Supabase, single user, a stock with 1,000 transactions). This is the bar of
Holdings v1.0 [NFR-002](../../holdings-concentration/v1.0/requirements.md#nfr-002).

### NFR-002

**Performance** — With 200 stocks of 100 transactions each, `GET /stocks` (which carries each
stock's position) answers within 500 ms p95. A concentration regroup in the browser stays under
200 ms, as in Holdings [NFR-001](../../holdings-concentration/v1.0/requirements.md#nfr-001).

### NFR-003

**Security** — Every transaction call needs a signed-in user, and each user reads and writes
only their own rows. Another user's stock or transaction answers `404 not_found`. The new table
has RLS on, no policy, and a composite `(stock_id, user_id)` foreign key with delete cascade.

### NFR-004

**Privacy** — Shares, prices, fees and notes are never sent to a third party and never written to
logs or error reports. Log redaction covers the new fields by name. No request body carrying a
transaction is logged, and a logged database error carries no row values.

### NFR-005

**Accuracy** — All position arithmetic is exact decimal arithmetic on strings and BigInt, never
floats. Average cost is kept to 4 decimals, rounded half up only when shown or stored. A
property-based test checks that the derived figures match a reference computation over random
logs.

### NFR-006

**Accessibility** — The Position card, the Transactions list and the transaction dialog are
fully keyboard-operable and meet WCAG 2.1 AA contrast in light and dark themes, in English and
Thai. Buy and sell are told apart by text, never by colour alone.

### NFR-007

**Usability** — The stock page, with its transactions, works on a 360 px wide phone without
horizontal page scrolling. Below `sm`, the transaction list becomes stacked rows.

### NFR-008

**Compatibility** — `GET /stocks` and `GET /stocks/{id}` keep their `holding` field shape
(`null`, or `{ shares, averageCost, costCurrency }` with decimal strings), so concentration and
the filters need no change. New position fields are added next to it.

## Constraints

- Stock data and vocabulary come from `@investhesis/domain`. The position calculation lives
  there, so the API and the web compute the same figures.
- Data is reached only through the API, on Supabase Postgres via Drizzle. There is one migration
  under `supabase/migrations/`, and every new row carries a `user_id`.
- There are no live prices, so there is no market value, unrealised gain or price chart.

## Out of Scope

- Realised and unrealised gain or loss, tax lots, FIFO or specific-lot matching.
- Splits, stock dividends, cash dividends, transfers between brokers, and corporate actions.
- Importing transactions from a broker statement or CSV (Dime, SBITO).
- Mixed currencies within one stock, and currency conversion per transaction.
- Linking a transaction to a Thesis log buy or sell entry.
- Writing to holdings through `PATCH /stocks` `holding`. That write path is removed (see
  [OQ-2](#oq-2)).

## Open Questions

### OQ-1

Should the lowest and highest buy prices cover **every buy in the log**, or only the buys since
the stock last reached 0 shares (the current position)? **Proposed:** every buy in the log,
labelled "Lowest buy" and "Highest buy", because a sold-out stock still has a useful price
history.
**Resolved 2026-12-05:** every buy in the log (owner approved the proposal).

### OQ-2

`PATCH /stocks/{id}` with `holding` is replaced by the transaction routes. **Proposed:** it now
answers `400` for the `holding` key, except `holding: null` on a stock with no transactions (which
clears the held-unknown mark). The only client is our web app, so nothing outside breaks.
**Resolved 2026-12-05:** approved. Design refines it: `holding: {}` (mark held, amount unknown) and
`holding: null` (clear the mark) are accepted only on a stock with no transactions; any amount is
`400` (see [design ADR-004](design.md#key-decisions)).
