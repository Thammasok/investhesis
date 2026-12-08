---
version: 1.0
status: active
date: 2026-12-08
requires: requirements.md, design.md, ux-design.md
---

# Test Cases: Portfolios

Designed for T-009 and automated in T-010. The `TC-U-1900..1986` cases are the TDD contracts inside
[dev-plan.md](dev-plan.md) (T-001..T-008); they are implemented and are not repeated. This file adds
the `TC-A-` (API and database), `TC-C-` (web component) and `TC-E-` (end-to-end) cases of the 1900
range, the decision tables behind the per-portfolio arithmetic and the negative rule, the state
transition of a portfolio, a traceability table, and the list of ids that were already automated
inline during T-004, T-007 and T-008 (they are kept, not renumbered). Every test title starts with
its id. Ids with the same number but a different letter are different cases. Series used here:
`TC-A-1900..1959` and `1965..1979`, `TC-C-1900..1979`, `1984..1986` and `1988..1999`,
`TC-E-1900..1959`.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Domain | `PortfolioInput/Patch/Move`, `portfolioKey`, `positionsOf`, `firstNegativeByPortfolio`, `portfolio` filter, `BackupV7` | pure functions, no I/O (cases `TC-U-1900..1913`) |
| Database | `app.portfolios`, `app.portfolio_holdings`, `share_transactions.portfolio_id` (required, `on delete restrict`), the Main migration, both caches | RLS on, no policy; composite FKs; Data API refuses |
| API | `/portfolios` (GET, POST), `/portfolios/{id}` (PATCH, DELETE), `/portfolios/restore`, `/portfolios/{id}/move`; the transaction routes with `portfolioId`; `POST /stocks` `firstBuy.portfolioId`; `GET /stocks` `portfolios`; `GET /exports/backup.json` v7 | Fastify `app.inject` on the real local database; supabase-mode token checks |
| Web | `/portfolios`, `/portfolios/:id`, `PortfolioDialog`, `MovePortfolioDialog`, `DeletePortfolioDialog`, `PortfolioMenu`, `ScopeSelect`, the `portfolio` filter, `PositionCard` breakdown, Transactions picker and column, `TransactionDialog`, first-buy card | Vitest + Testing Library with `StubApi`; no network |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back |

Out of the SUT: Supabase Auth itself, Radix and sonner internals, the concentration and chains
arithmetic (their own slices keep covering it; this slice proves the **projection** that feeds
them), the Stock Shares position rules for one portfolio (`TC-U-1600..1612`, kept green), the
exchange rate source, and everything under Out of Scope in `requirements.md`.

## Step 1: Business flow

1. Investor with no portfolio adds a first trade (stock page or Add stock): "Main" is created with
   it in the same transaction. Later trades pick a portfolio in the dialog.
2. Investor creates Dime and SBITO, splits one stock's buys over both, sells part in one: each row
   of the breakdown follows its own log, the Position card shows the total.
3. Investor edits a trade's portfolio (move one trade), or moves **all** transactions from one
   portfolio into another; the source is empty and can then be deleted, with an Undo.
4. Investor opens `/portfolios`, then a portfolio, sorts and filters its holdings, follows
   "See concentration" into `/concentration?scope=portfolio:<id>`.
5. On `/concentration` and `/chains` the investor picks a portfolio scope; the figures use that
   portfolio's position, not the stock's total.
6. After the upgrade, every pre-existing figure equals its old value and everything sits in "Main".
7. Investor exports the JSON backup (version 7, with `portfolios` and `portfolioId`).

### State transition of a portfolio

| From | Event | To | Effect |
|---|---|---|---|
| none (no row) | first trade saved with no `portfolioId` | Main, implicit | "Main" created in the same transaction as the trade |
| none | `POST /portfolios` | one portfolio | 201, empty |
| one or more | `POST /portfolios` | more | 201; 409 `portfolio_exists` for a taken name (case-insensitive) |
| any | `PATCH` rename or describe | same state | `updated_at` moves only when a field differs |
| empty | `DELETE` | deleted | 200 with a snapshot; refused with 409 `last_portfolio` for the only one |
| has trades | `DELETE` | has trades | 409 `portfolio_not_empty` with the count |
| has trades | move all to another | empty | `{ moved, stocks }`; the target gains the trades |
| deleted | `POST /portfolios/restore` (Undo) | back | same id, name, description and times |
| deleted | restore when the name was taken | deleted | 409 `portfolio_exists` |
| deleted | restore when the id is back already | back | 409 `portfolio_restore_exists` |
| 50 portfolios | `POST /portfolios` | 50 | 409 `portfolio_limit` (`extensions.limit` 50) |

### Decision table: positions per portfolio and the total (the oracle for `TC-A-1902`, `TC-C-1903`, `TC-E-1902`)

Per portfolio the Stock Shares rules apply (fees in, a sell keeps the average, reset at 0). The
total is built from the **exact** fractions: shares = sum, basis = sum, average = basis / shares
half up to 4 places, basis shown to 2 places.

