---
version: 1.0
status: active
date: 2026-12-05
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Stock Shares (transaction log)

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`: develop
the task (using `pnpm test:quick` along the way), run the full **Investhesis gate** from
`CLAUDE.md`, commit, and move the task to `review`. The gate commands are `pnpm db:start && pnpm db:reset`,
`pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Test ids.** This slice uses the 1600 range:

- `TC-U-16xx` for the task contracts below;
- `TC-A-16xx`, `TC-C-16xx` and `TC-E-16xx` from
  [T-008](#t-008--design-test-cases--stock-shares).

Every test title starts with its id.

**Removed behaviour.** This slice retires the Holding card, the Holding dialog and the amount
fields of `PATCH /stocks` `holding`. Their tests in Holdings v1.0 (`holding-*.test.tsx`,
`stocks.holdings.test.ts`, `hc-holdings.spec.ts`) are rewritten to the new path in the task that
removes the behaviour, never just deleted. Each retired TC id is listed in this slice's test
report together with the id that replaces it.

## Summary

- **Total tasks:** 9, of which 7 are engineering, 1 is test design and 1 is test automation.
- **Estimated effort:** about 9 days of agent work (S ≈ 0.4 day, M ≈ 0.75 day, L ≈ 1.5 days).
  That is about 5 days elapsed, with the API lane (T-002 → T-003 → T-004) and the web lane
  (T-005 → T-006 → T-007) running in parallel after T-001.
- **Critical path:** [T-001](#t-001--domain-transaction-schemas-position-calculator-and-backup-v5)
  → [T-005](#t-005--position-card-and-transactions-section-on-the-stock-page)
  → [T-006](#t-006--transaction-dialog-delete-and-undo)
  → [T-009](#t-009--automate-tests--stock-shares).

## Tasks

### T-001 — Domain: transaction schemas, position calculator and backup v5

```yaml
- title: Domain transaction schemas, position calculator and backup v5
- description: >
  In packages/domain add rational.ts (exact BigInt fractions reduced by gcd, roundHalfUp(scale)
  to a decimal string) and share-transactions.ts per design.md §Shared vocabulary and rules:
  TRANSACTION_TYPES, the strict schema factories transactionInput({ today }) and
  transactionPatch({ today }) (decimal strings ^\d{1,14}(\.\d{1,4})?$, shares > 0, price and
  fee >= 0, time HH:mm or null, note CRLF-normalised, trimmed, 1..500 code points, empty = null,
  date real and not after today, numbers and unknown keys rejected), orderTransactions,
  positionOf (weighted average with buy fees, sells at the current average, reset at 0, min/max
  buy price over the whole log), firstNegative, logCurrency, holdingOfPosition,
  MAX_TRANSACTIONS_PER_STOCK = 1000, the Transaction and Position types, and the messages in
  messages.ts. Add BackupV5 (BackupV4 + transactions, formatVersion 5) in export.ts and point
  Backup at it. Export everything from index.ts. The code must stay erasable TypeScript.
  Covers FR-001, FR-003, FR-004, FR-005, FR-006, FR-013, NFR-005.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `positionOf` never uses a JavaScript number for an amount (a static test greps the file for `Number(`, `parseFloat` and `toFixed`)
- [ ] A property test (fast random logs, a fixed seed, 500 runs) matches `positionOf` to a slow reference implementation written separately in the test
- [ ] A position over 1,000 entries computes in under 50 ms on the test machine (logged)
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1600
    scenario: a valid buy parses
    given: today = 2026-12-05
    when: transactionInput({ today }).parse a full buy
    then: the parsed entry has the same strings, note trimmed, time kept
    test_data:
      input: { type: buy, date: "2026-12-05", time: "09:30", shares: "10", price: "110.5", fee: "1.25", currency: USD, note: "  dip  " }
      expected: { type: buy, date: "2026-12-05", time: "09:30", shares: "10", price: "110.5", fee: "1.25", currency: USD, note: "dip" }
  - id: TC-U-1601
    scenario: field boundaries are refused
    given: today = 2026-12-05
    when: parse each invalid body
    then: one issue on the named path
    test_data:
      input: [{ shares: "0" }, { shares: "1.00001" }, { price: "-1" }, { price: 110 }, { date: "2026-12-06" }, { date: "2026-02-30" }, { time: "24:00" }, { note: "a×501" }, { extra: 1 }]
      expected: [shares, shares, price, price, date, date, time, note, extra]
  - id: TC-U-1602
    scenario: empty optional text means none
    given: a buy with note "   " and fee absent
    when: parse
    then: note is null and fee is null
    test_data:
      input: { note: "   " }
      expected: { note: null, fee: null }
  - id: TC-U-1603
    scenario: chronological order
    given: entries B(2026-03-01 10:00, seq 3), A(2026-03-01 untimed, seq 5), C(2026-02-01, seq 9), D(2026-03-01 10:00, seq 1)
    when: orderTransactions
    then: C, A, D, B
    test_data:
      input: [B, A, C, D]
      expected: [C, A, D, B]
  - id: TC-U-1604
    scenario: weighted average with fees
    given: buy 10 @ 100 fee 10; buy 10 @ 120 fee 0
    when: positionOf
    then: shares 20, average 110.5000, basis 2210.00, min 100, max 120, count 2
    test_data:
      input: [{ buy, 10, 100, fee 10 }, { buy, 10, 120 }]
      expected: { shares: "20", averageCost: "110.5000", costBasis: "2210.00", minBuyPrice: "100", maxBuyPrice: "120", count: 2, soldOut: false }
  - id: TC-U-1605
    scenario: a sell keeps the average
    given: buy 10 @ 100; buy 20 @ 130; sell 15 @ 200 fee 5
    when: positionOf
    then: shares 15, average 120.0000, basis 1800.00
    test_data:
      input: [{ buy, 10, 100 }, { buy, 20, 130 }, { sell, 15, 200, fee 5 }]
      expected: { shares: "15", averageCost: "120.0000", costBasis: "1800.00" }
  - id: TC-U-1606
    scenario: a non-terminating average stays exact until output
    given: buy 3 @ 10; buy 3 @ 10 fee 1; sell 1 @ 0; sell 1 @ 0; buy 1 @ 0
    when: positionOf
    then: average rounded half up only at output
    test_data:
      input: [{ buy, 3, 10 }, { buy, 3, 10, fee 1 }, { sell, 1, 0 }, { sell, 1, 0 }, { buy, 1, 0 }]
      expected: { shares: "5", averageCost: "8.1333", costBasis: "40.67" }
  - id: TC-U-1607
    scenario: selling out resets, history keeps min and max
    given: buy 10 @ 50; sell 10 @ 60; buy 5 @ 80
    when: positionOf of the first two, then of all three
    then: first sold out with null average; then average 80 while min stays 50 (OQ-1)
    test_data:
      input: [[{ buy, 10, 50 }, { sell, 10, 60 }], [{ buy, 10, 50 }, { sell, 10, 60 }, { buy, 5, 80 }]]
      expected: [{ shares: "0", averageCost: null, soldOut: true, minBuyPrice: "50" }, { shares: "5", averageCost: "80.0000", minBuyPrice: "50", maxBuyPrice: "80" }]
  - id: TC-U-1608
    scenario: firstNegative names the date
    given: buy 10 on 2026-01-10; sell 15 on 2026-02-01; buy 20 on 2026-03-01
    when: firstNegative
    then: "2026-02-01"; with the sell moved to 2026-03-02 it is null
    test_data:
      input: log above
      expected: "2026-02-01"
  - id: TC-U-1609
    scenario: an empty log
    given: []
    when: positionOf, logCurrency, holdingOfPosition
    then: zero position with nulls, currency null, holding null
    test_data:
      input: []
      expected: { position: { shares: "0", count: 0, averageCost: null, minBuyPrice: null, soldOut: false }, currency: null, holding: null }
  - id: TC-U-1610
    scenario: holdingOfPosition feeds the cache
    given: the position of TC-U-1604 in USD
    when: holdingOfPosition
    then: the v1.0 holding shape
    test_data:
      input: TC-U-1604 position
      expected: { shares: "20", averageCost: "110.5000", costCurrency: USD }
  - id: TC-U-1611
    scenario: an opening buy reproduces the old holding exactly
    given: old holding shares 120.5, averageCost 33.1234
    when: positionOf([buy 120.5 @ 33.1234, no fee])
    then: averageCost "33.1234", so shares × averageCost equals the v1.0 value at cost
    test_data:
      input: { shares: "120.5", price: "33.1234" }
      expected: { averageCost: "33.1234" }
  - id: TC-U-1612
    scenario: BackupV5 accepts transactions and rejects unknown keys
    given: a v4 backup plus transactions
    when: BackupV5.parse
    then: passes with formatVersion 5; an extra key in a transaction fails with its path
    test_data:
      input: { formatVersion: 5, transactions: [{ id, stockId, type: buy, …, openingBalance: true }] }
      expected: ok; { …, bogus: 1 } → path transactions.0.bogus
```

**Notes** — The `today` bound comes from `latestThesisDate(now)`, as in theses. The domain never
reads the clock. `rational.ts` is internal: do not export it from `index.ts`.

### T-002 — Database: share_transactions table and the holdings migration

```yaml
- title: Add app.share_transactions and migrate v1.0 holdings to opening buys
- description: >
  One Supabase CLI migration supabase/migrations/20261206000000_share_transactions.sql exactly as
  design.md §Data Model: the table with its checks, seq identity, the ordering index, composite FK
  (stock_id, user_id) → app.stocks on delete cascade, unique (id, user_id), RLS on and no policy;
  then the idempotent insert of one opening buy per held stock with both amounts. Hand-written
  Drizzle typing apps/api/src/db/schema/transactions.ts (numeric, date and time as strings),
  exported from the schema index and covered by schema.drift.test.ts. Add
  scripts/shares-integration.test.ts (runs in pnpm test:supabase): RLS, Data API refusal for
  anon and authenticated, and the migration on populated data (a seeded v1.0 holdings set, the
  concentration figures before and after equal, a second run inserting nothing). Covers FR-012,
  NFR-003.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration on a fresh stack
- [ ] `schema.drift.test.ts` passes with `app.share_transactions` included
- [ ] `scripts/shares-integration.test.ts` passes under `pnpm test:supabase`
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1620
    scenario: entries go with their stock
    given: user U, stock S with 3 entries
    when: delete S
    then: no entry of S remains
    test_data:
      input: { entries: 3 }
      expected: { remaining: 0 }
  - id: TC-U-1621
    scenario: an entry cannot point at another user's stock
    given: U's stock S; user V
    when: insert (stock_id S, user_id V)
    then: foreign key violation
    test_data:
      input: { stock_id: S, user_id: V }
      expected: 23503
  - id: TC-U-1622
    scenario: checks guard the fields
    given: U's stock S
    when: insert type "hold"; shares 0; price -1; fee -1; currency "EUR"; note ""; note of 501 chars
    then: each is a check violation
    test_data:
      input: [type hold, shares 0, price -1, fee -1, currency EUR, note "", note a×501]
      expected: [23514, 23514, 23514, 23514, 23514, 23514, 23514]
  - id: TC-U-1623
    scenario: values come back as strings
    given: an entry with date 2024-02-29, time 09:05, price 110.5
    when: read through Drizzle
    then: tradeDate "2024-02-29", tradeTime "09:05:00" (API trims to HH:mm), price "110.5000"
    test_data:
      input: { trade_date: "2024-02-29", trade_time: "09:05", price: "110.5" }
      expected: { tradeDate: "2024-02-29", tradeTime: "09:05:00", price: "110.5000" }
  - id: TC-U-1624
    scenario: migration converts held stocks with amounts only
    given: three stocks held as (10, 100, USD), (null, null, THB), and not held
    when: run the migration body twice
    then: exactly one opening buy (10 @ 100 USD, untimed, opening_balance true); the unknown-amount holding row untouched; nothing for the third
    test_data:
      input: { h1: [10, 100, USD], h2: [null, null, THB], h3: none }
      expected: { transactions: 1, openingBalance: true, h2Row: unchanged }
```

**Notes** — Constraint tests go in `apps/api/src/db/share-transactions.constraints.test.ts`, with
random user ids per file. TC-U-1624 runs in `scripts/shares-integration.test.ts`, because it needs
the migration applied to seeded data.

### T-003 — Transactions API module

```yaml
- title: Transactions API with position cache sync
- description: >
  apps/api/src/modules/transactions per design.md §API Contracts: GET, POST, PATCH, DELETE and
  POST restore under /stocks/{stockId}/transactions (routes → service → repository, as theses).
  Every write runs in one db.transaction: lock the stock row FOR UPDATE (user-scoped, 404 if not
  owned), read the log, build the next log, check logCurrency (409 currency_mismatch with
  extensions.currency), firstNegative (409 negative_position with extensions.date), the 1,000
  limit (409 transaction_limit with extensions.limit), then write the entry and call
  syncHolding(tx, userId, stockId, nextLog), which upserts or deletes the app.holdings row from
  holdingOfPosition (and leaves a held-unknown row alone only while the log is empty). Bodies
  are validated in the service with transactionInput({ today: latestThesisDate(deps.now()) }).
  PATCH merges, re-parses and writes only on a real change. DELETE answers { snapshot, position };
  restore keeps id and seq (409 transaction_exists). Responses trim time to HH:mm. Add
  AppDeps.transactionsRepo as the fault seam, SECRET_KEYS price, fee, firstBuy and transaction in
  lib/logger.ts, OpenAPI schemas, and src/modules/transactions/ at 85 % in the coverage config.
  Covers FR-001..FR-008, FR-015, NFR-001, NFR-003, NFR-004.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The holdings row equals `holdingOfPosition(positionOf(log))` after every successful write, checked in TC-U-1638 over 200 random operations
- [ ] Every error answer is RFC 7807 with `requestId`, and no amount appears in `detail`
- [ ] A log sentinel test proves no price, fee, share count or note reaches a log line
- [ ] p95 of POST, PATCH and DELETE on a stock with 1,000 entries is under 500 ms, logged in `transactions.timing.test.ts` (quiet pass)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1630
    scenario: add a buy and read the position
    given: U's USD stock S with no holding
    when: POST /stocks/S/transactions { buy, 2026-01-10, shares 10, price 100, fee 10 }
    then: 201; position shares 10, averageCost 101.0000; GET /stocks/S holding { "10.0000", "101.0000", USD }
    test_data:
      input: { type: buy, date: "2026-01-10", shares: "10", price: "100", fee: "10" }
      expected: { status: 201, holding: { shares: "10.0000", averageCost: "101.0000", costCurrency: USD } }
  - id: TC-U-1631
    scenario: currency defaults and then locks
    given: S (THB stock) with no entries
    when: POST without currency; then POST with currency USD
    then: first is THB; second is 409 currency_mismatch with extensions.currency THB
    test_data:
      input: [{ no currency }, { currency: USD }]
      expected: [{ currency: THB }, { status: 409, code: currency_mismatch, currency: THB }]
  - id: TC-U-1632
    scenario: an oversell is refused with the date
    given: S with buy 10 on 2026-01-10
    when: POST sell 15 on 2026-02-01
    then: 409 negative_position, extensions.date 2026-02-01; log unchanged
    test_data:
      input: { type: sell, date: "2026-02-01", shares: "15" }
      expected: { status: 409, code: negative_position, date: "2026-02-01", count: 1 }
  - id: TC-U-1633
    scenario: deleting a buy a later sell needs is refused
    given: S with buy 10 (B1, 2026-01-10) and sell 5 (2026-02-01)
    when: DELETE B1
    then: 409 negative_position, date 2026-02-01
    test_data:
      input: { delete: B1 }
      expected: { status: 409, code: negative_position, date: "2026-02-01" }
  - id: TC-U-1634
    scenario: selling out removes the cache row; deleting the last entry too
    given: S with buy 10
    when: POST sell 10; then DELETE both entries (sell first)
    then: after the sell holding null; after deletes holding null and GET lists 0
    test_data:
      input: [{ sell, 10 }]
      expected: { holding: null, position: { shares: "0", soldOut: true } }
  - id: TC-U-1635
    scenario: PATCH with no change writes nothing
    given: entry E with updatedAt T
    when: PATCH E with its own values
    then: 200 and updatedAt still T
    test_data:
      input: { shares: same }
      expected: { updatedAt: T }
  - id: TC-U-1636
    scenario: delete then restore puts the entry back in place
    given: S with three untimed buys on one day (seq 1, 2, 3)
    when: DELETE the middle one; POST restore { entry: snapshot }
    then: 201; GET order is the same as before; restoring again is 409 transaction_exists
    test_data:
      input: { delete: seq 2 }
      expected: { order: [3, 2, 1], second: 409 }
  - id: TC-U-1637
    scenario: another user's stock or entry is 404
    given: user V's stock SV with entry EV
    when: U calls GET, POST, PATCH, DELETE on SV and EV
    then: every call 404 not_found; V's data unchanged
    test_data:
      input: [GET SV, POST SV, PATCH EV, DELETE EV]
      expected: [404, 404, 404, 404]
  - id: TC-U-1638
    scenario: the cache matches the log after random writes
    given: a seeded random sequence of 200 add, edit and delete calls on S (refusals allowed)
    when: after each call, read holdings and the log
    then: holding equals holdingOfPosition(positionOf(log)) every time
    test_data:
      input: { seed: 1600, ops: 200 }
      expected: { mismatches: 0 }
  - id: TC-U-1639
    scenario: concurrent sells cannot both pass
    given: S with buy 10
    when: two POST sell 10 sent at once
    then: one 201 and one 409 negative_position; shares 0
    test_data:
      input: { concurrent: 2, sell: "10" }
      expected: { statuses: [201, 409], shares: "0" }
  - id: TC-U-1640
    scenario: the limit
    given: S with 1,000 entries
    when: POST one more
    then: 409 transaction_limit, extensions.limit 1000
    test_data:
      input: { existing: 1000 }
      expected: { status: 409, code: transaction_limit, limit: 1000 }
  - id: TC-U-1641
    scenario: a fault rolls back the whole write
    given: transactionsRepo.syncHolding throws after the insert
    when: POST a buy
    then: 500; no entry and no holdings change
    test_data:
      input: { fault: syncHolding }
      expected: { status: 500, entries: 0, holding: unchanged }
  - id: TC-U-1642
    scenario: the date bound follows the clock
    given: deps.now = 2026-12-05T11:00:00Z
    when: POST a buy dated 2026-12-06 (Bangkok today), then one dated 2026-12-07
    then: first 201, second 400 on path date
    test_data:
      input: ["2026-12-06", "2026-12-07"]
      expected: [201, 400]
```

**Notes:**

- Take the stock row lock after any advisory lock (`lockChains`, then `lockRelations`), as
  design ADR-005 says.
- `syncHolding` is the only function that writes `app.holdings` amounts; T-004 fences it.

### T-004 — Stocks write path, backup v5 and the holdings fence

```yaml
- title: POST /stocks firstBuy, PATCH holding restricted, backup v5
- description: >
  modules/stocks: POST /stocks takes optional firstBuy (a buy validated with transactionInput,
  type must be buy; with holding → 400 on path firstBuy) and writes it through
  transactions.service inside the stock's transaction (stock, lists, chains, entry, holdings row
  all-or-nothing); holding now accepts only {} on POST. PATCH /stocks/{id} holding accepts {} and
  null only, and only while the stock has no transactions (409 has_transactions otherwise); any
  amount key is 400 validation_failed. Remove upsertHolding with amounts from the stocks service
  (the cache is written only by syncHolding). modules/exports: buildBackup reads all transactions
  in its repeatable-read transaction and writes BackupV5; the CSV stays the same. Add an oxlint
  no-restricted-imports rule so that only modules/transactions and modules/stocks import the
  holdings write functions. Rewrite stocks.holdings.test.ts to the new contract; keep each old
  TC id mapped in a comment to its replacement. Covers FR-007, FR-010 (API), FR-013, NFR-008.
- agent: software-engineer-backend
- depends_on: [T-003]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `GET /stocks` and `GET /stocks/{id}` responses are byte-identical in shape to v1.0 for held, held-unknown and not-held stocks (a snapshot test)
- [ ] The backup round-trips through `BackupV5.parse` and includes the opening-balance flag
- [ ] `pnpm lint` fails when a file outside the allowed folders imports the holdings write functions (proved with a fixture)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1650
    scenario: create a stock with a first buy
    given: U, a new US stock body
    when: POST /stocks { …, firstBuy: { type: buy, date: "2026-11-01", shares: "5", price: "200" } }
    then: 201; holding { "5.0000", "200.0000", USD }; GET transactions lists 1
    test_data:
      input: { firstBuy: { shares: "5", price: "200" } }
      expected: { status: 201, holding: { shares: "5.0000", averageCost: "200.0000", costCurrency: USD }, count: 1 }
  - id: TC-U-1651
    scenario: a bad first buy creates nothing
    given: U
    when: POST /stocks with firstBuy { shares: "0" }
    then: 400 on path firstBuy.shares; no stock saved
    test_data:
      input: { firstBuy: { shares: "0" } }
      expected: { status: 400, path: firstBuy.shares, stocks: 0 }
  - id: TC-U-1652
    scenario: firstBuy and holding together, or firstBuy as a sell
    given: U
    when: POST with both; POST with firstBuy.type sell
    then: 400 path firstBuy; 400 path firstBuy.type
    test_data:
      input: [{ holding: {}, firstBuy: {…} }, { firstBuy: { type: sell } }]
      expected: [firstBuy, firstBuy.type]
  - id: TC-U-1653
    scenario: held-unknown mark only with an empty log
    given: S1 with no entries; S2 with one buy
    when: PATCH S1 holding {} then null; PATCH S2 holding {}
    then: S1 held-unknown then not held; S2 409 has_transactions
    test_data:
      input: [{ S1: {} }, { S1: null }, { S2: {} }]
      expected: [{ holding: { shares: null, averageCost: null } }, { holding: null }, { status: 409, code: has_transactions }]
  - id: TC-U-1654
    scenario: amounts are no longer accepted on PATCH
    given: S1 with no entries
    when: PATCH holding { shares: "10", averageCost: "5" }
    then: 400 validation_failed on path holding.shares
    test_data:
      input: { holding: { shares: "10", averageCost: "5" } }
      expected: { status: 400, path: holding.shares }
  - id: TC-U-1655
    scenario: backup v5 carries the log
    given: U with S (2 entries, one opening balance)
    when: GET /exports/backup.json
    then: formatVersion 5; transactions has 2 rows for S in chronological order; no user id anywhere
    test_data:
      input: { entries: 2 }
      expected: { formatVersion: 5, transactions: 2, userId: absent }
  - id: TC-U-1656
    scenario: CSV export keeps the derived columns
    given: S with buys 10 @ 100 and 10 @ 120
    when: GET /exports/backup.csv
    then: S's row has held yes, shares 20.0000, average_cost 110.0000, cost_currency USD (as stored, like v1.0); still 24 columns
    test_data:
      input: TC-U-1604 log without fees
      expected: { held: "yes", shares: "20.0000", average_cost: "110.0000", columns: 24 }
```

**Notes** — Deleting a stock already cascades to its entries and its holdings row; T-003's
module needs no hook for it.

### T-005 — Position card and Transactions section on the stock page

```yaml
- title: Position card and Transactions section on the stock page
- description: >
  Implement per ux-design.md §Position card, §Transactions section and
  §Spec: Stock page: Position card and Transactions section. New folder
  apps/web/src/features/transactions/ with types, TransactionsPanel (owns state, provided by
  context so the two Position copies share it), PositionCard, TransactionsSection (table from
  sm, stacked rows below), skeleton and load-error with Retry. createStockDetailLoader returns
  transactions: api.get('/stocks/:id/transactions') unawaited (Suspense + Await keyed per read;
  the last resolved list stays while a re-read is pending). The page layout moves to Position at
  the top of the right column on lg and after Classification below lg, with Transactions under
  Classification. Mark and clear held-unknown via a set-held-unknown intent on the stock detail
  action (PATCH /stocks/:id holding {} / null). Add the shares namespace (en, th) with typed
  keys; format with lib/number-format.ts and formatDay. HoldingCard stays mounted nowhere: delete
  it in T-007. Read-only in this task: the Add trade and row menus open nothing yet (T-006 wires
  them), and stay disabled with aria-disabled. Covers FR-005, FR-007, FR-008, FR-014, NFR-006,
  NFR-007.
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] A transactions read failure shows the section's error with Retry and never reaches `RouteError`
- [ ] At 360 px wide (jsdom media stub) the trades show as stacked rows, and at 640 px and up as a table
- [ ] The Position figures equal the domain `positionOf` of the loaded log (no web-side maths)
- [ ] The literal scan passes, and the Thai rendering has no English leaks (`expectNoEnglish`)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1660
    scenario: figures render with the money pattern
    given: StubApi answers the TC-U-1604 log (USD)
    when: render /stocks/S
    then: Position shows Shares 20, Average cost $110.5000, Cost basis $2,210.00, Lowest buy $100, Highest buy $120, "2 trades"
    test_data:
      input: TC-U-1604 log
      expected: ["20", "$110.5000", "$2,210.00", "$100", "$120", "2 trades"]
  - id: TC-U-1661
    scenario: sold out, held-unknown and not-held states
    given: three stocks: sold-out log; no log with holding {}; no log, holding null
    when: render each page
    then: "Sold out" alert with min/max; "Held · amount not recorded" with Clear held mark; "Not held." with Mark as held, no amount
    test_data:
      input: [soldOut, heldUnknown, notHeld]
      expected: ["Sold out", "Clear held mark", "Mark as held, no amount"]
  - id: TC-U-1662
    scenario: newest-first list with labels
    given: an opening-balance buy (2026-12-01), a buy 2026-08-08, a sell 2026-11-02 14:30
    when: render the section
    then: rows newest first (opening, sell, buy); the sell shows "2 Nov 2026 · 14:30"; the opening row has the Opening balance badge
    test_data:
      input: 3 entries
      expected: { order: [opening, sell, buy], time: "2 Nov 2026 · 14:30" }
  - id: TC-U-1663
    scenario: load failure stays in the section
    given: GET /stocks/S/transactions rejects 500
    when: render, then click Retry after the stub answers
    then: the alert shows, the rest of the page renders, Retry loads the list
    test_data:
      input: { first: 500, second: 200 }
      expected: { alert: true, afterRetry: list }
  - id: TC-U-1664
    scenario: mark held-unknown
    given: a stock with no log, not held
    when: click Mark as held, no amount
    then: PATCH /stocks/S { holding: {} } sent once; the card shows the held-unknown state after the re-read
    test_data:
      input: click
      expected: { request: { holding: {} } }
  - id: TC-U-1665
    scenario: Thai wording
    given: the TC-U-1604 log
    when: renderInThai
    then: no English leaks; the badges read ซื้อ and ขาย; digits stay Arabic
    test_data:
      input: th
      expected: { englishLeaks: [] }
```

**Notes** — `StubApi` needs a `GET /stocks/:id/transactions` answer, and `emptyApi()` gets an
empty log. The Holding card's tests move in T-007.

### T-006 — Transaction dialog, delete and undo

```yaml
- title: Add, edit and delete trades with preview and Undo
- description: >
  Implement per ux-design.md §Transaction dialog, §Delete transaction and their Spec sections.
  TransactionDialog (add and edit; Buy/Sell radios, date with max today, time, shares, price and
  fee with currency addon, currency radios only while the stock has no other entry, note with
  counter, live preview from domain positionOf of the loaded log plus the draft, client-side
  firstNegative check naming the date). transaction-form-model.ts: checkValues
  (transactionInput({ today: local date })), createBody, patchBody (only changed fields, null
  clears). transaction-actions.ts on the stock detail action: add-transaction, edit-transaction,
  delete-transaction, restore-transaction with the JSON in the payload form field; 409
  negative_position on the shares field (or the delete dialog alert), currency_mismatch on the
  currency field, transaction_limit as a form alert; 404 as "This trade or stock no longer
  exists." TransactionDeleteDialog with SOLID_DESTRUCTIVE_LIGHT; the delete toast with Undo for
  5000 ms submits restore with the snapshot. Focus per ux-design.md (saved row's menu by
  data-transaction-menu, neighbour after delete, heading when empty). Add trade becomes
  aria-disabled at 1,000 with the limit note. Covers FR-001, FR-002, FR-004, FR-006, FR-015,
  NFR-006.
- agent: react-vite-developer
- depends_on: [T-005]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The dialog sends JSON with decimal strings only, and never a number
- [ ] Every 409 code of design.md is shown at the field or in the alert that ux-design.md names
- [ ] Focus lands where ux-design.md says after add, edit, delete, Undo and Cancel, including under React StrictMode
- [ ] Every spinner has `motion-reduce:animate-none`
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1670
    scenario: add a buy with the preview
    given: a log with buy 10 @ 100 (USD)
    when: open Add trade, type shares 10, price 120
    then: the preview reads "After this trade: 20 shares · average $110.0000"; Save posts { type: buy, shares: "10", price: "120", currency: USD, date: today }; toast "Buy added"; focus on the new row's menu
    test_data:
      input: { shares: "10", price: "120" }
      expected: { preview: "20 shares · average $110.0000", toast: "Buy added" }
  - id: TC-U-1671
    scenario: an oversell is caught before sending
    given: a log with buy 10 on 2026-01-10
    when: add a sell of 15 dated 2026-02-01
    then: no request; shares field error names 2 Feb 2026; focus moves to Shares
    test_data:
      input: { type: sell, shares: "15", date: "2026-02-01" }
      expected: { requests: 0, error: "Only 10 shares are held on 2 Feb 2026" }
  - id: TC-U-1672
    scenario: a 409 from the server lands on the field
    given: the stub answers 409 negative_position date 2026-03-01 (a race the client could not see)
    when: save a sell
    then: the dialog stays open with the error on Shares naming 1 Mar 2026
    test_data:
      input: { response: { status: 409, code: negative_position, date: "2026-03-01" } }
      expected: { open: true, error: "1 Mar 2026" }
  - id: TC-U-1673
    scenario: currency locks after the first trade
    given: a log with one THB buy
    when: open Add trade
    then: no currency radios; text "THB" with the hint "Set by this stock's first trade."
    test_data:
      input: 1 THB entry
      expected: { radios: 0, hint: true }
  - id: TC-U-1674
    scenario: edit sends only changed fields
    given: entry E { shares "10", fee "1.5", note "dip" }
    when: edit: change shares to 12, clear the fee
    then: PATCH body { shares: "12", fee: null }; with no change the toast "No changes to save" and no request
    test_data:
      input: { shares: "12", fee: "" }
      expected: { body: { shares: "12", fee: null } }
  - id: TC-U-1675
    scenario: delete with Undo
    given: three entries; DELETE answers the snapshot
    when: delete the middle one, then click Undo within 5 s
    then: restore-transaction submitted with the snapshot; the row is back in place; focus during the toast is on the neighbour's menu
    test_data:
      input: { delete: middle, undo: true }
      expected: { restoreBody: { entry: snapshot } }
  - id: TC-U-1676
    scenario: delete refused
    given: DELETE answers 409 negative_position date 2026-02-01
    when: confirm Delete
    then: the alert dialog stays open with "A later sell on 1 Feb 2026 needs these shares." and Delete aria-disabled
    test_data:
      input: { status: 409, date: "2026-02-01" }
      expected: { alertText: "1 Feb 2026", deleteDisabled: true }
  - id: TC-U-1677
    scenario: the limit
    given: a log of 1,000 entries (count in the position)
    when: render
    then: Add trade aria-disabled; note "A stock can hold up to 1,000 trades."
    test_data:
      input: { count: 1000 }
      expected: { ariaDisabled: true }
```

**Notes** — Radix radios need focus first and then Space in keyboard tests (see `CLAUDE.md`,
Relations). Derive the dialog's step and problem from the fetcher's answer on each render, not
from state set during render: the chains `ChainDialog` lesson under StrictMode.

### T-007 — First buy in the Add stock form; retire the Holding card

```yaml
- title: First buy card in StockForm and removal of the Holding card and dialog
- description: >
  Implement per ux-design.md §First buy card and §Spec: First buy card. StockForm create mode
  replaces the Holding card with FirstBuyCard (checkbox, then the mode radios I know the trade /
  Amount not recorded, then the buy fields without Type); createBody sends firstBuy or
  holding: {} or neither; server errors firstBuy.* map to the fields. Edit mode shows the note
  and the link to /stocks/:id#position, which focuses the Position heading; patchBody never
  sends holding. Delete holding-card.tsx, holding-dialog.tsx, the set-holding and clear-holding
  intents, and their stocks catalogue keys; rewrite holding-*.test.tsx and held-marker tests to
  the new screens (each old TC id mapped in a comment to its replacement). Update hc-holdings.spec.ts
  and the HC_STATES that open the Holding dialog to use the Transaction dialog instead.
  Covers FR-010, FR-009 (unchanged Held column, re-proved), FR-014.
- agent: react-vite-developer
- depends_on: [T-005, T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] No file under `apps/web/src` imports `holding-card` or `holding-dialog`, and the catalogue scan finds no orphan `holdingCard.*` key
- [ ] The stocks table's Held column and `/concentration` tests pass unchanged
- [ ] The `hc-*` E2E specs pass on the new path
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1680
    scenario: create with a first buy
    given: the Add stock form for a US stock
    when: tick I already hold this stock, choose I know the trade, enter date 2026-11-01, shares 5, price 200
    then: POST /stocks body has firstBuy { type: buy, date: "2026-11-01", shares: "5", price: "200", currency: USD } and no holding
    test_data:
      input: { shares: "5", price: "200" }
      expected: { firstBuy: { type: buy, currency: USD }, holding: absent }
  - id: TC-U-1681
    scenario: create as held, amount not recorded
    given: the Add stock form
    when: tick, choose Amount not recorded, save
    then: body has holding {} and no firstBuy
    test_data:
      input: mode unknown
      expected: { holding: {}, firstBuy: absent }
  - id: TC-U-1682
    scenario: unticked sends neither
    given: the Add stock form
    when: save without ticking
    then: body has no holding and no firstBuy
    test_data:
      input: unticked
      expected: { holding: absent, firstBuy: absent }
  - id: TC-U-1683
    scenario: server field errors map back
    given: POST answers 400 with errors [{ path: firstBuy.price, message: price format }]
    when: save
    then: the Price field shows the worded error; focus on Price
    test_data:
      input: { path: firstBuy.price }
      expected: { field: price, focused: true }
  - id: TC-U-1684
    scenario: edit form points to the stock page
    given: Edit stock for a held stock
    when: render, then follow the link
    then: no holding fields; the link goes to /stocks/S#position and the Position heading is focused; a save sends no holding key
    test_data:
      input: edit
      expected: { holdingFields: 0, href: "/stocks/S#position" }
```

**Notes** — `concentration` and `stock-filters` read `stock.holding` and must not change; if a
test there needs a fixture update, the design is wrong, so stop and raise it.

### T-008 — Design test cases — stock shares

```yaml
- title: Design test cases — stock shares
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 1600 range
  (TC-A-16xx API, TC-C-16xx component, TC-E-16xx E2E), after the TC-U ids used above. Must
  cover every FR and NFR; the position arithmetic by decision table (buy, sell, sell-out,
  rebuy, fees, zero price) and state transition (not held, held-unknown, held, sold out); the
  negative-position rule for add, edit (date move, shares change, type change) and delete; the
  currency lock; concurrency; the migration with concentration figures unchanged (FR-011,
  FR-012); two-user isolation; log privacy (NFR-004); the backup v5 shape; the 360 px,
  keyboard-only and Thai paths; and the contrast points left to E2E (type and opening-balance
  badges, the destructive confirm). Include a retired-id table mapping the Holdings v1.0
  ids this slice replaces. Save as docs/features/stock-shares/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-015 and NFR-001 to NFR-008 to at least one TC
- [ ] The retired-id table lists every Holdings v1.0 TC this slice replaces, with its new id

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-009 — Automate tests — stock shares

```yaml
- title: Automate tests — stock shares
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-008 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation. E2E specs are e2e/ss-*.spec.ts
  (ss-trades, ss-position, ss-forms, ss-migration, ss-privacy, ss-a11y, ss-responsive,
  ss-keyboard) with e2e/lib/ss.ts (seed helpers, locators; apiAs gains transactions,
  addTransaction, patchTransaction, deleteTransaction, restoreTransaction) and SS_STATES
  in four variants (light, dark, Thai light, Thai dark); fresh: true for states that write.
  Add an e2e/quick-map.json entry for apps/web/src/features/transactions/ and
  apps/api/src/modules/transactions/. Add pnpm test:report:ss (scripts/stock-shares-report.mjs),
  write docs/features/stock-shares/v1.0/test-report.md with the retired-id table, and update
  CLAUDE.md (module, table, routes, backup version, web folder, commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007, T-008]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-008 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 95 % lines for `packages/domain`, 85 % for `apps/api/src/modules/{transactions,stocks,exports}` and 70 % for `apps/web/src/features`
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes** — Report "T-009 done" with the full test report when all TCs pass. Any contrast or focus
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
