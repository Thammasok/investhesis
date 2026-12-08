---
version: 1.1
status: active
date: 2026-12-08
requires: requirements.md, design.md, ux-design.md
---

# Test Cases: Portfolio Currency

Designed for T-007 and automated in T-008. The `TC-U-2000..2058` cases are the TDD contracts inside
[dev-plan.md](dev-plan.md) (T-001..T-006); they are not repeated here. This file adds the `TC-A-`
(API, database, scripts), `TC-C-` (web component) and `TC-E-` (end-to-end) cases of the 2000
range, the state transition of a portfolio's currency, the decision table of a trade's currency,
the field specification, the test data, and a traceability table for every FR and NFR. Every test
title starts with its id. Ids with the same number but a different letter are different cases.
Series used here: `TC-A-2000..2029`, `TC-C-2000..2031`, `TC-E-2000..2026`.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Domain | `PortfolioInput/Patch/Restore` with `currency`, `transactionInput/Patch` without it, `BackupV8` | pure functions (cases `TC-U-2000..2005`) |
| Database | `app.portfolios.currency` (nullable, CHECK `USD`/`THB`), migration `20261210000000_portfolio_currency.sql`, `share_transactions.currency` (kept), both holdings caches | RLS on, no policy; Data API refuses; the migration rewrites no row |
| API | `POST/GET /portfolios`, `PATCH/DELETE /portfolios/{id}`, `POST /portfolios/restore`, `POST /portfolios/{id}/move`; `POST/PATCH /stocks/{id}/transactions`, `POST .../transactions/restore`; `POST /stocks` `firstBuy`; `GET /exports/backup.json` (v8) | Fastify `app.inject` on the real local database; supabase-mode token checks; `/openapi.json` |
| Web | `PortfolioDialog` (New, Edit, Set currency), `PortfolioCard`, detail header, `TransactionDialog` (Add, Edit), Add stock first-buy card, nested Set currency, Thai catalogues | Vitest + Testing Library with `StubApi`; no network |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` and SQL to seed and read back |

Out of the SUT: Supabase Auth itself, Radix and sonner internals, the position arithmetic per
portfolio and the negative rule (Portfolios v1.0, `TC-A-1902..1908`, kept green), concentration and
chains arithmetic (their slices), exchange rates, and everything under Out of Scope in
`requirements.md` (mixed currencies in one stock, rewriting old trades, a base currency).

## Step 1: Business flow

1. Investor creates "Dime USD" and "Dime THB", each with a currency chosen in the New portfolio
   dialog; saving without one is refused in the browser.
2. Investor adds a trade: the dialog has no Currency; picking a portfolio sets symbol and preview;
   the trade is stored in the portfolio's currency (a US stock in a THB portfolio is allowed while
   the stock has no trades in another currency).
3. Investor picks a portfolio whose currency differs from the stock's trades: the problem shows at
   once, nothing is sent. Server refusal (`currency_mismatch`) shows on the same field.
4. After the upgrade every portfolio has no currency. Reading is unchanged; adding a trade to a
   migrated portfolio is refused until the investor sets its currency, from the card, the detail
   header or from inside the trade dialog (nested dialog keeps the typed trade).
5. A portfolio with trades and a currency is locked; the owner can still empty it with Move all
   (no currency check, each trade keeps its own currency) and delete it, with Undo restoring the
   currency.
6. With no portfolios, the first trade creates "Main" in the stock's trading currency.
7. Investor exports the JSON backup (version 8).

### State transition of a portfolio's currency

| From | Event | To | Effect |
|---|---|---|---|
| none (no row) | `POST /portfolios` with `currency` | set, 0 trades | 201 with the currency |
| none | `POST /portfolios` without or with a bad `currency` | none | 400 on path `currency`, no row |
| none | first trade with no portfolios | Main, set (stock currency) | created in the trade's transaction |
| NULL (migrated), any trades | `PATCH { currency }` | set | 200; always allowed, even with trades |
| NULL | trade add | NULL | 409 `portfolio_currency_unset` |
| set, 0 trades | `PATCH` another currency | set (new) | 200, `updated_at` moves |
| set, 0 trades | first trade saved | set, used | trade takes the currency |
| set, used | `PATCH` another currency | set, used | 409 `portfolio_currency_locked` with `{ currency, transactions }` |
| set, used | `PATCH` the same currency | set, used | 200, no change to currency, other fields saved |
| set, used | `PATCH { currency: null }` | set, used | 400 on path `currency` |
| set, used | trades deleted or moved out (0 trades) | set, 0 trades | currency can change again |
| set or NULL, empty | `DELETE` | deleted | snapshot carries the currency (or null) |
| deleted | `POST /portfolios/restore` | back | same currency as the snapshot, `null` kept |
| deleted | restore with the `currency` key missing | deleted | 400 on `entry.currency` |

### Decision table: the currency of a new trade (the oracle for `TC-A-2008`, `TC-C-2019`, `TC-E-2007`)

The stock's log currency is the currency of its other trades (empty = no trades). The unset check
runs before the mismatch check (design.md §Add trade, steps 2 and 3).

| # | Portfolio currency | Stock log | Operation | Outcome | Trade currency |
|---|---|---|---|---|---|
| D1 | USD | empty | add | 201 | USD |
| D2 | THB | empty | add (US stock) | 201 | THB |
| D3 | NULL | empty | add | 409 `portfolio_currency_unset` | none |
| D4 | USD | USD | add | 201 | USD |
| D5 | USD | THB | add | 409 `currency_mismatch`, `extensions.currency` THB | none |
| D6 | THB | USD | add | 409 `currency_mismatch`, `extensions.currency` USD | none |
| D7 | THB | THB | add | 201 | THB |
| D8 | NULL | USD | add | 409 `portfolio_currency_unset` (unset wins) | none |
| D9 | NULL | THB | add | 409 `portfolio_currency_unset` | none |
| D10 | any (no portfolios yet) | empty | add, no `portfolioId` | 201, Main created | the stock's currency |
| D11 | USD | empty | `firstBuy` on `POST /stocks` (THB stock) | 201 | USD |
| D12 | NULL | empty | `firstBuy` | 409 `portfolio_currency_unset`, no stock created | none |
| D13 | THB | USD | edit trade (keep portfolio) | 200 | stays as stored |
| D14 | NULL, THB or USD | any | edit trade, `portfolioId` moves it there | 200, no check | stays as stored |
| D15 | any | any | move all into it | 200, no check | each trade keeps its own |
| D16 | any | other than entry | restore trade | 409 `currency_mismatch` (entry vs log); never against the portfolio | entry's own |
| D17 | any | any | add or edit with `currency` in the body | 400 on path `currency`, `is not allowed` | none |

## Step 2: Field specification

| Field | Type | Rule | Valid | Invalid |
|---|---|---|---|---|
| portfolio `currency` on POST | enum | required, `USD` or `THB`, exact case | `USD`, `THB` | missing, `null`, `""`, `EUR`, `usd`, `Thb`, `1`, `["USD"]`, ` USD` |
| portfolio `currency` on PATCH | enum | optional, same values, `null` refused | `USD`, `THB`, absent | `null`, `""`, `EUR`, `usd`, `0` |
| restore `entry.currency` | enum or null | key required | `USD`, `THB`, `null` | key absent, `EUR`, `""`, `usd` |
| trade body `currency` | any | not a known key | absent | any value, including the portfolio's own, `null` |
| trade body `portfolioId` | uuid | as v1.0 | own id; omitted with no portfolios | omitted with portfolios (400), foreign id (404), `abc` (400) |
| backup portfolio `currency` | enum or null | key required in v8 | `USD`, `THB`, `null` | key absent, `EUR` |
| Currency combobox (web) | combobox | nothing preselected on create; preselects the stored value on edit | one of two | none on create (error `Choose a currency.`) |

Boundaries worth their own case: 0, 1 and 2 trades in a portfolio (the lock is `transactions > 0`);
a portfolio emptied by Move all (unlocks); a portfolio whose only stock is sold out (trades exist,
so still locked); the 50th portfolio created with a currency; a stock whose log has one sold-out
trade (log not empty, still fixes the stock's currency); a name at 60 code points with a currency.

## Step 3: Scenarios and test cases

Legend: **Level** is `A` API, database or script, `C` component, `E` end to end. **Mock** says what
is faked; `real` means the real local Supabase stack. **Covers** lists requirement ids.

### API and database (`TC-A-20xx`)

| ID | Scenario | Preconditions and input | Expected output | Mock | Covers |
|---|---|---|---|---|---|
| TC-A-2000 | create with each currency, read it back | user U with none; `POST /portfolios` `{ name: "Dime USD", currency: "USD" }` then `{ name: "Dime THB", description: "Thai account", currency: "THB" }`; `GET /portfolios` | both 201 with `currency` in the body and in the list (name order); `heldStocks 0`, `transactions 0`, `costBasis` both null | real | FR-001 |
| TC-A-2001 | currency validation on create and patch | POST bodies: missing, `null`, `""`, `EUR`, `usd`, `Thb`, number, array; PATCH `{ currency }` with `null`, `""`, `EUR`, `usd` | 400 `validation_failed`, one issue on path `currency` (`required` or `must be one of: USD, THB`); no row written or changed; extra unknown keys still 400 on their own path | real | FR-001, FR-002 |
| TC-A-2002 | the lock rule over the state table | portfolios: E (USD, 0 trades), U1 (USD, 1 trade), U2 (THB, 2 trades), M (NULL, 3 trades), M0 (NULL, 0 trades); PATCH each with the same and the other currency (boundary 0, 1, 2 trades) | E: both 200, `updatedAt` moves on a real change; U1 and U2 other currency: 409 `portfolio_currency_locked` with `extensions { currency, transactions }`; same currency 200 and no `updatedAt` move for the currency alone; M and M0: 200 (first set), then M locked as U | real | FR-003, FR-004 |
| TC-A-2003 | a refused patch is all or nothing | U1 (USD, trades); PATCH `{ name: "Renamed", description: "x", currency: "THB" }` | 409; name, description, currency and `updatedAt` unchanged; the response `requestId` present | real | FR-004, NFR-002 |
| TC-A-2004 | two-user isolation | users A and B; B's portfolio id used by A on PATCH (with currency), on `POST .../transactions` as `portfolioId`, on restore with B's snapshot id; A's list and backup | PATCH 404 `not_found`; trade 404 with `extensions.field` `portfolioId`; B's currency unchanged; A's list and backup never show B's portfolios or currencies | real | FR-004, FR-006 |
| TC-A-2005 | race: currency change against trade add (empty portfolio) | portfolio P (USD, 0 trades); stock S (US) with no trades; run 50 rounds of `PATCH P { currency: "THB" }` and `POST S/transactions { portfolioId: P }` started together (fresh P and S per round) | in every round exactly one consistent outcome: (PATCH 200, trade 201 in THB) or (trade 201 in USD, PATCH 409 `portfolio_currency_locked`); never a trade whose currency differs from P's final currency; never two writes interleaved | real | FR-004, NFR-002 |
| TC-A-2006 | race: set currency on a migrated portfolio against trade add | M (NULL, 0 trades); `PATCH M { currency: "USD" }` and `POST` a trade into M together, 50 rounds | the trade is either 409 `portfolio_currency_unset` or 201 in USD; M ends USD; never a trade with a currency M does not have | real | FR-008, NFR-002 |
| TC-A-2007 | atomicity under faults | fault injected (a) after the currency check and before the trade insert, (b) after the portfolio read in PATCH, (c) after the auto-created Main insert, (d) after the stock insert of `firstBuy` | each answers 5xx; no trade, no stock, no Main, no cache row, no currency change stored; `GET /portfolios` and positions equal to before | real (fault seams) | NFR-002, FR-010 |
| TC-A-2008 | decision table D1..D12 through the API | one fresh user per row; portfolios and logs as the table | status, code, `extensions` and stored trade currency exactly as the table; a refused row writes nothing and leaves both caches unchanged | real | FR-006, FR-007, FR-008, FR-010 |
| TC-A-2009 | `currency` in a trade body is refused everywhere | `POST` and `PATCH .../transactions`, `POST /stocks` `firstBuy`, and `POST .../transactions/restore` entry stays valid; value `USD` equal to the portfolio's, `THB`, `null`, `""` | 400 `validation_failed` on path `currency` with `is not allowed` (firstBuy path `firstBuy.currency`); nothing written; the restore entry (which has its own currency) still parses | real | FR-006 |
| TC-A-2010 | mismatch carries the log currency and writes nothing | stock S with a USD buy in Dime USD; add into Dime THB (D6) and the reverse for a THB log (D5) | 409 `currency_mismatch` with `extensions.currency` equal to the log's; log, positions and caches identical to before | real | FR-007 |
| TC-A-2011 | unset portfolio is refused and then fixed | M (NULL); `POST` trade into M; `PATCH M { currency: "THB" }`; repeat the same trade | first 409 `portfolio_currency_unset` with `extensions.portfolioId` M, nothing written; second 201 with trade currency THB | real | FR-008 |
| TC-A-2012 | editing keeps the stored currency | USD trade X in Dime USD; Dime THB and migrated M exist; `PATCH X { price }`, `{ portfolioId: THB one }`, `{ portfolioId: M, price }`; and a trade stored in M before it got a currency | all 200 (D13, D14); X.currency stays USD in every answer and in `GET`; both holdings caches follow the portfolio change; a trade in M stays editable | real | FR-009 |
| TC-A-2013 | Move all keeps each trade's currency and is never refused | migrated M with a USD stock and a THB stock; target T (THB), target N (NULL); `POST /portfolios/M/move { to: T }`, later `{ to: N }`; then delete M | 200 each time with `{ moved, stocks }`; every trade keeps its currency; position figures and total unchanged; M (0 trades) can be deleted; the target's currency is unchanged | real | FR-009 |
| TC-A-2014 | restore trade is checked against the log only | deleted USD trade; log now THB; second case: log empty and the trade's portfolio is THB or NULL | first 409 `currency_mismatch`; second 201, entry keeps its USD, no `portfolio_currency_unset` or portfolio check | real | FR-009 |
| TC-A-2015 | auto-created Main takes the stock's currency | user with no portfolios; `POST` trade without `portfolioId` for a US stock, and for a Thai stock (separate users); then the same user adds a second stock without `portfolioId` | Main created with USD, with THB; trade currency equals it; the second request with portfolios present is 400 on `portfolioId`; Main and trade appear or not together | real | FR-010 |
| TC-A-2016 | `firstBuy` follows the portfolio | Thai stock; portfolios P (USD), M (NULL), none; `POST /stocks` with `firstBuy` in P, in M, with no portfolios | P: 201, trade USD (D11); M: 409 `portfolio_currency_unset` and no stock row (D12); none: 201, Main in THB | real | FR-006, FR-008, FR-010 |
| TC-A-2017 | delete and restore carry the currency | empty portfolios: A (USD), B (THB), Q (NULL); DELETE each; restore each snapshot; restore with `currency` removed, with `EUR`, with `usd` | snapshots have `USD`, `THB`, `null`; restored rows equal them (same id, name, description, times); the three bad entries are 400 on `entry.currency`; a taken name is still 409 `portfolio_exists` | real | FR-012 |
| TC-A-2018 | stock's currency follows its log, not its position | stock S: USD buy then full sell (log not empty); add into THB portfolio; then delete both trades; add into THB portfolio | first add 409 `currency_mismatch` (a sold-out log still counts); after deleting every trade the add is 201 in THB. The oracle is the v1.0 rule "the log's other trades" | real | FR-007 |
| TC-A-2019 | two writes racing across currencies on one stock | stock S with no trades; portfolios A (USD), B (THB); `POST` into A and into B together, 30 rounds | exactly one 201; the other 409 `currency_mismatch`; the log never holds two currencies | real | FR-007, NFR-002 |
| TC-A-2020 | backup v8 | portfolios P (USD), R (THB), M (NULL) with trades; `GET /exports/backup.json`; `GET /exports/backup.csv` | `formatVersion 8`; each portfolio has `currency` `USD`, `THB`, `null`; the body parses with `BackupV8`, not `BackupV7`; a read-only snapshot (a currency set mid-export does not appear half); the CSV has the same 26 columns and no currency column | real | FR-013 |
| TC-A-2021 | migration on populated data | database at the previous migration: 2 users, 3 portfolios, 12 trades (USD and THB), holdings and `portfolio_holdings`, theses, chains; apply the file; apply it again | row hashes of `share_transactions`, `holdings`, `portfolio_holdings` equal the snapshot; all portfolios `currency IS NULL`; second run changes nothing; `positions`, `GET /stocks` `holding` and the backup (with `currency: null`) equal the pre-migration figures | real (`scripts/portfolios-integration.test.ts`) | NFR-001, FR-001 |
| TC-A-2022 | the migration's column shape | `information_schema` and `pg_constraint` after `db:reset` | `app.portfolios.currency` is `text`, nullable, no default; CHECK allows `USD`, `THB`, NULL; RLS on, no policy; the drift test lists it | real | NFR-001, FR-001 |
| TC-A-2023 | Data API refusal still holds | anon and authenticated roles through the Supabase REST endpoint read and write `app.portfolios` | refused (no privilege); the API's role still reads `currency` | real (`scripts/`) | NFR-001 |
| TC-A-2024 | log privacy | sentinel names, descriptions, prices, fees and shares; run create, patch (200 and 409), trade add (201, 409 unset, 409 mismatch), firstBuy, backup, with the log stream captured | no sentinel in any log line, including the 409 branches; `currency` values (`USD`, `THB`) may appear; the request id is in every problem body | real | NFR-004 |
| TC-A-2025 | auth on the changed routes | supabase mode: `POST /portfolios`, `PATCH`, restore, trade add and `firstBuy` with no token, a bad token, an anonymous-role token | 401 `unauthenticated` with `WWW-Authenticate: Bearer`; nothing written | real | FR-004, FR-006 (carries v1.0 NFR-003) |
| TC-A-2026 | OpenAPI contract | `GET /openapi.json` | portfolio response schemas have `currency` (`USD`, `THB`, `null`); `POST /portfolios` body requires it; trade bodies list no `currency`; the 409 responses of PATCH and trade add are documented; `bearerAuth` kept | real | FR-001, FR-006 |
| TC-A-2027 | a stale client | a v1.0 client body (`POST /portfolios` without `currency`; trade add with `currency`) | each is 400 on path `currency` with the problem format; no partial write | real | FR-002, FR-006 |
| TC-A-2028 | timing | quiet pass (`*.timing.test.ts`): trade add and portfolio patch p95 with 100 portfolios and the extra portfolio read | within the v1.0 budget (logged, no regression above 10 %) | real, quiet machine | NFR-002 |
| TC-A-2029 | limits and uniqueness with currency | 50 portfolios with currencies, the 51st; a name taken with another currency | 409 `portfolio_limit` and 409 `portfolio_exists` as in v1.0; the currency does not make a name unique | real | FR-001 |

### Web component (`TC-C-20xx`)

`StubApi` scripts the answers; `renderApp` and `makeStock` as in the earlier slices.

| ID | Scenario | Preconditions and input | Expected output | Covers |
|---|---|---|---|---|
| TC-C-2000 | New portfolio dialog shows the combobox | open New portfolio | a labelled combobox "Currency" (label `for` its id; its list is a listbox named Currency) with options USD and THB, none chosen (the trigger reads "Select a Currency"), the hint "Trades in this portfolio use this currency."; no request on open | FR-002, NFR-003 |
| TC-C-2001 | create without a currency | name "Dime", press Create | field error "Choose a currency." on the field (`data-invalid`, `aria-invalid`, `aria-describedby` hint and error id, no `role="alert"`); focus on the combobox; no request | FR-002, NFR-003 |
| TC-C-2002 | picking clears the error and sends the body | after 2001, pick THB with the arrow keys and Space, press Create | the error text leaves; one POST `{ name, currency: "THB" }` with no `description` key when empty; focus returns to the menu or the new card as in v1.0 | FR-002 |
| TC-C-2003 | name error and currency error together | empty name, no currency, press Create | both errors shown; focus goes to Name (first invalid field in order); no request | FR-002 |
| TC-C-2004 | Edit states | Edit for portfolios: (NULL, 0), (NULL, 5), (USD, 0), (USD, 3) | combobox: nothing chosen and enabled with the not-set hint; nothing chosen and enabled; USD chosen and enabled; USD chosen and disabled with "Locked because this portfolio has trades." linked by `aria-describedby`; the locked combobox is disabled and out of the tab order, the hint is still read | FR-003, NFR-003 |
| TC-C-2005 | Edit sends only what changed | (USD, 0): change only the currency; change only the name; change both; change nothing | `{ currency }`; `{ name }` (no `currency`); both keys; "No changes to save" and no request | FR-003 |
| TC-C-2006 | the lock race on the field | (USD, 0) answers 409 `portfolio_currency_locked` | the field error "This portfolio now has trades, so its currency can't change." shows; the combobox becomes disabled with the locked hint; the dialog stays open with the typed name kept; focus on the field's error text | FR-004 |
| TC-C-2007 | other failures on a currency save | 400, 404, 500 and a network failure | generic problem text through `problemText`, never the API `detail`; the dialog stays; values kept; Create or Save is usable again | FR-004, FR-014 |
| TC-C-2008 | Set currency opens Edit on the currency | card or detail button "Set currency" on a (NULL, 5) portfolio | the Edit dialog opens with focus on the Currency combobox (not Name); Cancel returns focus to the Set currency button; after Save the card shows the badge and focus is on the card's menu button or the badge | FR-011 |
| TC-C-2009 | dialogs mount clean | open, type, close, reopen New portfolio | name and currency start empty; no request on any open | FR-002 |
| TC-C-2010 | card states | `/portfolios` with Dime (USD), Dime THB (THB), Main (NULL) | outline badge `USD` and `THB` with `data-portfolio-currency=<id>`; Main shows italic "Currency not set" and a ghost Set currency button `aria-describedby` that text; the cost lines stay per currency | FR-011 |
| TC-C-2011 | detail header states | `/portfolios/:id` for Dime and for Main | badge after the name; or "Currency not set" with Set currency; the button opens Edit and the page re-reads after Save | FR-011 |
| TC-C-2012 | undo after delete restores the currency | delete an empty (THB) and a (NULL) portfolio, press Undo within 5 s | the restore request carries `entry.currency` `THB` and `null`; the cards come back with their badge or not-set text | FR-012 |
| TC-C-2013 | Portfolio options show the currency | Add trade with Dime (USD), Dime THB (THB), Main (NULL) | options read `Dime · USD`, `Dime THB · THB`, `Main · Currency not set` (italic); the trigger shows the picked one | FR-005 |
| TC-C-2014 | no Currency field, no currency in any body | Add trade, Edit trade, Add stock with first buy; submit each | no control named Currency or Cost currency in any; the spied request bodies (trade POST, PATCH, `POST /stocks`) have no `currency` and no `costCurrency` key | FR-005, FR-006 |
| TC-C-2015 | symbol and preview follow the pick | Add trade, shares 5, price 4100; pick THB then USD portfolio, back and forth | addon `฿` then `$` on Price and Fee; the preview "After this buy in <name>: 5 shares · avg …" uses the same symbol and 4 decimals; no request | FR-005 |
| TC-C-2016 | unset problem on pick | pick Main (NULL) with valid values | at once, with no submit: "Set a currency for Main first." on the Portfolio field (`aria-invalid`, `aria-describedby` `tx-portfolio-error`) with a link-variant Set currency button after the text; no addon, no preview; pressing Add trade sends nothing and focuses the Portfolio select | FR-008 |
| TC-C-2017 | mismatch problem on pick | stock whose trades are USD; pick Dime THB | at once: "This stock's trades are in USD; Dime THB uses THB. Pick a USD portfolio."; Add trade sends nothing, focus on the select; picking a USD portfolio clears it | FR-007 |
| TC-C-2018 | the dialog side of the decision table | rows D1..D9 as stubbed props (Add) | problem or none, addon and preview as the table (D1, D2, D4, D7 clean; D3, D8, D9 unset; D5, D6 mismatch; unset wins over mismatch) | FR-007, FR-008 |
| TC-C-2019 | nested Set currency keeps the typed trade | Add trade with Main picked, shares 5, price 4100, note typed; Set currency, pick THB, Save; the re-read brings Main as THB | the nested dialog closes; its request goes to the `/portfolios` action, not the stock route; the problem is gone; shares, price and note keep their values; addon `฿`; focus on the Portfolio select; the trade dialog never closed | FR-008 |
| TC-C-2020 | nested dialog focus and keys | open the nested dialog from the trade dialog | focus moves into it and is trapped; Escape closes only the nested one and returns focus to the Portfolio select (or to Set currency while the problem stays); Tab order inside: Name, Currency, Description, Cancel, Save | FR-008, NFR-003 |
| TC-C-2021 | server refusals map to the field | Add trade answers 409 `currency_mismatch` (extension currency), then 409 `portfolio_currency_unset`, then 409 `portfolio_currency_locked` is not possible here | the same texts as the pick-time problems on the Portfolio field; the dialog stays; typed values kept; focus on the select | FR-007, FR-008 |
| TC-C-2022 | edit trade keeps its own currency | Edit a USD trade; portfolios Dime (USD), Dime THB (THB), Main (NULL); pick each | addon stays `$` and the preview uses it; no currency problem for any pick (D13, D14); Save sends `{ portfolioId }` only | FR-009 |
| TC-C-2023 | Main (new) hint | no portfolios; stock US, stock THB | option "Main (new)" and the hint "…in USD (this stock's currency)" or "…in THB…"; addon follows; after portfolios exist the hint is gone | FR-010 |
| TC-C-2024 | first-buy card follows the portfolio | Add stock, tick "I bought this stock"; pick Dime THB, then Main (NULL) with a US market | no Cost currency group; addon `฿` for Dime THB; for Main the not-set problem with Set currency and Save stock sends nothing and focuses the Portfolio select; body of a good save has `firstBuy` without a currency | FR-005, FR-008 |
| TC-C-2025 | first-buy symbol rules | no portfolios, market empty / US / TH; then a portfolio picked and the market changed | no portfolios: USD before a market, then the market's currency; with a portfolio picked the symbol follows the portfolio and ignores the market change | FR-005, FR-010 |
| TC-C-2026 | the portfolio list changes under an open dialog | the picked portfolio's currency changes in a re-read (set elsewhere) | the problem, addon and preview recompute with no remount; typed values kept | FR-008 |
| TC-C-2027 | Thai text | `renderInThai` on the dialog states of TC-C-2000, 2004, 2006, 2010, 2016, 2017, 2023 | every new text is Thai (`สกุลเงิน`, `ตั้งสกุลเงิน`, `ยังไม่ได้ตั้งสกุลเงิน`, `ล็อกไว้เพราะพอร์ตนี้มีรายการซื้อขายแล้ว`); `englishLeaks` finds nothing but `USD` and `THB` | FR-014 |
| TC-C-2028 | language switch with errors shown | currency error and a mismatch problem on screen; switch en to th and back | the texts re-word in place (errors held as keys); values, focus and the open dialog stay; no request | FR-014 |
| TC-C-2029 | catalogue parity and removed keys | read the en and th `portfolios`, `transactions`, `stocks` catalogues and scan the sources | every new key exists in both with the same interpolation names; `dialog.currency`, `dialog.currencyHint` and `form.costCurrency` are gone and unreferenced; the literal scan and bundle-key tests pass with the allowlist unchanged | FR-014, FR-005 |
| TC-C-2030 | accessibility structure | each dialog state | the combobox, its listbox and its popover have accessible names; hint and error ids exist and are referenced; the locked combobox stays described; the Set currency button sits after the error text in tab order; error text has no `role="alert"` | NFR-003 |
| TC-C-2031 | nothing sensitive in the address | open dialogs, set a currency, pick portfolios | the address and history never gain a name, price or currency; no `localStorage` write of trade values | NFR-004 |

### End to end (`TC-E-20xx`)

All run in the supabase-mode pair with a fresh user per test (`seedPcA`: Dime USD, Dime THB, a
migrated Main with `currency` NULL set through SQL, stocks with USD and THB logs). Mock-mode tests
carry `@serial`.

| ID | Scenario | Steps | Expected | Covers |
|---|---|---|---|---|
| TC-E-2000 | create with a currency | New portfolio "Dime THB", pick THB, Create; read it back with `apiAs` | card with badge `THB`; API returns THB; toast; focus as in v1.0 | FR-001, FR-002 |
| TC-E-2001 | create without a currency | New portfolio with a name only, Create (network watch) | field error, focus on the combobox, zero requests; picking a currency then Create works | FR-002 |
| TC-E-2002 | locked once used | open Edit on Dime USD with trades; then call `PATCH` with another currency through `apiAs` | combobox showing USD and disabled, the locked hint; the API answers 409 `portfolio_currency_locked` with the counts | FR-003, FR-004 |
| TC-E-2003 | empty portfolio changes then locks | Edit an empty portfolio USD to THB; add one trade in it; reopen Edit | change saved and the badge follows; after the trade the group is locked | FR-003 |
| TC-E-2004 | migrated portfolio end to end | open `/portfolios` with Main (NULL) and trades; Set currency on the card, pick THB, Save; reopen Edit | not-set text and button before; badge THB after; the existing trades keep their stored currency (checked through `apiAs`); Edit now shows locked | FR-001, FR-003, FR-011 |
| TC-E-2005 | trade dialog without Currency | open Add trade on a stock with no trades | no Currency group; options show each currency; pick Dime THB then Dime USD: symbols follow; save in THB; `apiAs.transactions` shows the trade in THB, the position in THB | FR-005, FR-006 |
| TC-E-2006 | US stock in a THB portfolio | Add trade for a US stock into Dime THB; open the stock, concentration and `/portfolios` | Position card in `฿` with exact figures; the Held column, concentration at cost and the card's THB cost line use it; nothing converted | FR-005, FR-006 |
| TC-E-2007 | mismatch before any request | a stock with a USD log; open Add trade; pick Dime THB (network watch); pick Dime USD | problem names USD and THB on pick, Add trade sends nothing, focus on the select; after Dime USD it saves. The decision table rows D4, D5, D6, D7 are driven from a table in the spec | FR-007 |
| TC-E-2008 | unset portfolio and nested Set currency | Add trade, pick Main (NULL), type shares, price, note; Set currency, pick USD, Save | problem clears; typed values kept; focus on the Portfolio select; the trade saves in USD; the card then shows the badge | FR-008 |
| TC-E-2009 | Add stock first buy | Add stock with a first buy into Dime THB; again into Main (NULL); again with no portfolios (fresh user) | no Cost currency row; THB trade; the not-set problem blocks Save stock (nothing created, checked through `apiAs`); Main (new) created with the stock's currency and the hint said so | FR-005, FR-008, FR-010 |
| TC-E-2010 | edit and move keep the currency | Edit a USD trade, move it to Dime THB and to Main (NULL), change price | no currency problem; `apiAs` shows the trade still USD; both caches follow the portfolio; Held and totals unchanged | FR-009 |
| TC-E-2011 | Move all, delete, Undo | move every trade of migrated Main (USD and THB stocks) into Dime THB, delete Main, press Undo | no refusal; each trade keeps its currency; Dime THB's card shows both cost lines; Undo brings Main back with "Currency not set" | FR-009, FR-012 |
| TC-E-2012 | Undo restores the currency | delete an empty Dime USD, Undo | the card returns with `USD` | FR-012 |
| TC-E-2013 | the lock race in the browser | tab A opens Edit on an empty USD portfolio; tab B adds a trade in it; tab A picks THB and Saves | field error "This portfolio now has trades…", combobox locked, dialog open; the portfolio stays USD (API) | FR-004, NFR-002 |
| TC-E-2014 | backup v8 | download the JSON backup of `seedPcA`; also the CSV | `formatVersion 8`; portfolio currencies `USD`, `THB`, `null`; the CSV has 26 columns, unchanged | FR-013 |
| TC-E-2015 | migration through the UI | database migrated in two steps with a pre-slice user (script seeds old rows), then open pages | Held, stock page and concentration figures equal their pre-slice values; every portfolio "Currency not set"; adding a trade to one is blocked until set, then works | NFR-001, FR-008 |
| TC-E-2016 | isolation | user B's portfolio id in A's address and A's calls to PATCH and trades | 404 pages and calls; A's and B's currencies unchanged | FR-004 (carries v1.0 NFR-003) |
| TC-E-2017 | privacy | sentinel names; run create, patch, 409s, trades; scan the dev-server (without `[vite]` lines) and API logs | no sentinel name, price, fee or share count in any log | NFR-004 |
| TC-E-2018 | axe | `PC_STATES` x light, dark, Thai light, Thai dark | no serious or critical violation (colour contrast excluded as in the other walkers). States: Portfolios page with a not-set card; detail header not set; New portfolio empty; New portfolio with the currency error; Edit locked; Edit not set; Edit empty (editable); trade dialog default; trade dialog not-set problem; trade dialog mismatch problem; nested Edit over the trade dialog; first-buy card with the not-set problem; Main (new) hint; trade dialog with a THB symbol. Modal states disable axe's `aria-hidden-focus` as other walkers do; states that write are `fresh: true` | NFR-003 |
| TC-E-2019 | contrast points | measured contrast of the italic "Currency not set", the locked hint, the problem text and the Set currency link button in both themes | at least 4.5:1 (skips like the other measured blocks until the palette is retuned) | NFR-003 |
| TC-E-2020 | 360 px | each state of TC-E-2018 at width 360 | no horizontal page scroll; the combobox fills the dialog width; the card title row wraps and the badge stays by the menu; Set currency may wrap; dialogs fit | NFR-003 |
| TC-E-2021 | keyboard only | create with a currency, fix a missing one, edit a locked portfolio, set currency from the card, trade with pick, mismatch, nested Set currency and back, Escape closing only the nested dialog | every step works with keys; focus lands where `TC-C-2001`, `2008`, `2019`, `2020` say; Currency is one tab stop and skipped when locked; no trap | NFR-003 |
| TC-E-2022 | Thai paths | the flows of TC-E-2000, 2004, 2007, 2008 in Thai | no English text outside names, `USD`, `THB`; layouts do not overlap | FR-014 |
| TC-E-2023 | language switch on the open page | switch with the New portfolio error, the mismatch problem and the nested dialog open | text re-words in place; values, focus and dialogs stay | FR-014 |
| TC-E-2024 | opening sends nothing | open every dialog and pick portfolios in the trade dialog (network watch) | zero requests until a Save | FR-002, FR-007, FR-008 |
| TC-E-2025 | existing specs stay green | `ss-*`, `pf-*`, `hc-*`, `sfe-*`, `tl-*` run with the updated helpers (`portfolioFor`, `addPortfolio` with a currency) | all pass with their ids unchanged and no assertion loosened | NFR-001 (changed behaviour of dev-plan) |
| TC-E-2026 | timing | `pf-perf` with the extra portfolio read | within its v1.0 budgets (in `FINAL_SPECS`) | NFR-002 |

## Step 4: Test data

| Dataset | Content | Used by |
|---|---|---|
| PC-A | users U1 and U2; U1 has Dime USD, Dime THB, a migrated Main (currency NULL by SQL) with 3 trades; stocks AAPL (USD log in Dime USD), PTT (THB log in Dime THB), NVDA (USD) with no trades; a stock that is sold out; rate 35 | `TC-A-2000..2004`, `2008..2014`, `TC-E-2000..2013` |
| PC-B | decision-table rows D1..D12 as one fresh user each | `TC-A-2008`, `TC-C-2018`, `TC-E-2007` |
| PC-C | the pre-migration database: two users, 3 portfolios, 12 trades in USD and THB, holdings, theses, chains | `TC-A-2021`, `TC-E-2015` |
| PC-D | races: 50 fresh (portfolio, stock) pairs per run | `TC-A-2005`, `2006`, `2019` |
| PC-E | sentinel names, descriptions, prices, fees, shares | `TC-A-2024`, `TC-E-2017` |
| PC-F | stubs of portfolios (NULL, 0), (NULL, 5), (USD, 0), (USD, 3), (THB, 2) | `TC-C-2004`, `2010`, `2013` |
| PC-G | 100 portfolios with currencies | `TC-A-2028`, `TC-E-2026` |

## Traceability

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-2000, 2020, 2021, TC-A-2000, 2001, 2021, 2022, 2026, 2029, TC-E-2000, 2004 |
| FR-002 | TC-U-2000, 2040, 2041, TC-A-2001, 2027, TC-C-2000, 2001, 2002, 2003, 2009, TC-E-2000, 2001, 2024 |
| FR-003 | TC-U-2022, 2023, 2042, TC-A-2002, TC-C-2004, 2005, TC-E-2002, 2003, 2004 |
| FR-004 | TC-U-2023, 2024, 2025, 2044, TC-A-2002, 2003, 2004, 2005, 2025, TC-C-2006, 2007, TC-E-2002, 2013, 2016 |
| FR-005 | TC-U-2050, 2051, 2057, TC-C-2013, 2014, 2015, 2024, 2025, 2029, TC-E-2005, 2006, 2009 |
| FR-006 | TC-U-2003, 2004, 2030, 2031, 2037, TC-A-2004, 2008, 2009, 2016, 2025, 2026, 2027, TC-C-2014, TC-E-2005, 2006 |
| FR-007 | TC-U-2033, 2053, TC-A-2008, 2010, 2018, 2019, TC-C-2017, 2018, 2021, TC-E-2007, 2024 |
| FR-008 | TC-U-2032, 2035, 2052, 2054, TC-A-2006, 2008, 2011, 2016, TC-C-2016, 2018, 2019, 2020, 2021, 2024, 2026, TC-E-2008, 2009, 2015, 2024 |
| FR-009 | TC-U-2036, 2056, TC-A-2012, 2013, 2014, TC-C-2022, TC-E-2010, 2011 |
| FR-010 | TC-U-2027, 2034, 2058, TC-A-2007, 2008, 2015, 2016, TC-C-2023, 2025, TC-E-2009 |
| FR-011 | TC-U-2045, TC-C-2008, 2010, 2011, TC-E-2004 |
| FR-012 | TC-U-2002, 2026, TC-A-2017, TC-C-2012, TC-E-2011, 2012 |
| FR-013 | TC-U-2005, 2038, TC-A-2020, TC-E-2014 |
| FR-014 | TC-C-2007, 2027, 2028, 2029, TC-E-2022, 2023 |
| NFR-001 | TC-U-2010, 2011, TC-A-2021, 2022, 2023, TC-E-2015, 2025 |
| NFR-002 | TC-A-2003, 2005, 2006, 2007, 2019, 2028, TC-E-2013, 2026 |
| NFR-003 | TC-C-2000, 2001, 2004, 2020, 2030, TC-E-2018, 2019, 2020, 2021 |
| NFR-004 | TC-A-2024, TC-C-2031, TC-E-2017 |

Every requirement FR-001..FR-014 and NFR-001..NFR-004 has at least one case. `TC-U-20xx` rows refer
to the contracts in `dev-plan.md`. The use cases map as: UC-001 to `TC-E-2000`, `2003`; UC-002 to
`TC-E-2005`, `2010`; UC-003 to `TC-E-2004`, `2008`, `2015`.

## Retired and changed ids of earlier slices

No id is retired. Tests that create a portfolio or send a trade `currency` keep their ids and
assertions; the helpers (`test/seed.ts`, `test/chains.ts`, `e2e/lib/{ss,sl,pf}.ts`, `apiAs`) now send
a portfolio currency (default `THB`) and use `portfolioFor(currency)` for a trade in another
currency. Where a v1.0 case asserted the Currency radios (the trade dialog's Currency fieldset or
Add stock's Cost currency), its replacement is `TC-C-2014`, `TC-C-2024` and `TC-E-2005`, and the
assertion is retired with the field; the id stays listed in `test-report.md` of the owning slice.
