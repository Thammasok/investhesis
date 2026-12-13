---
version: 1.0
status: draft
date: 2026-12-13
source: Multi-Market Stock Watchlist Brief.md (value weights in one base currency); extends Holdings and Concentration v1.0 (FR on the USD to THB rate)
depends_on: ../../portfolio-cash/v1.0/requirements.md
---

# Requirements: Exchange Rates

Today the investor types one USD to THB rate in the concentration Settings dialog, and every value
at cost (concentration, value chains, portfolio cards) is converted with that single rate, whatever
day the shares were bought. This slice replaces it with a **dated history of USD/THB rates**,
fetched on demand from a free public provider and overridable per date, converts each trade at
**its own day's rate**, and lets the investor choose **THB or USD as the base currency**. A new
Settings › Currency page shows the rates, their source and the history.

## Decisions taken for this slice

All by the owner on 2026-12-13:

- **Scope:** fetched rates, rate history by date, a choice of base currency and a rates page.
- **Provider: Frankfurter** (ECB reference rates, free, no key). The design verifies that it
  publishes THB ([OQ-1](#oq-1)).
- **Portfolio Cash comes first.** The investor's own THB/USD conversions
  ([Portfolio Cash v1.0](../../portfolio-cash/v1.0/requirements.md)) are the first source of a
  trade's cost in THB; fetched and manual rates fill in where no conversion covers it.
- **Cost converts at the trade's own rate, never today's**, so a value at cost in the base
  currency stays fixed when the rate moves later.
- **The first fetch takes the provider's default range**; later fetches add the dates after the
  newest fetched one.
- **On demand only.** Rates are fetched when the investor asks for them; there is no background
  job or schedule.
- **Manual rates override per date.** The investor can type a rate for any date. It wins over the
  fetched rate for that date and is marked manual.
- **No FX gain or loss in v1.0.** There are no live prices, so no market value; the gap between
  trade-date and today's rate is not shown.

## Actors

- **Investor (owner)** — the signed-in user. Their manual rates and base currency are private to
  their account, like every other row ([NFR-003](#nfr-003)).
- **FX provider** — an outside service that answers public USD/THB reference rates. It never
  receives anything about the investor ([NFR-004](#nfr-004)).

## Use Cases

### UC-001

**Fetch rates** — On Settings › Currency the investor presses Fetch rates. The app gets the
USD/THB rates it does not yet have, up to today, and shows how many days were added and the date
of the newest rate.

### UC-002

**See the rate history** — The investor sees the latest rate with its date and source, and a
table of past rates (date, rate, fetched or manual), newest first.

### UC-003

**Override a rate** — The investor types their own rate for a date (for example their broker's
actual conversion), later edits it, or removes it so the fetched rate applies again.

### UC-004

**Choose the base currency** — The investor picks THB or USD. Every value at cost across the app
is then shown in that currency.

### UC-005

**See values at the trade-date rate** — On `/concentration`, `/chains` and the portfolio pages the
investor sees value at cost in the base currency, where each trade was converted at its own day's
rate, and is told which holdings were left out because a rate is missing.

## Functional Requirements

### FR-001

The system SHALL store USD/THB rates by calendar date as **THB per 1 USD**, a positive decimal
with up to 6 decimal places (the precision of today's saved rate), each with its source:
`fetched` (shared by every investor, since it is public data) or `manual` (one investor's own).

### FR-002

The system SHALL fetch rates from the FX provider **only when the investor asks** (Fetch rates).
The first fetch stores what the provider returns by default; a later fetch adds every provider
date after the newest fetched date up to today ([OQ-2](#oq-2)). A fetched date that is already
stored is not changed.

### FR-003

A fetch SHALL report its result to the investor: the number of dates added (zero is a valid
answer: "Rates are up to date") and the newest rate's date. A provider failure, timeout or answer
that cannot be read SHALL add nothing, keep every stored rate, and show an error the investor can
retry. A failed fetch SHALL never block any other action in the app.

### FR-004

The system SHALL let the investor add a manual rate for any date up to today, edit it and delete
it. A date has at most one manual rate per investor. While it exists, the manual rate is the one
used for that date for that investor; once deleted, the fetched rate for that date applies again.

### FR-005

The **rate for a date** SHALL be, for the investor: their manual rate on that date, else the
fetched rate on that date, else the newest rate (manual or fetched) on the closest earlier date.
Weekends and holidays, which the provider does not publish, so take the previous working day's
rate. A date with no rate on or before it has **no rate**.

### FR-006

The system SHALL let the investor choose the base currency, `THB` (default) or `USD`. The choice
is saved with their settings and applies on every device.

### FR-007

The system SHALL compute each held position's **cost in the base currency** from its trade log:
a buy in another currency adds shares × price + fee converted at the **portfolio's cash rate**
on the trade date; a sell removes cost in proportion to the shares sold, at the position's
average base cost (the same average-cost rule the trade log already uses in its own currency).
A trade already in the base currency is not converted. The portfolio's cash rate is the average
THB cost of 1 USD of the portfolio's USD cash
([Portfolio Cash v1.0](../../portfolio-cash/v1.0/requirements.md)): a conversion adds USD at its
own typed rate, every other USD inflow (deposit, dividend, sell proceeds, opening deposit) at the
rate for its date ([FR-005](#fr-005)), and an outflow leaves the average unchanged
([OQ-3](#oq-3)).

### FR-008

A held position that needs a rate for any of its open trades' dates and has none
([FR-005](#fr-005)) SHALL be left out of values in the base currency and named in the existing
left-out note, as a USD holding without a rate is today. A held position whose amounts are
unknown stays left out as today.

### FR-009

Every value at cost the app shows today with the saved USD to THB rate (the Value measure of
`/concentration`, the chain and lane values on `/chains`, the portfolio cards on `/portfolios`)
SHALL use the base-currency cost of [FR-007](#fr-007) and name the base currency on screen.
Figures shown in a stock's or a portfolio's own currency (a stock's Position card, a portfolio's
holdings table and Weights ring) are unchanged.

### FR-010

The system SHALL show a **Currency** page at Settings › Currency (`/settings/currency`), next to
Settings › AI, with: the base currency choice; the latest rate, its date and its source; the
Fetch rates action and its result; Add manual rate; and the rate history as a data table (date,
rate, source; newest first; paged like the app's other tables), where manual rows can be edited
or deleted.

### FR-011

The rate field of the concentration Settings dialog SHALL be removed; the dialog keeps the
threshold and points to Settings › Currency for rates. The investor's saved rate, if any, SHALL
become a manual rate dated the day it was last saved. Until the investor fetches rates, trades
dated before that day have no rate and are left out ([FR-008](#fr-008)); the pages that convert
values SHALL then point to Settings › Currency with a Fetch rates hint ([OQ-4](#oq-4)).

### FR-012

The JSON backup SHALL carry the base currency and the investor's manual rates (a new backup
format version). Fetched rates are public and are not in the backup. The CSV export is unchanged.

### FR-013

Every new text SHALL be in the English and Thai catalogues; dates use the app's date format and
rates show all their decimals, in both languages.

## Non-Functional Requirements

### NFR-001

**Performance** — A fetch that adds up to one year of dates answers within 3 s p95 (local
Supabase, provider answering normally); the first full fetch within 10 s. Reading the Currency
page answers within 500 ms p95 with 10,000 stored dates. Switching the base currency re-shows
`/concentration` within the existing 200 ms regroup budget once its data is loaded.

### NFR-002

**Reliability** — A call to the FX provider times out after 10 s. Rates a fetch adds are written
in one transaction: a fetch never leaves a partial set. Two fetches at the same time (two tabs,
two investors) never store a date twice or fail on each other.

### NFR-003

**Security** — Every rate and settings call needs a signed-in user. Each investor reads and
writes only their own manual rates and base currency; another investor's manual rate id answers
404. Fetched rates are readable by every signed-in investor and writable only by the fetch.

### NFR-004

**Privacy** — The request to the FX provider SHALL carry only the currency pair and a date range
that does not depend on the investor's data (never their trade dates, holdings, amounts, manual
rates or identity), and SHALL go out from the API, never from the browser. Shares, costs, values
and manual rates SHALL NOT be written to logs (the existing redaction rules extend to the new
fields).

### NFR-005

**Accuracy** — Conversion is exact decimal arithmetic (no floats), rounded half up only at the
end to the existing value scale; THB to USD divides by the rate. Shares of the total keep the
one-decimal rule of Holdings and Concentration
[NFR-005](../../holdings-concentration/v1.0/requirements.md#nfr-005).

### NFR-006

**Accessibility** — The Currency page meets WCAG 2.1 AA in light and dark themes and in Thai and
English, is fully operable by keyboard, and announces a fetch's result and errors through a live
region.

### NFR-007

**Usability** — The Currency page works on a 360 px wide phone without the page scrolling
sideways (the rates table scrolls in its own box, as other data tables do).

## Constraints

- Only USD and THB exist in the app (two markets); this slice adds no other currency.
- Reached only through the API; the database is Supabase Postgres via Drizzle with a migration
  under `supabase/migrations/`; investor rows carry `user_id`, RLS on and no policy.
- Outside services go through a port with one adapter and a fake, so tests never call the real
  provider.
- The trade log, average-cost rule and portfolio currencies of Stock Shares v1.0 and Portfolios
  v1.1 stay as they are; this slice only reads them.

## Out of Scope

- FX gain or loss, and any value at today's rate next to the trade-date value.
- Scheduled or background fetching.
- Currencies other than USD and THB; more than one provider; choosing the provider in the UI.
- Live stock prices and market value.
- Converting financial statements (financials keep their reporting currency per period).
- Intraday or time-of-day rates (a trade's time is ignored for the rate).

## Open Questions

### OQ-1

Resolved (owner, 2026-12-13): Frankfurter. The design still verifies THB and the date range, and
names a fallback if THB is missing.

### OQ-2

Resolved (owner, 2026-12-13): the first fetch stores the provider's default answer; there is no
backfill from a fixed start date. Dates before it have a rate only from a manual rate or from a
portfolio conversion.

### OQ-3

Replaced (owner, 2026-12-13): instead of converting trades at a provider rate, a portfolio keeps
THB and USD cash with the investor's own conversion rates (Portfolio Cash v1.0, built first). Open:
confirm the averaging rule of [FR-007](#fr-007) when that slice's design is done.

### OQ-4

Resolved (owner, 2026-12-13): on demand only. No automatic fetch on any page; the hint of
[FR-011](#fr-011) stays.
