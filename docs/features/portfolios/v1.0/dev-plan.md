---
version: 1.0
status: active
date: 2026-12-07
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Portfolios

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`: develop
the task (using `pnpm test:quick` along the way), run the full **Investhesis gate** from
`CLAUDE.md`, commit, and move the task to `review`. The gate commands are
`pnpm db:start && pnpm db:reset`, `pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`,
`pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Test ids.** This slice uses the 1900 range:

- `TC-U-19xx` for the task contracts below;
- `TC-A-19xx`, `TC-C-19xx` and `TC-E-19xx` from
  [T-009](#t-009--design-test-cases--portfolios).

Every test title starts with its id.

**Changed behaviour.** Every transaction now needs a portfolio. Existing API tests, web tests and
E2E specs that add transactions (`transactions.*.test.ts`, `features/transactions/*.test.tsx`,
`first-buy-form.test.tsx`, `ss-*.spec.ts`, `hc-*.spec.ts`) keep their ids and assertions; they
either rely on the implicit "Main" ([FR-005](requirements.md#fr-005)) or name a portfolio. The
task that changes the behaviour updates them, never deletes them.

## Summary

- **Total tasks:** 10, of which 8 are engineering, 1 is test design and 1 is test automation.
- **Estimated effort:** about 10 days of agent work (S ≈ 0.4 day, M ≈ 0.75 day, L ≈ 1.5 days).
  About 5.5 days elapsed, with the API lane (T-002 → T-003 → T-004 → T-005) and the web lane
  (T-006 → T-007, T-008) running in parallel after T-001.
- **Critical path:** [T-001](#t-001--domain-portfolio-schemas-per-portfolio-positions-filter-and-backup-v7)
  → [T-002](#t-002--database-portfolios-tables-and-the-main-migration)
  → [T-003](#t-003--transactions-api-portfolioid-per-portfolio-checks-and-the-two-caches)
  → [T-004](#t-004--portfolios-api-module)
  → [T-010](#t-010--automate-tests--portfolios).

## Tasks

### T-001 — Domain: portfolio schemas, per-portfolio positions, filter and backup v7

```yaml
- title: Domain portfolio schemas, per-portfolio positions, filter and backup v7
- description: >
  In packages/domain add portfolios.ts per design.md §Shared vocabulary and rules:
  portfolioKey (foldText of the trimmed name), MAX_PORTFOLIOS = 50, DEFAULT_PORTFOLIO_NAME =
  'Main', the strict PortfolioInput / PortfolioPatch / PortfolioMove schemas (name 1..60 code
  points trimmed; description CRLF-normalised, trimmed, 1..500, empty = null, null clears in the
  patch; to is a uuid), the Portfolio, PortfolioSummary and StockPortfolioPosition types, and
  the messages in messages.ts. In share-transactions.ts add portfolioId to Transaction and to
  transactionInput / transactionPatch (uuid; optional in the input schema, the API decides when
  it is required), positionsOf(log) -> { byPortfolio, total } built from exact fractions
  (ADR-002), and firstNegativeByPortfolio(log). Keep positionOf. In filters.ts add the
  portfolio filter after favorite (values = portfolio ids, '' = not held in any portfolio,
  options from caller-given portfolios with counts, '' last). In export.ts add BackupV7
  (BackupV6 + portfolios, portfolioId on each transaction, formatVersion 7) and point Backup at
  it. Export everything from index.ts; code stays erasable TypeScript.
  Covers FR-001, FR-002, FR-008, FR-009, FR-010, FR-015, FR-017, NFR-005.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] A property test (fixed seed, 500 runs) over random logs spread over 1..5 portfolios checks each portfolio against a reference walk written in the test, the total against exact sums, and `positionsOf(log).total` equal to `positionOf(log)` for one-portfolio logs
- [ ] No JavaScript number is used for an amount (the static scan of `share-transactions.ts` covers the new code)
- [ ] `positionsOf` over 1,000 entries in 10 portfolios runs in under 50 ms (logged)
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1900
    scenario: a valid portfolio parses, trimmed
    given: PortfolioInput
    when: parse { name: "  Dime ", description: " US growth\r\n" }
    then: name and description trimmed, CRLF normalised
    test_data:
      input: { name: "  Dime ", description: " US growth\r\n" }
      expected: { name: "Dime", description: "US growth" }
  - id: TC-U-1901
    scenario: portfolio field boundaries
    given: PortfolioInput
    when: parse each invalid body
    then: one issue on the named path
    test_data:
      input: [{ name: "" }, { name: "   " }, { name: "a×61" }, { name: "Dime", description: "a×501" }, { name: "Dime", extra: 1 }, { name: 5 }]
      expected: [name, name, name, description, extra, name]
  - id: TC-U-1902
    scenario: limits count code points and empty description is none
    given: PortfolioInput
    when: parse { name: "😀×60", description: "   " }
    then: accepted; description null
    test_data:
      input: { name: "😀×60", description: "   " }
      expected: { description: null }
  - id: TC-U-1903
    scenario: portfolioKey folds case and outer spaces only
    given: portfolioKey
    when: called on "  DIME ", "dime", "Di me"
    then: "dime", "dime", "di me"
    test_data:
      input: ["  DIME ", "dime", "Di me"]
      expected: ["dime", "dime", "di me"]
  - id: TC-U-1904
    scenario: PortfolioPatch clears the description with null and PortfolioMove needs a uuid
    given: PortfolioPatch, PortfolioMove
    when: parse { description: null } and { to: "x" }
    then: patch ok with description null; move fails on path to
    test_data:
      input: [{ description: null }, { to: "x" }]
      expected: [ok, to]
  - id: TC-U-1905
    scenario: positions per portfolio and total
    given: A buy 10 @ 100 fee 10; B buy 10 @ 120; A sell 5 @ 130
    when: positionsOf
    then: A shares 5 avg 101.0000 basis 505.00; B shares 10 avg 120.0000 basis 1200.00; total shares 15, basis 1705.00, avg 113.6667, min 100, max 120, count 3
    test_data:
      input: [{ p: A, buy, 10, 100, fee 10, 2026-01-01 }, { p: B, buy, 10, 120, 2026-02-01 }, { p: A, sell, 5, 130, 2026-03-01 }]
      expected: { A: { shares: "5", averageCost: "101.0000", costBasis: "505.00" }, B: { shares: "10", averageCost: "120.0000", costBasis: "1200.00" }, total: { shares: "15", averageCost: "113.6667", costBasis: "1705.00", minBuyPrice: "100", maxBuyPrice: "120", count: 3 } }
  - id: TC-U-1906
    scenario: a sold-out portfolio is in byPortfolio with soldOut true and adds nothing to the total
    given: A buy 5 @ 10, A sell 5 @ 12, B buy 2 @ 50
    when: positionsOf
    then: A { shares "0", soldOut true, averageCost null }; total shares 2, avg 50.0000, soldOut false
    test_data:
      input: [{ p: A, buy, 5, 10 }, { p: A, sell, 5, 12 }, { p: B, buy, 2, 50 }]
      expected: { A: { shares: "0", soldOut: true }, total: { shares: "2", averageCost: "50.0000", soldOut: false } }
  - id: TC-U-1907
    scenario: the total uses exact fractions, not rounded outputs
    given: A buy 3 @ 1 fee 0.01 then sell 1; B buy 3 @ 1 fee 0.01 then sell 1 (each basis 2.00666…)
    when: positionsOf
    then: total basis 4.01 (2 dp of the exact 4.01333…), avg 1.0033 (4 dp of 4.01333…/4), not the sum of rounded parts
    test_data:
      input: two portfolios, same trades
      expected: { total: { costBasis: "4.01", averageCost: "1.0033" } }
  - id: TC-U-1908
    scenario: one-portfolio log equals positionOf
    given: the TC-U-1604..1610 logs of Stock Shares with every entry in one portfolio
    when: positionsOf(log).total and positionOf(log)
    then: deep equal
    test_data:
      input: stock-shares fixtures
      expected: equal
  - id: TC-U-1909
    scenario: the negative check runs per portfolio
    given: A buy 10 on 2026-01-01; B sell 5 on 2026-02-01
    when: firstNegativeByPortfolio
    then: { portfolioId: B, date: "2026-02-01" } although the stock total never goes below 0
    test_data:
      input: [{ p: A, buy, 10, 2026-01-01 }, { p: B, sell, 5, 2026-02-01 }]
      expected: { portfolioId: B, date: "2026-02-01" }
  - id: TC-U-1910
    scenario: merging two never-negative logs is never negative
    given: random valid logs in A and B (property, 300 runs)
    when: every A entry is relabelled B and firstNegativeByPortfolio runs
    then: null
    test_data:
      input: generated
      expected: null
  - id: TC-U-1911
    scenario: portfolio filter matches held portfolios, OR within, empty = not held anywhere
    given: S1 portfolios [A]; S2 [A, B]; S3 []
    when: applyStockFilters with portfolio [B], then [A, B], then ['']
    then: [S2]; [S1, S2]; [S3]
    test_data:
      input: { B: [B], AB: [A, B], none: [""] }
      expected: { B: [S2], AB: [S1, S2], none: [S3] }
  - id: TC-U-1912
    scenario: portfolio filter options carry counts in name order, "not held" last
    given: portfolios Dime (id A), SBITO (id B); stocks as TC-U-1911
    when: filterOptions for portfolio
    then: [A "Dime" 2, B "SBITO" 1, "" 1]
    test_data:
      input: as above
      expected: [{ value: A, count: 2 }, { value: B, count: 1 }, { value: "", count: 1 }]
  - id: TC-U-1913
    scenario: BackupV7 accepts portfolios and portfolioId, refuses a missing portfolioId
    given: a v7 backup sample
    when: BackupV7.parse it, then without a transaction's portfolioId, then with formatVersion 6
    then: ok; issue at transactions.0.portfolioId; issue at formatVersion
    test_data:
      input: [sample, missing portfolioId, version 6]
      expected: [ok, "transactions.0.portfolioId", formatVersion]
```

**Notes** — `positionsOf` keeps the per-portfolio fractions so the total never sums rounded
strings. Portfolio order in `byPortfolio` is not the domain's concern; callers sort by name.

### T-002 — Database: portfolios tables and the "Main" migration

```yaml
- title: Database portfolios tables and the Main migration
- description: >
  Add supabase/migrations/20261209000000_portfolios.sql per design.md §Data Model:
  app.portfolios (name check, name_key, unique (id, user_id) and (user_id, name_key), RLS on, no
  policy), app.portfolio_holdings (held rows only, composite FKs cascading to portfolios and
  stocks, RLS on, no policy), share_transactions.portfolio_id backfilled to one "Main" per user
  with transactions, then not null with the composite FK on delete restrict and an index. Every
  statement is idempotent (guards on the constraint and index). Add hand-written Drizzle
  typings in src/db/schema/portfolios.ts and the column on share_transactions; extend
  schema.drift.test.ts. Add src/db/portfolios.constraints.test.ts and
  scripts/portfolios-integration.test.ts (under test:supabase) for the migration on populated
  data. Covers FR-018, NFR-003.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration on an empty and on a populated database
- [ ] Running the migration's statements a second time changes no row (row counts and a checksum of the three tables compared)
- [ ] After the migration every `holding` and every concentration figure of the seeded users equals the figure before it
- [ ] The Data API (anon and authenticated keys) cannot read or write either new table
- [ ] The drift test covers both tables and the new column
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1920
    scenario: one Main per user with transactions, every transaction assigned
    given: user U1 with 3 stocks and 5 transactions, user U2 with none
    when: the migration runs
    then: U1 has exactly one portfolio "Main" (name_key main) holding all 5 transactions; U2 has none
    test_data:
      input: U1 5 transactions, U2 0
      expected: { U1: ["Main"], U2: [] }
  - id: TC-U-1921
    scenario: the per-portfolio cache mirrors the total cache after migration
    given: U1 holdings rows (2 with amounts, 1 held-unknown with null amounts)
    when: the migration runs
    then: 2 portfolio_holdings rows in Main with the same shares, average_cost, cost_currency; none for the held-unknown stock
    test_data:
      input: 2 amount rows, 1 null row
      expected: 2 rows
  - id: TC-U-1922
    scenario: the migration is idempotent
    given: the migrated database
    when: its statements run again
    then: no new portfolio, no updated transaction, no new cache row, no error
    test_data:
      input: second run
      expected: identical counts and checksum
  - id: TC-U-1923
    scenario: portfolio_id is required and must belong to the same user
    given: U1's portfolio P1, U2's stock S2
    when: insert a transaction for U2/S2 with portfolio_id null, then with P1
    then: not-null violation (23502); foreign key violation (23503)
    test_data:
      input: [null, P1]
      expected: [23502, 23503]
  - id: TC-U-1924
    scenario: a portfolio with transactions cannot be deleted
    given: P1 with one transaction
    when: delete from app.portfolios where id = P1
    then: 23503; after deleting the transaction the delete succeeds
    test_data:
      input: P1
      expected: [23503, ok]
  - id: TC-U-1925
    scenario: name rules in the database
    given: U1 has "Dime" (name_key dime)
    when: insert name "" , name " Dime" (untrimmed), and a second row with name_key dime
    then: check violation, check violation, unique violation (23505)
    test_data:
      input: ["", " Dime", dup key]
      expected: [23514, 23514, 23505]
  - id: TC-U-1926
    scenario: deleting a stock cascades its per-portfolio cache rows
    given: stock S1 held in P1 (cache row) with transactions
    when: delete the stock
    then: its transactions and its portfolio_holdings rows are gone; P1 stays
    test_data:
      input: S1
      expected: { portfolio_holdings: 0, portfolios: 1 }
```

### T-003 — Transactions API: portfolioId, per-portfolio checks and the two caches

```yaml
- title: Transactions API portfolioId, per-portfolio checks and the two caches
- description: >
  In apps/api/src/modules/transactions: store and return portfolioId; POST requires it when
  the investor has a portfolio, and when they have none it must be omitted and "Main" is created
  in the same DB transaction (ensureDefaultPortfolio, ADR-006); an unknown or foreign id is 404
  with extensions.field portfolioId; PATCH may change it; the negative check uses
  firstNegativeByPortfolio and 409 negative_position carries portfolioId and date; restore into
  a deleted portfolio is 409 portfolio_gone. Replace syncHolding with syncPositions(tx, userId,
  stockId, log) that writes app.holdings (total, unchanged shape) and the held rows of
  app.portfolio_holdings, and extend the oxlint fence to both tables. Take lockPortfolios
  (per-user advisory lock, chains -> relations -> portfolios -> stock rows) before the stock row
  on writes that name or create a portfolio. GET /stocks/{id}/transactions adds positions[]
  (every portfolio with an entry, name order). In modules/stocks: GET /stocks and GET
  /stocks/{id} add portfolios[] (held rows, name order, one sub-select); POST /stocks firstBuy
  takes portfolioId with the same rule. Update the existing transactions and stocks tests to the
  new contract without changing their ids. Covers FR-005..FR-011, NFR-001..NFR-003, NFR-006,
  NFR-009.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The cache invariant (holdings = total, portfolio_holdings = held rows of byPortfolio) holds after 200 random add/edit/delete/portfolio-change sequences over 3 portfolios
- [ ] Every pre-existing transactions and stocks API test passes with its id unchanged
- [ ] Only `syncPositions` writes `app.holdings` and `app.portfolio_holdings` (oxlint fence, lint fails on a stray import)
- [ ] `GET /stocks` with 200 stocks × 100 entries over 10 portfolios answers within 500 ms p95 (quiet timing pass, logged)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1930
    scenario: first trade without portfolios creates Main
    given: a user with no portfolio and a stock
    when: POST /stocks/{id}/transactions without portfolioId
    then: 201; the transaction's portfolioId is a new portfolio named "Main"; GET /portfolios lists it
    test_data:
      input: { type: buy, date: today, shares: "10", price: "100" }
      expected: { status: 201, portfolio: "Main" }
  - id: TC-U-1931
    scenario: portfolioId is required once portfolios exist
    given: a user with portfolio Dime
    when: POST a buy without portfolioId
    then: 400 validation_failed on path portfolioId; nothing written
    test_data:
      input: no portfolioId
      expected: { status: 400, path: portfolioId }
  - id: TC-U-1932
    scenario: another user's portfolio is not found
    given: U2's portfolio P2
    when: U1 posts a buy with portfolioId P2
    then: 404 not_found with extensions.field portfolioId
    test_data:
      input: { portfolioId: P2 }
      expected: { status: 404, field: portfolioId }
  - id: TC-U-1933
    scenario: a sell is checked against its own portfolio
    given: Dime holds 10 (buy on 2026-01-01); SBITO holds 0
    when: POST sell 5 in SBITO dated 2026-02-01
    then: 409 negative_position { portfolioId: SBITO, date: "2026-02-01" }
    test_data:
      input: { type: sell, portfolioId: SBITO, shares: "5", date: "2026-02-01" }
      expected: { status: 409, code: negative_position, portfolioId: SBITO }
  - id: TC-U-1934
    scenario: moving a buy to another portfolio that a sell depends on is refused
    given: Dime buy 10 (2026-01-01), Dime sell 4 (2026-02-01)
    when: PATCH the buy { portfolioId: SBITO }
    then: 409 negative_position { portfolioId: Dime, date: "2026-02-01" }; log unchanged
    test_data:
      input: { portfolioId: SBITO }
      expected: { status: 409, portfolioId: Dime }
  - id: TC-U-1935
    scenario: both caches follow a portfolio change
    given: Dime buy 10 @ 100, SBITO buy 5 @ 120
    when: PATCH the SBITO buy { portfolioId: Dime }
    then: holdings { shares 15, averageCost 106.6667 }; portfolio_holdings has only Dime { shares 15 }
    test_data:
      input: { portfolioId: Dime }
      expected: { holdings: { shares: "15", averageCost: "106.6667" }, rows: [Dime] }
  - id: TC-U-1936
    scenario: GET /stocks carries held portfolios only, in name order
    given: S1 held in SBITO and Dime, sold out in Main
    when: GET /stocks
    then: S1.portfolios = [Dime, SBITO] with shares, averageCost, costCurrency; holding is the total
    test_data:
      input: S1
      expected: { portfolios: [Dime, SBITO] }
  - id: TC-U-1937
    scenario: GET transactions returns positions per portfolio, sold-out included
    given: as TC-U-1936
    when: GET /stocks/S1/transactions
    then: positions = [Dime, Main (soldOut true), SBITO]; position = total; each transaction has portfolioId
    test_data:
      input: S1
      expected: { positions: [Dime, Main, SBITO] }
  - id: TC-U-1938
    scenario: restore into a deleted portfolio
    given: a deleted transaction snapshot whose portfolio was deleted afterwards
    when: POST …/transactions/restore { entry }
    then: 409 portfolio_gone
    test_data:
      input: snapshot
      expected: { status: 409, code: portfolio_gone }
  - id: TC-U-1939
    scenario: POST /stocks with firstBuy and no portfolio creates Main atomically
    given: a user with no portfolio; a fault injected after the buy insert
    when: POST /stocks with firstBuy
    then: 500; no stock, no transaction, no portfolio, no cache row
    test_data:
      input: firstBuy + fault
      expected: nothing written
```

### T-004 — Portfolios API module

```yaml
- title: Portfolios API module
- description: >
  Add apps/api/src/modules/portfolios (routes -> service -> repository, as lists and chains)
  per design.md §API Contracts: GET /portfolios (summaries with heldStocks, transactions and
  costBasis per currency; never writes), POST /portfolios, PATCH /portfolios/{id} (no write when
  nothing differs; case-only rename allowed), DELETE /portfolios/{id} (snapshot; 409
  portfolio_not_empty including the 23503 race, 409 last_portfolio), POST /portfolios/restore
  (409 portfolio_restore_exists, portfolio_exists, portfolio_limit; paths prefixed entry.),
  POST /portfolios/{id}/move ({ to }; one DB transaction; locks the affected stock rows in id
  order; syncPositions for each affected stock; { moved, stocks }). Every write takes
  lockPortfolios; limit 50 (409 portfolio_limit); 409 portfolio_exists carries existingId and
  existingName in extensions. AppDeps.portfoliosRepo is the fault seam. Add the module to the
  coverage config at 85 % and to OpenAPI. Covers FR-001..FR-005, FR-012, FR-019, NFR-001,
  NFR-003, NFR-006.
- agent: software-engineer-backend
- depends_on: [T-003]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every route answers 401 without a token and 404 for another user's portfolio
- [ ] A delete racing a concurrent add of a transaction into the same portfolio: exactly one succeeds, the other answers 409 (run 20 times)
- [ ] Move of a portfolio with 1,000 transactions over 50 stocks answers within 1 s p95 (quiet timing pass, logged) and leaves the cache invariant true
- [ ] A fault injected mid-move leaves both portfolios and both caches unchanged
- [ ] Coverage of `src/modules/portfolios/` at or above 85 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1940
    scenario: create and list
    given: an empty user
    when: POST { name: "Dime" }, POST { name: "Aom" }, GET /portfolios
    then: 201 twice; items [Aom, Dime] with heldStocks 0, transactions 0, costBasis { USD: null, THB: null }
    test_data:
      input: [Dime, Aom]
      expected: [Aom, Dime]
  - id: TC-U-1941
    scenario: a taken name is refused case-insensitively
    given: "Dime" exists
    when: POST { name: " dime " }
    then: 409 portfolio_exists with existingId and existingName "Dime"
    test_data:
      input: { name: " dime " }
      expected: { status: 409, existingName: "Dime" }
  - id: TC-U-1942
    scenario: case-only rename and unchanged patch
    given: "Dime"
    when: PATCH { name: "DIME" }, then PATCH { name: "DIME" } again
    then: 200 with name DIME and updatedAt moved; second answer 200 with updatedAt unchanged
    test_data:
      input: [DIME, DIME]
      expected: [moved, unchanged]
  - id: TC-U-1943
    scenario: summary figures
    given: Dime holds NVDA 10 @ 100 USD and MSFT sold out (2 trades); SBITO holds PTT 100 @ 35 THB
    when: GET /portfolios
    then: Dime { heldStocks 1, transactions 3, costBasis { USD "1000.00", THB null } }; SBITO { heldStocks 1, transactions 1, costBasis { USD null, THB "3500.00" } }
    test_data:
      input: as given
      expected: as then
  - id: TC-U-1944
    scenario: delete rules
    given: Dime with trades, Empty with none, and a user with a single portfolio Solo
    when: DELETE Dime, DELETE Empty, DELETE Solo (other user)
    then: 409 portfolio_not_empty { transactions }; 200 { snapshot }; 409 last_portfolio
    test_data:
      input: [Dime, Empty, Solo]
      expected: [409, 200, 409]
  - id: TC-U-1945
    scenario: restore after delete
    given: the snapshot of Empty
    when: POST /portfolios/restore { entry }, then again
    then: 201 with the same id and createdAt; second 409 portfolio_restore_exists
    test_data:
      input: snapshot
      expected: [201, 409]
  - id: TC-U-1946
    scenario: restore when the name was taken meanwhile
    given: Empty deleted, then a new "empty" created
    when: restore the snapshot
    then: 409 portfolio_exists
    test_data:
      input: snapshot
      expected: 409
  - id: TC-U-1947
    scenario: move all transactions
    given: Main with 3 trades in 2 stocks; Dime with 1 trade in one of them
    when: POST /portfolios/Main/move { to: Dime }
    then: 200 { moved 3, stocks 2 }; Main has 0 transactions; Dime's cache rows reflect the merged logs; Main can now be deleted
    test_data:
      input: { to: Dime }
      expected: { moved: 3, stocks: 2 }
  - id: TC-U-1948
    scenario: move to itself or to a foreign portfolio
    given: Dime; U2's P2
    when: move Dime { to: Dime }; move Dime { to: P2 }
    then: 400 validation_failed on to; 404 not_found
    test_data:
      input: [Dime, P2]
      expected: [400, 404]
  - id: TC-U-1949
    scenario: limit of 50
    given: a user with 50 portfolios
    when: POST a 51st; restore a snapshot
    then: 409 portfolio_limit { limit: 50 } for both
    test_data:
      input: 51st
      expected: { status: 409, limit: 50 }
```

### T-005 — Backup v7 and logging privacy

```yaml
- title: Backup v7 and logging privacy
- description: >
  In modules/exports, GET /exports/backup.json writes BackupV7 (portfolios without user id,
  portfolioId on every transaction) read in the same repeatable read, read only transaction;
  backup.csv unchanged. In lib/logger.ts add the portfolio keys to REDACT_PATHS and
  description to SECRET_KEYS; problem details name no portfolio name (existingName only in
  extensions, which are not logged). Add portfolios.privacy and logging sentinel tests.
  Covers FR-017, NFR-004.
- agent: software-engineer-backend
- depends_on: [T-004]
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] The JSON backup parses with the domain `BackupV7` and the CSV is byte-identical to before for the same data
- [ ] No portfolio name or description sentinel appears in any log line during create, patch, delete, restore, move and a forced database error
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1950
    scenario: backup carries portfolios and portfolioId
    given: a user with Dime and SBITO and 3 transactions
    when: GET /exports/backup.json
    then: formatVersion 7; portfolios [Dime, SBITO] without userId; each transaction has its portfolioId
    test_data:
      input: as given
      expected: { formatVersion: 7, portfolios: 2 }
  - id: TC-U-1951
    scenario: names never reach the log
    given: a portfolio named "SENTINEL-PF-9f2" with description "SENTINEL-DESC-9f2"
    when: create, rename to a taken name (409), move, delete and a mocked repository error
    then: no log line contains either sentinel
    test_data:
      input: sentinels
      expected: 0 matches
  - id: TC-U-1952
    scenario: the CSV export is unchanged
    given: the same data before and after a portfolio split of one stock
    when: GET /exports/backup.csv
    then: identical bytes (total position)
    test_data:
      input: split vs one portfolio
      expected: equal
```

### T-006 — Web: page-data rename, portfolio scope projection and filter

```yaml
- title: Web page-data rename, portfolio scope projection and filter
- description: >
  Rename features/stock-filters/portfolio.ts readPortfolio/Portfolio to readPageData/PageData
  (no behaviour change). Add Stock.portfolios and the Portfolio types to features/stocks/types
  and a portfolios read (GET /portfolios) to the /concentration and /chains loaders.
  readScope(params, lists, portfolios) accepts portfolio:<id> (unknown = all + the existing
  note); stocksInScope keeps stocks held in the portfolio and replaces holding with that
  portfolio's row (ADR-004); ScopeSelect gets a Portfolios group "<name> (N)"; a status line
  "Figures are for <name> only." on /concentration and /chains. The portfolio filter joins the
  Filters sheet and the address (repeatable portfolio=<id>, '' = not held in any; an unknown id
  is dropped with one note); labels come from the loaded portfolios. StubApi answers
  GET /portfolios. i18n keys in filters, concentration and chains (en, th). A scope or filter
  change sends no request. Covers FR-014, FR-015, FR-020, NFR-002.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Every existing concentration, chains, scope and filter test passes unchanged apart from the rename
- [ ] A scope or filter change on `/concentration` and `/chains` sends no request (request counter in the test)
- [ ] The literal scan passes; Thai screens show no English leak
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1960
    scenario: readScope accepts a portfolio scope
    given: portfolios [Dime id A]
    when: readScope(?scope=portfolio:A), readScope(?scope=portfolio:zzz)
    then: { scope: "portfolio:A", notes: [] }; { scope: "all", notes: [scopeGone] }
    test_data:
      input: [portfolio:A, portfolio:zzz]
      expected: [portfolio:A, all + note]
  - id: TC-U-1961
    scenario: stocksInScope projects the holding
    given: NVDA total { 15, 113.6667 } with portfolios [A { 5, 101 }, B { 10, 120 }]; PTT portfolios [B]
    when: stocksInScope(stocks, "portfolio:A")
    then: [NVDA] with holding { shares "5", averageCost "101.0000", costCurrency USD }
    test_data:
      input: portfolio:A
      expected: [{ ticker: NVDA, holding: { shares: "5" } }]
  - id: TC-U-1962
    scenario: concentration value in a portfolio scope uses that portfolio only
    given: as TC-U-1961, rate 35
    when: render /concentration?scope=portfolio:A&measure=value
    then: NVDA value ฿17,675.00 (5 × 101 × 35); status line "Figures are for Dime only."
    test_data:
      input: scope portfolio:A
      expected: "฿17,675.00"
  - id: TC-U-1963
    scenario: ScopeSelect lists portfolios in a group
    given: portfolios Dime (7 held), SBITO (5 held); lists Tech watch
    when: open the Scope select
    then: options in order All, Held, Favorites, group Portfolios [Dime (7), SBITO (5)], group Lists [Tech watch (12)]
    test_data:
      input: as given
      expected: as then
  - id: TC-U-1964
    scenario: the portfolio filter in the address and the sheet
    given: /stocks?portfolio=A&portfolio=
    when: render
    then: Dime and "Not held in any portfolio" checked; the table shows stocks held in Dime or in no portfolio
    test_data:
      input: "?portfolio=A&portfolio="
      expected: 2 checked
  - id: TC-U-1965
    scenario: an unknown portfolio id in the filter is dropped with a note
    given: /stocks?portfolio=zzz
    when: render
    then: one address note; the address is not rewritten; all stocks shown
    test_data:
      input: "?portfolio=zzz"
      expected: one note
```

### T-007 — Web: Portfolios pages, dialogs and sidebar

```yaml
- title: Web Portfolios pages, dialogs and sidebar
- description: >
  Add features/portfolios per ux-design.md §Portfolios page, §Portfolio dialog, §Move all
  transactions dialog, §Delete portfolio and §Portfolio detail page: portfoliosRoutes(api)
  for /portfolios (loader GET /portfolios + /settings; action create | edit | delete | restore |
  move as JSON payload) and /portfolios/:id (loader /portfolios, /stocks, /lists, /settings;
  crumb = name; unknown id = not found); PortfolioDialog, MovePortfolioDialog,
  DeletePortfolioDialog (Undo toast 5000 ms -> restore), PortfolioMenu (disabled items with
  reasons), PortfolioHoldingsTable (table from sm, stacked below; sort ticker | shares |
  costBasis | weight in sort/dir), portfolios-model.ts (converted totals and portfolioWeights,
  exact BigInt). FocusRequest after every action as specified. Sidebar entry Portfolios after
  Favorites (BriefcaseIcon). New portfolios namespace (en, th; Thai wording via the
  translator-en-th pass). Covers FR-001..FR-004, FR-012, FR-013, FR-019, FR-020, NFR-007,
  NFR-008.
- agent: react-vite-developer
- depends_on: [T-001, T-006]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every new screen state of ux-design.md renders in English and Thai with no English leak (`expectNoEnglish`, user data allowlisted)
- [ ] Each action places focus as specified in ux-design.md §Accessibility — portfolios
- [ ] The literal scan and the HTML-injection static scan cover `features/portfolios/`
- [ ] `/portfolios/:id` renders within 300 ms of its data with 200 held stocks (jsdom, logged; file in `TIMING_FILES`)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1970
    scenario: cards in name order with converted totals
    given: Dime { USD 15230.55 }, SBITO { THB 1620000.00 }, rate 34.5281
    when: render /portfolios
    then: cards Dime, SBITO; Dime "≈ ฿525,881.95"; header total "฿2,145,881.95"
    test_data:
      input: as given
      expected: { dimeThb: "฿525,881.95", total: "฿2,145,881.95" }
  - id: TC-U-1971
    scenario: no rate leaves USD out with a note
    given: rate null
    when: render /portfolios
    then: no "≈" line for Dime; the note "USD not converted: no USD/THB rate." with a settings link
    test_data:
      input: rate null
      expected: note shown
  - id: TC-U-1972
    scenario: create with a taken name shows the field error and an Open link
    given: StubApi POST /portfolios answers 409 portfolio_exists { existingId A, existingName "Dime" }
    when: submit "dime"
    then: Name field error '"Dime" already exists.' and a link to /portfolios/A; dialog stays open
    test_data:
      input: dime
      expected: field error + link
  - id: TC-U-1973
    scenario: Delete is disabled with a reason
    given: Dime has 3 transactions; Solo is the only portfolio of another render
    when: open the menu
    then: Delete… aria-disabled with description "Move its trades out first (Move all transactions…)."; for Solo "You need at least one portfolio."
    test_data:
      input: [Dime, Solo]
      expected: reasons shown
  - id: TC-U-1974
    scenario: delete then Undo
    given: an empty portfolio Empty
    when: Delete… -> confirm -> Undo in the toast
    then: DELETE then POST /portfolios/restore with the snapshot; the card is back; focus on its menu
    test_data:
      input: Empty
      expected: [DELETE, restore]
  - id: TC-U-1975
    scenario: move all transactions
    given: Main (3 trades, 2 stocks), Dime
    when: Move all transactions… -> pick Dime -> Move
    then: POST /portfolios/Main/move { to: Dime }; toast "Moved 3 trades to Dime"; focus on Main's menu
    test_data:
      input: { to: Dime }
      expected: toast + focus
  - id: TC-U-1976
    scenario: detail weights and the no-weight dash
    given: Dime holds NVDA $1,520.00 and PTT ฿3,500.00, rate 35
    when: render /portfolios/Dime
    then: NVDA weight 93.8%, PTT 6.2% (exact, half up); with rate null NVDA weight "—" and the note
    test_data:
      input: rate 35 then null
      expected: ["93.8%", "6.2%"]
  - id: TC-U-1977
    scenario: detail sorts and filters in the browser
    given: Dime with 3 held stocks
    when: click Weight header, type "nv" in search
    then: address ?sort=weight&dir=desc&q=nv; no request sent
    test_data:
      input: clicks
      expected: no request
  - id: TC-U-1978
    scenario: sidebar entry
    given: the app shell
    when: on /portfolios/A
    then: the Portfolios item is aria-current="page", placed after Favorites
    test_data:
      input: /portfolios/A
      expected: active
```

### T-008 — Web: stock page breakdown and portfolio in the trade forms

```yaml
- title: Web stock page breakdown and portfolio in the trade forms
- description: >
  Per ux-design.md §Stock page and §Transaction dialog and First buy card: PositionCard shows a
  By portfolio breakdown (only with entries in 2+ portfolios, sold-out rows kept, names link to
  /portfolios/:id); the Transactions section gets a Portfolio column (a line in stacked rows)
  and a "Show trades from" Select (2+ portfolios only, component state, no request);
  TransactionDialog and FirstBuyCard get a Portfolio select after Type (default: latest
  entry's portfolio, else the first portfolio; "Main (new)" with its description when the
  investor has none, sending no portfolioId); the local negative check and the preview run per
  portfolio (positionsOf, firstNegativeByPortfolio); negative_position with portfolioId reads
  "Not enough shares in <portfolio> on <date>." on Shares; 404 on portfolioId reads "This
  portfolio no longer exists.". The stock detail loader reads GET /portfolios unawaited with the
  transactions. Update the existing transactions and first-buy tests to the new contract
  without changing their ids. Covers FR-005, FR-006, FR-007, FR-008, FR-016, FR-020, NFR-007.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Every existing `features/transactions` and `first-buy-form` test passes with its id unchanged
- [ ] The dialog's tab order is Type, Portfolio, Date, Time, Shares, Price, Fee, Note, Cancel, Save
- [ ] Thai renders of the breakdown, picker and dialog show no English leak
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1980
    scenario: breakdown appears only with 2+ portfolios
    given: S1 positions [Dime 15, SBITO 10, Main sold out]; S2 positions [Dime 5]
    when: render each stock page
    then: S1 shows "By portfolio" with Dime, SBITO, Main "Sold out"; S2 shows no breakdown
    test_data:
      input: [S1, S2]
      expected: [3 rows, none]
  - id: TC-U-1981
    scenario: the picker narrows the list without a request
    given: S1 with 4 trades in Dime and 2 in SBITO
    when: pick SBITO in "Show trades from"
    then: 2 rows; heading "Transactions · 2 of 6"; no request
    test_data:
      input: SBITO
      expected: 2 rows
  - id: TC-U-1982
    scenario: dialog default portfolio
    given: S1 whose newest trade is in SBITO; S3 with no trades and portfolios [Aom, Dime]
    when: open Add trade on each
    then: SBITO preselected; Aom preselected
    test_data:
      input: [S1, S3]
      expected: [SBITO, Aom]
  - id: TC-U-1983
    scenario: no portfolio yet
    given: GET /portfolios = []
    when: open Add trade and save
    then: the select shows "Main (new)" with its description; the request body has no portfolioId
    test_data:
      input: empty portfolios
      expected: body without portfolioId
  - id: TC-U-1984
    scenario: local per-portfolio negative check
    given: Dime holds 10, SBITO holds 0
    when: Sell 5 with portfolio SBITO dated after both
    then: Shares error "Not enough shares in SBITO on <date>." before any request
    test_data:
      input: { sell: 5, portfolio: SBITO }
      expected: field error, no request
  - id: TC-U-1985
    scenario: preview names the portfolio
    given: Dime holds 15 @ 101.3333
    when: Sell 5 in Dime
    then: preview "After this sell in Dime: 10 shares · avg $101.3333"
    test_data:
      input: { sell: 5, portfolio: Dime }
      expected: preview text
  - id: TC-U-1986
    scenario: first-buy card sends portfolioId
    given: portfolios [Dime]
    when: Add stock with a first buy in Dime
    then: POST /stocks body firstBuy.portfolioId = Dime's id
    test_data:
      input: Dime
      expected: portfolioId set
```

### T-009 — Design test cases — portfolios

```yaml
- title: Design test cases — portfolios
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 1900 range
  (TC-A-19xx API, TC-C-19xx component, TC-E-19xx E2E), after the TC-U ids used above. Must
  cover every FR and NFR; per-portfolio position arithmetic and the total by decision table
  (split, sell in one, sold out in one, move, merge); the per-portfolio negative rule for add,
  edit (portfolio change, date move) and delete; the portfolio lifecycle by state transition
  (none, Main implicit, several, empty, deleted, restored, limit); move-all atomicity and
  concurrency (delete vs add, two creates of one name); the migration with every figure
  unchanged (FR-018); scope projection figures on /concentration and /chains; the filter;
  two-user isolation; log privacy (NFR-004); the backup v7 shape; 360 px, keyboard-only and
  Thai paths; contrast points left to E2E. Save as docs/features/portfolios/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-020 and NFR-001 to NFR-009 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-010 — Automate tests — portfolios

```yaml
- title: Automate tests — portfolios
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-009 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation. E2E specs are e2e/pf-*.spec.ts
  (pf-portfolios, pf-trades, pf-scope, pf-migration, pf-privacy, pf-a11y, pf-responsive,
  pf-keyboard, pf-perf in FINAL_SPECS) with e2e/lib/pf.ts (seedPfA, locators; apiAs gains
  portfolios, addPortfolio, patchPortfolio, deletePortfolio, restorePortfolio, movePortfolio,
  and addTransaction defaults portfolioId to the user's first portfolio) and PF_STATES in four
  variants (light, dark, Thai light, Thai dark); fresh: true for states that write. Add
  e2e/quick-map.json entries for apps/web/src/features/portfolios/ and
  apps/api/src/modules/portfolios/. Add pnpm test:report:pf (scripts/portfolios-report.mjs),
  write docs/features/portfolios/v1.0/test-report.md, and update CLAUDE.md (module, tables,
  routes, backup version, web folder, commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007, T-008, T-009]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-009 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 95 % lines for `packages/domain`, 85 % for `apps/api/src/modules/{portfolios,transactions,stocks,exports}` and 70 % for `apps/web/src/features`
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes** — Report "T-010 done" with the full test report when all TCs pass. Any contrast or focus
failure found here goes back to the web task that owns it as a fix.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