| # | Dime log | SBITO log | Dime | SBITO | Total shares | Total basis | Total average | Notes |
|---|---|---|---|---|---|---|---|---|
| S1 | buy 10 @ 100 | buy 10 @ 111 | 10 @ 100, 1000.00 | 10 @ 111, 1110.00 | 20 | 2110.00 | 105.5000 | split |
| S2 | buy 10 @ 100, buy 5 @ 104 | buy 10 @ 111 | 15 @ 101.3333, 1520.00 | 10 @ 111, 1110.00 | 25 | 2630.00 | 105.2000 | the UX example |
| S3 | S2 plus sell 5 @ 120 | buy 10 @ 111 | 10 @ 101.3333, 1013.33 | 10 @ 111, 1110.00 | 20 | 2123.33 | 106.1667 | a sell in one leaves the other alone |
| S4 | S2 plus sell 15 | buy 10 @ 111 | sold out | 10 @ 111, 1110.00 | 10 | 1110.00 | 111.0000 | Dime row says Sold out and stays on the stock page |
| S5 | buy 10 @ 100 | none | 10 @ 100 | no entry | 10 | 1000.00 | 100.0000 | one portfolio: equals `positionOf` exactly |
| S6 | after S1, move the SBITO buy to Dime by PATCH | none | 20 @ 105.5000, 2110.00 | no entry | 20 | 2110.00 | 105.5000 | the move keeps the total |
| S7 | after S2, move **all** SBITO into Dime (merge) | none | 25 @ 105.2000 | no entry | 25 | 2630.00 | 105.2000 | merge by date order |
| S8 | buy 1 @ 100, buy 2 @ 100.01 | buy 1 @ 0 | 3 @ 100.0067 | 1 @ 0, 0.00 | 4 | 300.02 | 75.0050 | non-terminating per-portfolio average, exact sum |
| S9 | buy 7351.2468 @ 9182.7364 USD | none | the HC-F value | no entry | the same | 67504561.58 | 9182.7364 | the migration figure |
| S10 | sell first | any | refused | | | | | date of the sell, portfolio named |

### Decision table: the negative rule per portfolio (the oracle for `TC-A-1905..1908`, `TC-C-1905`, `TC-E-1905`)

| Operation | Dime log | SBITO log | Change | Outcome | Portfolio and date named |
|---|---|---|---|---|---|
| add sell in SBITO | buy 10 | none | sell 5 in SBITO | 409 | SBITO, the sell's date |
| add sell in Dime | buy 10 | none | sell 5 in Dime | 201 | |
| add sell in Dime | buy 10 | buy 10 | sell 15 in Dime | 409 | Dime (SBITO's shares do not count) |
| edit portfolio of a buy | buy 10 on 06-01, sell 5 on 06-05 | none | the buy moves to SBITO | 409 | Dime, 06-05 |
| edit portfolio of a sell | buy 10 in Dime, buy 10 in SBITO | sell 5 in Dime | the sell moves to SBITO | 200 | |
| edit portfolio of a sell | buy 10 in Dime | none | the sell moves to SBITO | 409 | SBITO, the sell's date |
| edit date of a buy | buy 10 on 06-01 | sell 5 on 06-05 in SBITO | no effect on Dime | 200 | |
| delete a buy | buy 10, sell 5 (same portfolio) | | delete the buy | 409 | Dime, 06-05 |
| delete a buy | buy 10 in Dime, sell 5 in Dime, buy 10 in SBITO | | delete the SBITO buy | 200 | |
| restore a sell | buy 10 in Dime, sell 5 deleted, then the buy deleted | | restore the sell | 409 | Dime |
| restore into a deleted portfolio | | | restore a trade whose portfolio is gone | 409 `portfolio_gone` | |
| move all (merge) | any non-negative log | any non-negative log | into the other | 200 | never refused (FR-004) |

## Step 2: Field specification

| Field | Type | Rule | Valid | Invalid |
|---|---|---|---|---|
| portfolio `name` | text | trimmed, 1 to 60 code points, unique per user after `portfolioKey` | `Dime`, 60 code points, 60 emoji, `  Dime  ` (stored `Dime`), `ก` | `""`, `"   "`, 61 code points, a number, NUL |
| portfolio `description` | text or null | trimmed, CRLF normalised, 1 to 500 code points, empty means none | 500 code points, `null` on PATCH clears, `"  "` becomes none | 501 code points, a number |
| unknown key | | strict object | | `userId`, `id`, `heldStocks`, `createdAt` on POST and PATCH |
| move `to` | uuid | another portfolio of the caller | own other id | the source's own id (400), random id (404), another user's id (404), `abc` (400) |
| path `id` | uuid | the caller's own | own | random (404), `abc` (400), another user's (404) |
| transaction `portfolioId` | uuid | required when portfolios exist; omitted when none | own id | omitted with portfolios (400 on `portfolioId`), a random or foreign id (404, `extensions.field` `portfolioId`), `abc` (400), `null` (400) |
| restore `entry` | `Portfolio` | whole snapshot, paths prefixed `entry.` | the DELETE snapshot | a missing `id`, an extra key, a bad name |
| scope address | `scope=portfolio:<id>` | a known id | known | unknown or deleted id (falls back to `all` with one note), `portfolio:` (empty), `portfolio:a:b` |
| filter address | `portfolio=<id>` repeated, empty value = Not held | known ids | known ids, `portfolio=` | unknown id (dropped with one note) |

Boundaries worth their own case: 49, 50 and 51 portfolios; 1,000 transactions in the portfolio
that moves; a name of 60 versus 61 code points; a case-only rename of the same portfolio; the
only portfolio; a portfolio whose single stock is sold out (held count 0 but still has trades).

## Step 3: Scenarios and test cases

Legend: **Level** is `A` API or database, `C` component, `E` end to end. **Mock** says what is
faked; `real` means the real local Supabase stack. **Covers** lists requirement ids.

### API and database (`TC-A-19xx`)

| ID | Scenario | Preconditions and input | Expected output | Mock | Covers |
|---|---|---|---|---|---|
| TC-A-1900 | create, read and rename a portfolio | user U with none; `POST /portfolios` `{ name: "  Dime ", description: "Broker A" }`; `GET`; `PATCH { name: "DIME" }` | 201 name `Dime`, `heldStocks 0`, `transactions 0`, `costBasis` both null; GET lists it; case-only rename is 200 and moves `updatedAt` | real | FR-001, FR-002 |
| TC-A-1901 | name rules and uniqueness | names `""`, 61 code points, `"  "`, `Dime` twice (second `dime`), description 501 | 400 `validation_failed` with the field path; the duplicate is 409 `portfolio_exists` with `existingId` and `existingName`; nothing extra is stored | real | FR-001 |
| TC-A-1902 | positions per portfolio and total (decision table S1..S9) | stock with logs as each row of the S table, added through `POST …/transactions` | `GET …/transactions` `positions` has one row per portfolio in name order, `position` is the total, figures equal the table; S10 is 409 | real | FR-009, FR-010, NFR-005 |
| TC-A-1903 | one-portfolio equals Stock Shares | random logs (seeded) in one portfolio | `position` equals `positionOf(log)` and `GET /stocks` `holding` equals the total | real | FR-010, NFR-005, NFR-009 |
| TC-A-1904 | `GET /stocks` carries `portfolios` | stock held in Dime and SBITO, sold out in a third | `portfolios` holds the two held rows only (name order); `holding` is the total; sold-out portfolio absent | real | FR-010, FR-016, NFR-009 |
| TC-A-1905 | per-portfolio negative on add | the rows of the negative table (add sell) | 409 `negative_position` with `date` and `portfolioId`, nothing written; the allowed rows are 201 | real | FR-008 |
| TC-A-1906 | per-portfolio negative on edit and portfolio change | the rows "edit portfolio of a buy/sell", "edit date" | as the table; a refused edit leaves the entry and both caches unchanged | real | FR-007, FR-008 |
| TC-A-1907 | per-portfolio negative on delete and restore | the rows "delete a buy", "restore a sell" | 409 with the portfolio and date; the allowed delete answers a snapshot; restore into a deleted portfolio is 409 `portfolio_gone` | real | FR-008, FR-003 |
| TC-A-1908 | implicit Main with the first trade | user with no portfolio; `POST …/transactions` without `portfolioId`; then with one | first: 201 and `GET /portfolios` shows `Main` holding the trade; second (portfolios exist, id omitted): 400 on `portfolioId` | real | FR-005, FR-006 |
| TC-A-1909 | implicit Main is atomic | same, with a fault injected after the portfolio insert | no portfolio and no trade stored | real (fault seam) | FR-005, NFR-006 |
| TC-A-1910 | `POST /stocks` `firstBuy` with and without `portfolioId` | none, then one portfolio, then a foreign id | no portfolios: Main created; one portfolio: id required; foreign id 404 with `field: portfolioId`; the stock is not created on a 404 | real | FR-005, FR-006 |
| TC-A-1911 | change a trade's portfolio | trade in Dime, `PATCH { portfolioId: SBITO }` | 200, both `portfolio_holdings` rows follow, total unchanged; a foreign id is 404 | real | FR-007 |
| TC-A-1912 | delete rules | empty portfolio; one with trades; the only portfolio | empty (not last): 200 snapshot; with trades: 409 `portfolio_not_empty` with `transactions`; only one: 409 `last_portfolio`; the FK also refuses a raw delete (23503) | real | FR-003, ADR-003 |
| TC-A-1913 | restore (Undo) | delete, then `POST /portfolios/restore { entry }` | 201 with the same id, name, description, times; second restore 409 `portfolio_restore_exists`; name taken meanwhile 409 `portfolio_exists` | real | FR-003 |
| TC-A-1914 | move all transactions | Dime with 4 trades over 2 stocks, SBITO with 2 | 200 `{ moved: 4, stocks: 2 }`; Dime empty; SBITO holds 6 in date order; both caches equal the log; `to = id` is 400; unknown `to` 404 | real | FR-004 |
| TC-A-1915 | moving an empty portfolio | empty source | 200 `{ moved: 0, stocks: 0 }`, nothing written | real | FR-004 |
| TC-A-1916 | limit of 50 | 50 portfolios, then a 51st; 49 then 50th | 50th is 201; 51st 409 `portfolio_limit` with `limit: 50` | real | FR-019 |
| TC-A-1917 | summaries | portfolio with held USD, held THB and a sold-out stock | `heldStocks` counts held only, `transactions` counts all, `costBasis` per currency to 2 places half up, null when none | real | FR-012 |
| TC-A-1918 | order | names `b`, `A`, `ก`, `Z` | `name_key` order then id, no locale compare | real | FR-012 |
| TC-A-1919 | cache invariant after random sequences | 200 random add, edit, move, delete sequences over 3 portfolios | after every step `holdings` equals `holdingOfPosition(total)` and `portfolio_holdings` equals the held rows of `byPortfolio` | real | FR-009, FR-010, NFR-005 |
| TC-A-1920 | isolation of portfolios | users A and B, B has a portfolio and a trade | A: GET lists only A's; PATCH, DELETE, move (either id), restore of B's id are 404; a transaction naming B's portfolio is 404; B's data unchanged | real | NFR-003 |
| TC-A-1921 | composite FK | raw insert of a transaction with A's `user_id` and B's `portfolio_id` | refused by the database | real (SQL) | NFR-003 |
| TC-A-1922 | auth on every route | the portfolio routes and the changed transaction routes, no token, bad token, expired token (supabase mode) | 401 `unauthenticated` with `WWW-Authenticate: Bearer`; mock mode answers as the env user | supabase tokens | NFR-003 |
| TC-A-1923 | RLS and the Data API | PostgREST `GET /rest/v1/portfolios` and `portfolio_holdings` with the anon key and with a user token | refused or empty; the API role is the only reader | real stack | NFR-003 |
| TC-A-1924 | migration on populated data | database at the previous migration with users who have transactions, holdings and chains; apply the Main migration | each such user has one `Main`; every transaction has it; `portfolio_holdings` equals `holdings` for held stocks; **every `holding`, `GET /stocks` figure and backup figure equals its pre-migration value** | real | FR-018 |
| TC-A-1925 | migration is idempotent | run the migration file twice | the second run changes no row (`xmin` and counts compare), no error | real | FR-018 |
| TC-A-1926 | migration with no transactions | user with stocks and no trades | no portfolio is created for them | real | FR-005, FR-018 |
| TC-A-1927 | backup v7 shape | user with two portfolios and trades; `GET /exports/backup.json` | `formatVersion 7`, `portfolios` (id, name, description, times, no user id), `portfolioId` on each transaction; parses with `Backup`; a v6 file still parses with `BackupV6` | real | FR-017 |
| TC-A-1928 | CSV unchanged | same data; `GET /exports/backup.csv` | 26 columns, the total position, no portfolio column | real | FR-017, NFR-009 |
| TC-A-1929 | backup is one snapshot | a portfolio created mid-export (repository mocked to commit between reads) | portfolios, transactions and stocks agree (same `repeatable read`) | mock repo | FR-017 |
| TC-A-1930 | privacy of names | create, rename, fail, move and delete portfolios named with a sentinel; read the captured log stream | no sentinel in any line; 409 `portfolio_exists` carries the name only in the body | log stream | NFR-004 |
| TC-A-1931 | privacy in errors and tracing | a 500 forced inside create | the problem body and the log hold the request id and no name or description | fault seam | NFR-004 |
| TC-A-1932 | two creates of one name race | 20 runs of two parallel `POST` with `Dime` and `dime` | exactly one 201 and one 409 every run | real | FR-001, NFR-006 |
| TC-A-1933 | delete against add race | already automated as `TC-A-1962` (below) | | | NFR-006 |
| TC-A-1934 | move against add race | move all while a trade is added to the source | either the trade moves too or it lands after the move in the source; never lost; invariant holds | real | FR-004, NFR-006 |
| TC-A-1935 | move atomicity | already automated as `TC-A-1960` (below) | | | NFR-006 |
| TC-A-1936 | restore atomicity | restore with a fault after the portfolio insert | nothing stored | fault seam | NFR-006 |
| TC-A-1937 | latency of writes | stock with 1,000 transactions over 10 portfolios; p95 of create, rename, delete a portfolio and add, edit, delete a trade (30 runs) | each p95 under 500 ms | real, quiet pass | NFR-001 |
| TC-A-1938 | `GET /stocks` latency | 200 stocks of 100 trades over 10 portfolios | p95 under 500 ms | real, quiet pass | NFR-002 |
| TC-A-1939 | portfolio summary latency | the same data, `GET /portfolios` | p95 under 200 ms | real, quiet pass | NFR-002 |
| TC-A-1940 | OpenAPI | `/openapi.json` | the new routes declare `bearerAuth`; `portfolioId` appears on transaction bodies and answers; `portfolios` on `Stock` | real | NFR-009 |
| TC-A-1941 | compatibility of old clients | `GET /stocks`, `GET /stocks/{id}`, transaction routes parsed with the pre-slice web types | extra keys only; `holding` shape unchanged | real | NFR-009 |
| TC-A-1942 | `apiAs` default portfolio | `addTransaction` with no `portfolioId` for a user with portfolios | uses the user's first portfolio, so the `ss-*` specs keep working | real | NFR-009 |
| TC-A-1943 | filter by portfolio in the domain over API data | stocks from `GET /stocks`; `applyStockFilters` with a portfolio id and with `''` | held in the id; `''` matches stocks held nowhere; OR within, AND across | none | FR-015 |
| TC-A-1944 | delete a stock | stock with trades in two portfolios | trades and both cache rows cascade; portfolios stay | real | FR-009 |
| TC-A-1945 | 1,000-trade cap with portfolios | 1,000 trades over 3 portfolios, add a 1,001st; restore past the cap | 409 `transaction_limit` (count is per stock, not per portfolio) | real | FR-006 |

Already automated inline, kept with their ids: `TC-A-1960` (a fault at `lockStockRows`,
`moveEntries` or `stockIdsIn` mid-move leaves both portfolios unchanged), `TC-A-1961` (the caches
equal the log after a move), `TC-A-1962` (a delete racing an add into the same portfolio: exactly
one wins, 20 runs), `TC-A-1963` (p95 of moving 1,000 transactions over 50 stocks under 1 s, invariant
holds), `TC-A-1964` (401 on each portfolio route without or with a bad token; a valid token scopes
by its subject). `TC-A-1933` and `TC-A-1935` above point at them.

### Web component (`TC-C-19xx`)

| ID | Scenario | Preconditions and input | Expected output | Mock | Covers |
|---|---|---|---|---|---|
| TC-C-1900 | `/portfolios` cards | `StubApi` with Dime (2 held stocks, 5 trades, USD and THB basis) and an empty one, rate 35 | two cards in name order; "2 held stocks · 5 transactions"; USD and THB basis, the converted THB total; View link to `/portfolios/<id>` | StubApi | FR-012 |
| TC-C-1901 | no rate | same, rate null | the converted total leaves out USD and a note says so | StubApi | FR-012 |
| TC-C-1902 | empty and limit states | no portfolios; 50 portfolios | empty card with New portfolio; at 50 New portfolio is `aria-disabled` with the limit note | StubApi | FR-012, FR-019 |
| TC-C-1903 | detail table figures | Dime holds NVDA 15 @ 101.3333 and PTT THB; rate 35 | shares, average, cost basis exact; weights one decimal half up from THB values; the sum note when a weight is "—" | StubApi | FR-013, NFR-005 |
| TC-C-1904 | detail without a rate | USD stock, no rate | weight "—" and a note naming the stock; THB stock keeps its weight | StubApi | FR-013 |
| TC-C-1905 | per-portfolio negative in the dialog | decision table "add sell" rows | Shares error "Not enough shares in <name> on <date>." before any request; allowed rows send | StubApi | FR-008 |
| TC-C-1906 | sold-out stock is not listed | portfolio whose only stock is sold out | empty state on the detail page; the stock page still shows its row as Sold out | StubApi | FR-013, FR-016 |
| TC-C-1907 | sorting and search | detail page | sort by shares, cost basis, weight and ticker with `sort`/`dir` in the address; search narrows; no request | StubApi | FR-013, NFR-002 |
| TC-C-1908 | scope select | `/concentration` with Dime (2), SBITO (1) | Scope lists "Portfolios" group with `Dime (2)`; picking one writes `scope=portfolio:<id>` with `replace` and sends no request | StubApi | FR-014, NFR-002 |
| TC-C-1909 | scope projection figures | NVDA held 10 in Dime and 5 in SBITO | `portfolio:Dime` counts and values NVDA at 10 shares, not 15; `all` still 15 | StubApi | FR-014 |
| TC-C-1910 | unknown scope | `scope=portfolio:gone` | falls back to `all` with one note; the address is not rewritten | StubApi | FR-014 |
| TC-C-1911 | `/chains` portfolio scope | chains with stocks held in two portfolios | lanes and counts use the chosen portfolio's position; empty chain areas follow the narrowed rule | StubApi | FR-014 |
| TC-C-1912 | portfolio filter | `/stocks` Filters sheet | a Portfolio section after Favorite with `<name>, N stocks`; "Not held in any portfolio" last and italic; OR within, AND with Market | StubApi | FR-015 |
| TC-C-1913 | filter address | `portfolio=a&portfolio=&portfolio=gone` | known id and Not held apply; the unknown one is dropped with one note | StubApi | FR-015 |
| TC-C-1914 | filter on every page | `/stocks`, `/lists/:id`, `/concentration`, `/chains`, `/portfolios/:id` | the section exists on each; `keep` params survive | StubApi | FR-015 |
| TC-C-1915 | create dialog | open New portfolio, submit empty, then a name | field error before any request; success: dialog closes, card appears, focus on its menu | StubApi | FR-001, NFR-007 |
| TC-C-1916 | name taken | server 409 `portfolio_exists` | error on the name field naming the existing portfolio; dialog stays; typed values kept | StubApi | FR-001 |
| TC-C-1917 | rename and describe | edit dialog | only changed fields are sent; no change sends nothing and toasts "No changes to save" | StubApi | FR-002 |
| TC-C-1918 | move dialog | Dime (5 trades, 2 stocks) to SBITO | text names "5 transactions" and the stock count; target list excludes the source; success toast; source card shows empty | StubApi | FR-004 |
| TC-C-1919 | delete with Undo | empty non-last portfolio | confirm, toast with Undo for 5000 ms, Undo submits restore with the snapshot, card returns | StubApi, fake timers off | FR-003 |
| TC-C-1920 | delete disabled reasons | portfolio with trades; the only portfolio | menu item `aria-disabled` with the reason as description; activating it opens nothing | StubApi | FR-003 |
| TC-C-1921 | focus rules | create, edit, move, delete | create and edit: the card's menu; move: the source's menu; delete: next card's menu, previous, else the h1 | StubApi | NFR-007 |
| TC-C-1922 | stock page breakdown | decision table S2 and S4 | breakdown rows with exact figures; S4 shows Dime "Sold out" row; names link to `/portfolios/<id>` | StubApi | FR-016 |
| TC-C-1923 | Transactions portfolio column and picker | stock with trades in 2 portfolios | column present from `sm`, a line in stacked rows; picker narrows without a request; heading "N of M"; empty choice text "No trades in <name>" | StubApi | FR-016 |
| TC-C-1924 | picker resets per stock | pick SBITO, navigate to another stock and back | "All portfolios" again | StubApi | FR-016 |
| TC-C-1925 | trade dialog default and tab order | stock whose newest trade is SBITO | SBITO preselected; tab order Type, Portfolio, Date, Time, Shares, Price, Fee, Note, Cancel, Save | StubApi | FR-006, NFR-007 |
| TC-C-1926 | change portfolio by edit | edit dialog | Portfolio select shows the entry's portfolio; a change sends only `portfolioId`; a refused edit shows the server's portfolio-named error on Shares | StubApi | FR-007, FR-008 |
| TC-C-1927 | portfolio deleted under the dialog | 404 with `field: portfolioId` | "This portfolio no longer exists." on the Portfolio field; dialog stays | StubApi | FR-006 |
| TC-C-1928 | first-buy card | Add stock with and without portfolios | select default first portfolio; "Main (new)" with the hint when none; body carries `portfolioId` only when one is chosen | StubApi | FR-005, FR-006 |
| TC-C-1929 | held column and exports unchanged | stocks with `portfolios` and `holding` | Held column and CSV rows read the total; no portfolio column in CSV | StubApi | FR-010, NFR-009 |
| TC-C-1930 | no request on regroup | change scope, filter, search, sort on `/concentration`, `/chains`, `/portfolios/:id` | zero requests; regroup under 200 ms with 200 stocks (logged) | StubApi, wall clock | NFR-002 |
| TC-C-1931 | Thai screens | every state of the pages, dialogs, breakdown and picker in Thai | no English text outside names and codes (`expectNoEnglish`); "Main" stays as typed | StubApi | FR-020 |
| TC-C-1932 | language switch in place | switch language on an open dialog and on the detail page | text re-words with no request and no address change; names unchanged | StubApi | FR-020 |
| TC-C-1933 | static scan | `features/portfolios/` | no `dangerouslySetInnerHTML`, `innerHTML` or markdown library; no literal English text (literal scan, allowlist ceiling 30) | files | FR-020, NFR-004 |
| TC-C-1934 | names as text | a name and description of `<img onerror=…>` and `**bold**` | rendered as text everywhere (cards, breadcrumb, selects, toasts) | StubApi | NFR-004 |
| TC-C-1935 | phone layout | width 360 in jsdom classes | detail table is stacked rows below `sm`; cards stack; no fixed widths above 360 | StubApi | NFR-008 |
| TC-C-1936 | names and landmarks | pages and dialogs, en and th | every control has an accessible name, dialogs have a title and description, tables have captions or labels; axe itself runs only in `TC-E-1920` (the repo has no `vitest-axe`) | StubApi | NFR-007 |
| TC-C-1937 | the sidebar entry | any signed-in page | "Portfolios" after Favorites, active on `/portfolios` and below | StubApi | FR-012 |
| TC-C-1938 | not found | `/portfolios/unknown` | the not-found page with the breadcrumb fallback | StubApi | FR-013 |
| TC-C-1939 | 200-stock timing | already automated as `TC-C-1983` (below) | | | NFR-002 |

Already automated inline, kept with their ids: `TC-C-1980` (Thai list, menu and dialogs, no English
text), `TC-C-1981` (Thai detail page with and without a rate), `TC-C-1982` (no markup injection or
raw request in `features/portfolios/`), `TC-C-1983` (200 held stocks draw within 300 ms of their
data), `TC-C-1987` (Thai breakdown, picker and trade dialog, no English text). `TC-C-1931`,
`TC-C-1933` and `TC-C-1939` add the cases those do not reach.

### End to end (`TC-E-19xx`)

All run in the supabase-mode pair with a fresh user per test (`seedPfA`: Dime, SBITO, Main; one
stock split over Dime and SBITO, one sold out in Dime, USD and THB). Mock-mode tests carry
`@serial`.

| ID | Scenario | Steps | Expected | Covers |
|---|---|---|---|---|
| TC-E-1900 | first trade creates Main | new user, Add stock with a first buy, open `/portfolios` | one card "Main" with 1 held stock and the cost | FR-005, FR-006 |
| TC-E-1901 | create, rename, describe | New portfolio, rename, add a description | cards update; toast; focus on the card's menu | FR-001, FR-002 |
| TC-E-1902 | split position | seed S2; open the stock | Position card total 25 @ $105.2000; breakdown Dime 15, SBITO 10; each figure as the decision table | FR-009, FR-010, FR-016 |
| TC-E-1903 | sell in one portfolio | sell 5 in Dime through the dialog | Dime row 10 @ $101.3333, SBITO unchanged, total 20 @ $106.1667; preview named "After this sell in Dime" before saving | FR-008, FR-009 |
| TC-E-1904 | sold out row | sell Dime's remaining shares | Dime row "Sold out", kept; the stock stays held through SBITO | FR-016 |
| TC-E-1905 | per-portfolio negative in the UI | sell 5 in SBITO with 0 held there | Shares error names SBITO and the date; nothing saved (checked through `apiAs`) | FR-008 |
| TC-E-1906 | change a trade's portfolio | Edit a Dime buy, choose SBITO, save | rows and breakdown move; total unchanged | FR-007 |
| TC-E-1907 | move all and delete | Move all from Dime to SBITO, then Delete Dime, then Undo | counts in the dialog; Dime empty; delete toast; Undo brings the same portfolio back | FR-003, FR-004 |
| TC-E-1908 | delete reasons | open the menus of a portfolio with trades and of the only one | Delete is disabled with the reason; keyboard focus stays on the item | FR-003 |
| TC-E-1909 | limit | seed 50 through `apiAs`, open `/portfolios` | New portfolio is disabled with the note; the API answers 409 | FR-019 |
| TC-E-1910 | detail page | open Dime | table of held stocks with exact figures and weights; sold-out stock absent; link to concentration | FR-013 |
| TC-E-1911 | detail sort, search, filter | sort by weight, search a ticker, filter by market | address params written with `replace`; no request (network watch) | FR-013, NFR-002 |
| TC-E-1912 | scope on concentration | pick Dime, then SBITO | figures differ and equal that portfolio's position; address `scope=portfolio:<id>`; deleting the portfolio then reloading falls back to all with a note | FR-014 |
| TC-E-1913 | scope on chains | same on `/chains` and graph view | counts follow the portfolio; chain links keep the scope | FR-014 |
| TC-E-1914 | portfolio filter | Filters sheet on `/stocks` | Portfolio section, counts, Not held last; selecting Dime and Market US ANDs | FR-015 |
| TC-E-1915 | migration through the UI | database migrated in two steps with a pre-slice user (script seeds old rows), then open pages | every Held, concentration and stock-page figure equals its pre-slice value; one Main holds everything | FR-018 |
| TC-E-1916 | backup v7 | download the JSON backup | `formatVersion 7`, portfolios and `portfolioId` present; CSV has 26 columns | FR-017 |
| TC-E-1917 | privacy | sentinel names; scan the dev-server and API logs (without `[vite]` lines) | no sentinel anywhere | NFR-004 |
| TC-E-1918 | isolation | user B's portfolio id typed into A's address and API calls | 404 pages and calls; A's data unchanged | NFR-003 |
| TC-E-1919 | no sign-in | open `/portfolios` signed out | redirect to sign-in with `next` | NFR-003 |
| TC-E-1920 | axe | `PF_STATES` (portfolios, empty, detail, dialogs, breakdown, picker open, dialog with error) × light, dark, Thai light, Thai dark | no serious or critical violation (colour contrast not included, as the other walkers) | NFR-007 |
| TC-E-1921 | contrast points | measured contrast of the over-limit note, the sold-out text and the disabled menu reason in both themes | at least 4.5:1 (skips like the other measured blocks until the palette is retuned) | NFR-007 |
| TC-E-1922 | 360 px | each state at width 360 | no horizontal page scroll; detail table is stacked rows; dialogs fit | NFR-008 |
| TC-E-1923 | keyboard only | create, edit, move, delete, scope pick, filter, trade with a portfolio change, using only keys | every step works; focus lands where `TC-C-1921` says; no keyboard trap | NFR-007 |
| TC-E-1924 | Thai paths | the flows 1901, 1903, 1907, 1912 in Thai | no English text outside names; layouts do not overlap | FR-020 |
| TC-E-1925 | language switch on the open page | switch with a dialog open | text re-words in place, values kept | FR-020 |
| TC-E-1926 | timing | 200 stocks × 100 trades over 10 portfolios through the API; open `/portfolios` and `/portfolios/:id` | each renders within 300 ms after its data (median of 5); a scope change under 200 ms; in `FINAL_SPECS` | NFR-002 |
| TC-E-1927 | existing specs stay green | `ss-*`, `hc-*`, `sfe-*`, `vc*` run unchanged on the default portfolio | all pass with their ids unchanged | NFR-009 |

## Step 4: Test data

| Dataset | Content | Used by |
|---|---|---|
| PF-A | users U1 and U2; U1 has Dime, SBITO, Main (Main empty); stocks AAPL split Dime 15 @ 101.3333 and SBITO 10 @ 111, NVDA sold out in Dime, PTT (THB) in SBITO; rate 35 | `TC-A-1902..1907`, `1914`, `1917`, `1920`, `TC-C-1900..1930`, `TC-E-1900..1914` |
| PF-B | 200 stocks × 100 trades over 10 portfolios | `TC-A-1937..1939`, `TC-C-1930`, `TC-E-1926` |
| PF-C | 50 portfolios | `TC-A-1916`, `TC-E-1909` |
| PF-D | pre-slice database: three users with stocks, holdings, theses, chains; one with no trades; HC-F figures | `TC-A-1924..1926`, `TC-E-1915` |
| PF-E | sentinel names and descriptions | `TC-A-1930`, `1931`, `TC-C-1934`, `TC-E-1917` |
| PF-F | random logs (seeded, 200 sequences) | `TC-A-1903`, `1919` |

## Traceability

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-1900, 1901, TC-A-1900, 1901, 1932, TC-C-1915, 1916, TC-E-1901 |
| FR-002 | TC-U-1900, TC-A-1900, TC-C-1917, TC-E-1901 |
| FR-003 | TC-A-1907, 1912, 1913, TC-C-1919, 1920, TC-E-1907, 1908 |
| FR-004 | TC-A-1914, 1915, 1934, 1960, 1963, TC-C-1918, TC-E-1907 |
| FR-005 | TC-A-1908, 1909, 1910, 1926, TC-C-1928, TC-E-1900 |
| FR-006 | TC-A-1908, 1910, 1945, TC-C-1925, 1927, 1928, TC-E-1900 |
| FR-007 | TC-A-1906, 1911, TC-C-1926, TC-E-1906 |
| FR-008 | TC-A-1905, 1906, 1907, TC-C-1905, 1926, TC-E-1903, 1905 |
| FR-009 | TC-A-1902, 1919, 1944, TC-E-1902, 1903 |
| FR-010 | TC-A-1902, 1903, 1904, 1919, TC-C-1929, TC-E-1902 |
| FR-011 | TC-A-1902 (S8 with THB and USD stocks side by side), TC-A-1917 |
| FR-012 | TC-A-1917, 1918, TC-C-1900, 1901, 1902, 1937 |
| FR-013 | TC-C-1903, 1904, 1906, 1907, 1938, TC-E-1910, 1911 |
| FR-014 | TC-C-1908, 1909, 1910, 1911, TC-E-1912, 1913 |
| FR-015 | TC-A-1943, TC-C-1912, 1913, 1914, TC-E-1914 |
| FR-016 | TC-A-1904, TC-C-1922, 1923, 1924, TC-E-1902, 1904 |
| FR-017 | TC-A-1927, 1928, 1929, TC-E-1916 |
| FR-018 | TC-A-1924, 1925, 1926, TC-E-1915 |
| FR-019 | TC-A-1916, TC-C-1902, TC-E-1909 |
| FR-020 | TC-C-1931, 1932, 1933, 1980, 1981, 1987, TC-E-1924, 1925 |
| NFR-001 | TC-A-1937, 1963 |
| NFR-002 | TC-A-1938, 1939, TC-C-1907, 1908, 1930, 1983, TC-E-1911, 1926 |
| NFR-003 | TC-A-1920, 1921, 1922, 1923, 1964, TC-E-1918, 1919 |
| NFR-004 | TC-A-1930, 1931, TC-C-1933, 1934, TC-E-1917 |
| NFR-005 | TC-U-1900..1913 (property test), TC-A-1902, 1903, 1919, TC-C-1903 |
| NFR-006 | TC-A-1909, 1932, 1934, 1936, 1960, 1962 |
| NFR-007 | TC-C-1915, 1921, 1925, 1936, TC-E-1920, 1921, 1923 |
| NFR-008 | TC-C-1935, TC-E-1922 |
| NFR-009 | TC-A-1903, 1904, 1928, 1940, 1941, 1942, TC-C-1929, TC-E-1927 |

Every requirement FR-001..FR-020 and NFR-001..NFR-009 has at least one case. `TC-U-19xx` rows in
the table refer to the contracts in `dev-plan.md`.

## Retired and changed ids of earlier slices

No id is retired. Existing tests that add transactions name a portfolio or rely on the implicit
"Main"; their ids and assertions stay as they are, except the wording in `TC-E-1602` and
`TC-E-1603` (`e2e/ss-trades.spec.ts`), which now expects the portfolio-named preview ("After this
sell in Main: …") and the portfolio-named refusal ("Not enough shares in Main on …"). The Thai nav
label list of `TC-E-1012` and its reviewed-difference record in `scripts/lib/test-speed.test.ts`
list the Portfolios entry.
