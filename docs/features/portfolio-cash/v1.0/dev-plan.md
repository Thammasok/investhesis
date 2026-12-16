---
version: 1.0
status: active
date: 2026-12-13
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Portfolio Cash

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`: develop
the task (using `pnpm test:quick` along the way), run the full **Investhesis gate** from
`CLAUDE.md`, commit, and move the task to `review`. The gate commands are
`pnpm db:start && pnpm db:reset`, `pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`,
`pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Test ids.** This slice uses the 3200 range (the 3000 range is AI Providers v1.1's: its report script counts every file in it, so the two slices must not share ids):

- `TC-U-32xx` for the task contracts below;
- `TC-A-32xx`, `TC-C-32xx` and `TC-E-32xx` from
  [T-007](#t-007--design-test-cases--portfolio-cash).

Every test title starts with its id.

**Changed behaviour.** Once [T-004](#t-004--cash-check-on-trades-stocks-and-portfolios-backup-v12)
turns the check on, a buy through the API needs cash. Existing tests and helpers that add buys
through the API (`apps/api/test/seed.ts` helpers that call routes, `transactions.*.test.ts`,
`portfolios.*.test.ts`, `stocks.*.test.ts` with `firstBuy`, `scripts/*-integration.test.ts`,
`e2e/lib/sl.ts` `apiAs.addTransaction` / `apiAs.stock` holding shorthand / `firstBuy`, and the
web `StubApi` / `serverApi` fakes) keep their ids and assertions: the helpers deposit the exact
amount a buy needs first (`fundFor(portfolioId, currency, amount, date)` in `test/seed.ts` and
`apiAs`), and the web fakes answer `GET /portfolios/:id/cash` and accept a buy as funded unless a
test says otherwise. Rows seeded by SQL are not checked and need nothing. T-004 updates them;
none is deleted or loosened.

## Summary

- **Total tasks** — 8
- **Estimated effort** — 6 days
- **Critical path** — [T-001](#t-001--domain-cash-entries-ledger-and-backup-v12) → [T-003](#t-003--cash-api-list-add-edit-delete-restore) → [T-004](#t-004--cash-check-on-trades-stocks-and-portfolios-backup-v12) → [T-006](#t-006--web-cash-in-the-trade-dialog-first-buy-card-and-delete-dialogs) → [T-008](#t-008--automate-tests--portfolio-cash)

## Tasks

### T-001 — Domain: cash entries, ledger and backup v12

```yaml
- title: Domain cash entries, ledger and backup v12
- description: >
  Add packages/domain/src/cash.ts per design.md §Data Model and §Cash effect: CASH_KINDS;
  CashEntryInput({ today }) as a strict union discriminated by kind (deposit | withdrawal with
  currency and amount; conversion with from, amount, rate; dividend with stockId and amount;
  date not after today, optional time HH:MM, note 1-500 code points, NUL refused; amounts
  positive with at most 4 places, rate positive with at most 6; 'opening' refused on input);
  CashPatch({ today }) per kind (time and note accept null; opening takes date, amount, note);
  conversionReceived(from, amount, rate) (THB to USD divides, USD to THB multiplies, half up to
  4 places, BigInt); tradeCash(trade) (buy -(round(shares*price,4)+fee), sell
  +(round(shares*price,4)-fee)); cashLedger(entries, trades) merging both in the ADR-002 order
  (date, time nulls first, cash before trades, then seq) with signed thb/usd and running
  balances; firstNegativeCash(ledger) -> { currency, date, missing } | null;
  availableFrom(ledger, currency, date) (lowest balance from that date on);
  MAX_CASH_ENTRIES = 5000. In export.ts add BackupV12 (BackupV11 plus cash) and point Backup at
  it. Messages in messages.ts. Erasable TypeScript, relative imports end in .ts. Covers FR-001..
  FR-006, FR-014, NFR-005.
- agent: software-engineer-backend
- depends_on: []
- status: done
- size: M
- friction: this plan's 3000 id range was already in use by AI Providers v1.1 (committed tests, a report script that counts every file in the range); moved to 3200 (5c51de7)
- friction: the ends of two T-002 id ranges were left at 3013 and 3015 by that move (a regex matched only `TC-U-` prefixes), fixed in the commit that moved T-007 to review
- friction: `CashPatch({ today })` cannot know the kind it patches; the schema takes `kind` too (packages/domain/src/cash.ts)
- friction: pointing Backup at BackupV12 broke two older tests that asserted the alias was V10 or V11 (financials-file.test.ts, notes.cases.test.ts; 5166ad4)
- friction: moving the `Backup` alias to BackupV12 broke e2e/ai-privacy.spec.ts (TC-E-2945), which parsed the download with `Backup`; only a full E2E run found it, because the search for users of the alias covered apps/ and packages/ but not e2e/ (6bff3d4)
```

#### Acceptance criteria

- [ ] `cash.ts` exports the schemas and functions above from `@investhesis/domain`; `Backup` is `BackupV12`
- [ ] No float arithmetic in `cash.ts` (a static test scans for `Number(`, `parseFloat` and `*` on non-BigInt values)
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3200
    scenario: each kind parses with its own fields only
    given: CashEntryInput({ today: "2026-12-13" })
    when: parse a deposit, a withdrawal, a conversion and a dividend; then a deposit with rate, a conversion with currency, a dividend with currency
    then: the first four parse; the last three give one issue each on the extra key's path
    test_data:
      input: [{ kind: "deposit", date: "2026-12-01", currency: "THB", amount: "50000" }, { kind: "withdrawal", date: "2026-12-01", currency: "USD", amount: "10.5" }, { kind: "conversion", date: "2026-12-01", from: "THB", amount: "100000", rate: "35.2" }, { kind: "dividend", date: "2026-12-01", stockId: "00000000-0000-4000-8000-000000000001", amount: "12.4" }, { kind: "deposit", date: "2026-12-01", currency: "THB", amount: "1", rate: "35" }, { kind: "conversion", date: "2026-12-01", from: "THB", amount: "1", rate: "35", currency: "USD" }, { kind: "dividend", date: "2026-12-01", stockId: "00000000-0000-4000-8000-000000000001", amount: "1", currency: "USD" }]
      expected: [ok, ok, ok, ok, rate, currency, currency]
  - id: TC-U-3201
    scenario: amount, rate and date boundaries
    given: CashEntryInput({ today: "2026-12-13" })
    when: parse deposits with amount "0", "-1", "0.0001", "1.00001", 1 (number); a conversion with rate "35.1234567"; a deposit dated "2026-12-14" and "2026-02-30"; kind "opening"
    then: issues on amount, amount, ok, amount, amount, rate, date, date, kind
    test_data:
      input: ["0", "-1", "0.0001", "1.00001", 1, "rate 35.1234567", "2026-12-14", "2026-02-30", "opening"]
      expected: [amount, amount, ok, amount, amount, rate, date, date, kind]
  - id: TC-U-3202
    scenario: conversion received is exact and half up at 4 places
    given: conversionReceived
    when: called with (THB, "100000", "35.2"), (USD, "2840.9091", "35.2"), (THB, "1", "3")
    then: "2840.9091", "100000.0003", "0.3333"
    test_data:
      input: [["THB", "100000", "35.2"], ["USD", "2840.9091", "35.2"], ["THB", "1", "3"]]
      expected: ["2840.9091", "100000.0003", "0.3333"]
  - id: TC-U-3203
    scenario: a trade's cash effect
    given: tradeCash
    when: a buy of 3 at 10.12345 fee 1; a sell of 3 at 10.12345 fee 1; a sell of 1 at 0.5 fee 1
    then: "-31.3704", "29.3704", "-0.5000"
    test_data:
      input: [{ type: "buy", shares: "3", price: "10.12345", fee: "1" }, { type: "sell", shares: "3", price: "10.12345", fee: "1" }, { type: "sell", shares: "1", price: "0.5", fee: "1" }]
      expected: ["-31.3704", "29.3704", "-0.5000"]
  - id: TC-U-3204
    scenario: same-day order puts cash before trades (ADR-002)
    given: a buy of USD 100 on 2026-12-01 created first (seq 1), a USD 100 deposit on 2026-12-01 created later (seq 9), both with no time
    when: cashLedger then firstNegativeCash
    then: the deposit row comes first; balances 100 then 0; firstNegativeCash is null
    test_data:
      input: { trades: [{ type: "buy", date: "2026-12-01", time: null, shares: "1", price: "100", fee: null, seq: 1, currency: "USD" }], entries: [{ kind: "deposit", date: "2026-12-01", time: null, currency: "USD", amount: "100", seq: 9 }] }
      expected: { order: ["deposit", "buy"], balanceUsd: ["100.0000", "0.0000"], negative: null }
  - id: TC-U-3205
    scenario: time orders within a day, and a withdrawal before a same-day sell goes negative
    given: a 12:00 sell adding USD 500 and a withdrawal of USD 500 with no time, same date, nothing before
    when: firstNegativeCash(cashLedger(...))
    then: { currency USD, date that day, missing "500.0000" }
    test_data:
      input: { trades: [{ type: "sell", date: "2026-12-05", time: "12:00", shares: "5", price: "100", fee: null, seq: 2, currency: "USD" }], entries: [{ kind: "withdrawal", date: "2026-12-05", time: null, currency: "USD", amount: "500", seq: 3 }] }
      expected: { currency: "USD", date: "2026-12-05", missing: "500.0000" }
  - id: TC-U-3206
    scenario: a conversion moves both balances and missing reports the worst point
    given: THB 100,000 deposit 2026-11-28; conversion THB 100,000 at 35.2 on 2026-11-30; buy USD 5 x 600 on 2026-12-01
    when: cashLedger then firstNegativeCash
    then: balances after the conversion THB 0, USD 2840.9091; the buy leaves USD -159.0909; result { USD, 2026-12-01, "159.0909" }
    test_data:
      input: see given
      expected: { currency: "USD", date: "2026-12-01", missing: "159.0909" }
  - id: TC-U-3207
    scenario: available cash is the lowest balance from the date on
    given: USD deposit 1,000 on 2026-12-01, buy USD 800 on 2026-12-10
    when: availableFrom(ledger, "USD", "2026-12-05") and ("2026-12-11")
    then: "200.0000" (a backdated buy must not spend the later buy's cash), "200.0000"; availableFrom(..., "THB", ...) is "0.0000"
    test_data:
      input: ["2026-12-05", "2026-12-11"]
      expected: ["200.0000", "200.0000"]
  - id: TC-U-3208
    scenario: patch per kind
    given: CashPatch({ today: "2026-12-13" })
    when: parse for a deposit { time: null, note: null }; for an opening { amount: "10" } and { currency: "USD" }; for any kind { kind: "withdrawal" }
    then: ok; ok; issue on currency; issue on kind
    test_data:
      input: [deposit-null-clears, opening-amount, opening-currency, kind-change]
      expected: [ok, ok, currency, kind]
  - id: TC-U-3209
    scenario: backup v12
    given: BackupV12
    when: parse a v11 backup relabelled 12 with no cash; the same with cash: [one deposit, one conversion]; a cash row with an unknown key
    then: fails on cash; parses; fails on cash.0.<key>; formatVersion 11 fails
    test_data:
      input: [v11AsV12, v12, v12WithExtraKey, v11]
      expected: [cash, ok, "cash.0.extra", formatVersion]
```

**Notes** — `cashLedger` takes the trade shape the API already has (`Transaction`) so the web can
call it with the trade list it loads; keep the function free of the clock.

### T-002 — Database: cash entries table and opening deposits

```yaml
- title: Database cash entries table and opening deposits
- description: >
  Add supabase/migrations/20261215000000_portfolio_cash.sql per design.md §Data Model:
  app.cash_entries with its checks, composite FKs (portfolio no cascade, stock on delete set null
  (stock_id)), the order index, RLS on with no policy; then the idempotent opening-deposit insert
  (one row per portfolio whose running trade balance goes below zero, dated its first trade, for
  exactly the deepest shortfall). Add hand-written Drizzle typing src/db/schema/cash.ts and export
  it; schema.drift.test.ts must pass. Covers FR-001, FR-012, NFR-003.
- agent: software-engineer-backend
- depends_on: []
- status: done
- size: S
- friction: design.md's check `(kind = 'conversion') = (rate is not null and amount_received is not null)` lets a deposit with only a rate through, which TC-U-3210 says must fail; the migration checks each column against kind (36175bc)
- friction: app.cash_entries has no cascade from portfolios, so apps/api/test/db.ts deleteUserRows had to delete cash rows first or every DB test's cleanup would fail once a cash row exists (36175bc)
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; running its insert again adds no row
- [ ] `schema.drift.test.ts` passes with the new table
- [ ] Constraint tests in `apps/api/src/db/cash.constraints.test.ts` pass (TC-U-3210..3213)
- [ ] `scripts/portfolio-cash-integration.test.ts` (under `pnpm test:supabase`) covers TC-U-3214..3215

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3210
    scenario: kind-specific columns are enforced by the database
    given: a portfolio of the test user
    when: insert a conversion without rate; a deposit with rate; a deposit with stock_id; a deposit with amount 0
    then: each fails with a check violation (23514)
    test_data:
      input: [conversion-no-rate, deposit-with-rate, deposit-with-stock, deposit-zero]
      expected: 23514
  - id: TC-U-3211
    scenario: a portfolio with cash cannot be deleted by SQL
    given: a portfolio with one deposit
    when: delete from app.portfolios where id = it
    then: foreign key violation 23503
    test_data:
      input: delete portfolio
      expected: 23503
  - id: TC-U-3212
    scenario: deleting a stock keeps its dividend
    given: a dividend linked to stock S
    when: delete stock S
    then: the dividend row remains with stock_id null and the same amount
    test_data:
      input: delete stock
      expected: { stock_id: null, amount: "12.4000" }
  - id: TC-U-3213
    scenario: another user's portfolio id cannot be used
    given: user A's portfolio P and user B
    when: insert a cash entry with user_id B and portfolio_id P
    then: foreign key violation 23503
    test_data:
      input: cross-user insert
      expected: 23503
  - id: TC-U-3214
    scenario: opening deposits on populated data
    given: before the migration, portfolio P1 (USD) with buy 10 x 50 fee 1 on 2026-11-01, sell 4 x 60 on 2026-11-05, buy 2 x 100 on 2026-11-06; P2 with only a sell; P3 with no trades
    when: the migration runs, then its insert runs again
    then: P1 gets one opening USD deposit of 501.0000 dated 2026-11-01 (balances -501, -261, -461; deepest -501); P2 and P3 get none; the second run adds nothing
    test_data:
      input: see given
      expected: { P1: { amount: "501.0000", date: "2026-11-01", currency: "USD" }, P2: none, P3: none }
  - id: TC-U-3215
    scenario: the Data API refuses the table
    given: the local stack with the anon and authenticated keys
    when: GET /rest/v1/cash_entries with each key
    then: refused (no rows, schema not exposed), as for the other app tables
    test_data:
      input: anon, authenticated
      expected: refused
```

### T-003 — Cash API: list, add, edit, delete, restore

```yaml
- title: Cash API list, add, edit, delete, restore
- description: >
  Add apps/api/src/modules/cash/ (cash.routes.ts -> cash.service.ts -> cash.repository.ts, and
  cash-check.ts with assertCash(tx, userId, portfolioIds, change)) per design.md §API Contracts:
  GET /portfolios/{id}/cash (merged ledger newest first with running balances, trade rows with
  their stock), POST, PATCH /{entryId}, DELETE /{entryId} (answers { snapshot, balances }),
  POST /restore { entry }. Every write runs in one transaction under lockPortfolios, reads the
  portfolio's cash entries and trades, applies the change in memory, calls firstNegativeCash and
  throws 409 insufficient_cash { portfolioId, currency, date, missing }. Other errors: 404
  not_found (unknown or another user's portfolio, entry or stock), 400 validation_failed,
  409 portfolio_currency_unset (dividend), 409 dividend_stock_not_in_portfolio,
  409 cash_entry_limit { limit: 5000 }, 409 cash_entry_exists (restore). Body checks run in the
  service with the clock rule latestThesisDate(deps.now()). PATCH writes only when something
  differs. Extend REDACT_PATHS (amount, amountReceived, rate, deposit, balances). Wire in
  buildApp with an AppDeps.cashRepo test seam. Add src/modules/cash/ to the coverage config at
  85 %. Covers FR-001..FR-007, NFR-001..NFR-004.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: done
- size: M
- friction: settings.language.test.ts TC-A-1011 pins every path of the OpenAPI spec, so each new route breaks it; the plan did not list that test (87f7662)
- friction: a log-privacy test that searched whole log lines for a digit string failed by chance, because a responseTime float (1.67349999999999) can contain any run of digits; match string values only (a68e08c)
- friction: TC-E-1334 (vcm-views.spec.ts) failed in two of the task gates of 2026-12-15 for one cause: the chain menu button takes focus back after Move up, an Enter that lands on it opens the menu and the page goes inert; fixed twice, 24e3d45 and a8e02d9
```

#### Acceptance criteria

- [ ] The five routes answer as in design.md and appear in `/openapi.json` with `bearerAuth`
- [ ] Every write is one transaction under `lockPortfolios`; two concurrent withdrawals that each fit alone but not together leave exactly one saved
- [ ] No amount, rate or note reaches a log line (sentinel test)
- [ ] p95 of POST with 1,000 trades and 1,000 entries in the portfolio is under 500 ms in `cash.timing.test.ts`
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3220
    scenario: deposit then list
    given: an empty USD portfolio P
    when: POST /portfolios/P/cash { kind deposit, date 2026-12-01, currency THB, amount "50000" }, then GET /portfolios/P/cash
    then: 201 with entry and balances { THB "50000.0000", USD "0.0000" }; GET lists one row with thb "50000.0000", balanceThb "50000.0000"
    test_data:
      input: { kind: "deposit", date: "2026-12-01", currency: "THB", amount: "50000" }
      expected: { status: 201, balances: { THB: "50000.0000", USD: "0.0000" } }
  - id: TC-U-3221
    scenario: a withdrawal past the balance is refused and writes nothing
    given: P with THB 50,000
    when: POST withdrawal THB 60,000 dated 2026-12-02
    then: 409 insufficient_cash { portfolioId P, currency THB, date 2026-12-02, missing "10000.0000" }; GET still shows one row
    test_data:
      input: { kind: "withdrawal", date: "2026-12-02", currency: "THB", amount: "60000" }
      expected: { status: 409, code: "insufficient_cash", missing: "10000.0000" }
  - id: TC-U-3222
    scenario: conversion stores the received amount
    given: P with THB 100,000
    when: POST conversion { from THB, amount "100000", rate "35.2", date 2026-12-02 }
    then: 201; entry.amountReceived "2840.9091"; balances THB "0.0000", USD "2840.9091"
    test_data:
      input: { kind: "conversion", date: "2026-12-02", from: "THB", amount: "100000", rate: "35.2" }
      expected: { amountReceived: "2840.9091", THB: "0.0000", USD: "2840.9091" }
  - id: TC-U-3223
    scenario: deleting a deposit that a later buy needs is refused
    given: P (USD) with deposit USD 1,000 on 2026-12-01 and (seeded) buy 1 x 800 on 2026-12-10
    when: DELETE the deposit
    then: 409 insufficient_cash { currency USD, date 2026-12-10, missing "800.0000" }; the deposit remains
    test_data:
      input: DELETE deposit
      expected: { status: 409, date: "2026-12-10", missing: "800.0000" }
  - id: TC-U-3224
    scenario: delete then restore (Undo)
    given: P with deposits A (THB 10) and B (THB 20)
    when: DELETE B, then POST /restore { entry: snapshot }, then POST /restore again
    then: 200 { snapshot with B's id and seq, balances THB "10.0000" }; restore 201 with the same id, seq, createdAt; second restore 409 cash_entry_exists
    test_data:
      input: B
      expected: [200, 201, 409]
  - id: TC-U-3225
    scenario: dividends
    given: USD portfolio P with a buy of ADBE; stock KO never traded in P; THB portfolio Q with currency NULL
    when: POST dividend ADBE USD 12.4; dividend KO; dividend into Q
    then: 201 (currency USD, balance +12.4000); 409 dividend_stock_not_in_portfolio; 409 portfolio_currency_unset
    test_data:
      input: [ADBE, KO, Q]
      expected: [201, 409, 409]
  - id: TC-U-3226
    scenario: isolation
    given: user A's portfolio P with one entry E; user B
    when: B calls GET /portfolios/P/cash, PATCH and DELETE E, POST to P, and POST a dividend in B's portfolio naming A's stock
    then: every call 404 not_found; A's data unchanged
    test_data:
      input: B's calls
      expected: 404
  - id: TC-U-3227
    scenario: patch writes only on change and re-checks
    given: P with deposit USD 1,000 (updatedAt t0) and seeded buy USD 800 later
    when: PATCH { amount: "1000.0000" }; PATCH { amount: "700" }; PATCH { note: "salary" }
    then: 200 with updatedAt t0 (no write); 409 insufficient_cash missing "100.0000"; 200 with a new updatedAt
    test_data:
      input: [same, smaller, note]
      expected: [200-unchanged, 409, 200]
  - id: TC-U-3228
    scenario: limit and concurrency
    given: P with 5,000 entries (seeded by SQL); P2 with THB 100
    when: POST one more to P; two parallel withdrawals of THB 60 from P2
    then: 409 cash_entry_limit { limit 5000 }; exactly one 201 and one 409 insufficient_cash, balance THB "40.0000"
    test_data:
      input: see given
      expected: { limit: 409, race: [201, 409], balance: "40.0000" }
```

### T-004 — Cash check on trades, stocks and portfolios; backup v12

```yaml
- title: Cash check on trades, stocks and portfolios; backup v12
- description: >
  Turn the rule on everywhere a trade changes cash, per design.md §Changed routes:
  transactions.service create, update (both portfolios when portfolioId changes), remove (now
  under lockPortfolios, ADR-003) and restore call assertCash after the negative_position check;
  stocks.service accepts firstBuy.deposit (positive decimal) and inserts that deposit in the
  trade's currency on the buy's date before the buy, in the same transaction (also when Main is
  created); a firstBuy without enough cash is 409 insufficient_cash; DELETE /stocks/{id} checks
  every portfolio its trades were in (ADR-005); portfolios.service movePortfolio checks source and
  target, deletePortfolio refuses with portfolio_not_empty carrying cashEntries while any exist,
  and GET /portfolios adds cash { THB, USD } per summary. Exports write BackupV12 (cash entries
  ordered by portfolio, date, time, seq). Update every existing test and helper named in this
  plan's "Changed behaviour" section with fundFor so they keep their ids and assertions.
  Covers FR-005, FR-006, FR-008, FR-011, FR-013, FR-014.
- agent: software-engineer-backend
- depends_on: [T-003]
- status: done
- friction: TC-U-3235 expected missing "400.0000" in the plan, which is a miscalculation (300 is right); the test uses 300 (cash.rules.test.ts)
- friction: a trade alone can no longer create Main, since the new Main has no cash; 8 API tests (TC-U-2034, TC-U-1930, TC-A-1908, TC-A-1910, TC-A-2008 D10, TC-A-2015 and the retries of TC-A-1909, TC-A-2007 c) now create it through firstBuy.deposit, and TC-A-1605 P13 (cost about 1e28) is written by SQL (3e720ad)
- friction: the plan's Changed behaviour paragraph did not list the E2E seeds that move a trade into another portfolio (a move checks the target's cash too) or delete the emptied one (a portfolio with a cash entry is not empty): apiAs.movePortfolio funds the target in both currencies and removeEmptied clears the entries first (e2e/lib/sl.ts)
- friction: until T-006 gives the Add stock form its Deposit field, no UI first buy can create Main; TC-E-1609, TC-E-2009 and TC-E-422 pick a Main funded through the API, and the form text "created with this trade, in THB" is no longer asserted (T-006 restores it)
- friction: a numeric(18,4) cast overflowed at 1e14 in the portfolio summary and a shortfall of 1e14 failed the opening-deposit migration (a valid trade costs up to 1e28): GET /portfolios sums in numeric and rounds, the migration skips such a portfolio (7fd245e)
- friction: parallel E2E seeds raced to the first deposit of a portfolio (20 trades at once): the funding promise is kept per portfolio and currency (e2e/lib/sl.ts)
- size: L
```

#### Acceptance criteria

- [ ] Every route in design.md §Changed routes behaves as specified
- [ ] Every pre-existing API, script and E2E test passes unchanged in id and assertion (only helpers fund buys)
- [ ] `transactions.timing.test.ts` still meets its p95 with the extra check (NFR-001)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3230
    scenario: a buy needs cash, a sell adds it
    given: USD portfolio P with USD 1,000 on 2026-12-01, stock ADBE
    when: POST buy 2 x 450 fee 1 on 2026-12-02; POST buy 1 x 200 on 2026-12-03; POST sell 1 x 500 fee 1 on 2026-12-04; POST buy 1 x 200 on 2026-12-05
    then: 201 (USD 99.0000); 409 insufficient_cash { USD, 2026-12-03, missing "101.0000" }; 201 (USD 598.0000); 201 (USD 398.0000)
    test_data:
      input: see when
      expected: [201, 409, 201, 201]
  - id: TC-U-3231
    scenario: backdating a buy is checked against later trades
    given: P USD 1,000 on 2026-12-01, buy 800 on 2026-12-10
    when: POST buy 1 x 300 dated 2026-12-05
    then: 409 insufficient_cash { date 2026-12-10, missing "100.0000" } (the later buy loses its cash)
    test_data:
      input: { type: "buy", date: "2026-12-05", shares: "1", price: "300" }
      expected: { status: 409, date: "2026-12-10", missing: "100.0000" }
  - id: TC-U-3232
    scenario: deleting a sell is checked and takes the portfolio lock
    given: P USD 0 after a buy, then a sell adding 500, then a withdrawal of 500
    when: DELETE the sell
    then: 409 insufficient_cash missing "500.0000"; the sell remains
    test_data:
      input: DELETE sell
      expected: 409
  - id: TC-U-3233
    scenario: moving a trade checks both portfolios
    given: USD portfolios A (USD 1,000, buy 800) and B (USD 100)
    when: PATCH the buy { portfolioId: B }
    then: 409 insufficient_cash { portfolioId B, missing "700.0000" }
    test_data:
      input: { portfolioId: "B" }
      expected: { status: 409, portfolioId: "B", missing: "700.0000" }
  - id: TC-U-3234
    scenario: first buy with a deposit creates Main and funds it
    given: a user with no portfolios
    when: POST /stocks (US stock) with firstBuy { type buy, date 2026-12-13, shares 10, price 120, fee 1, deposit "1201" }; and another user the same without deposit
    then: 201, Main (USD) exists with a deposit USD 1201.0000 ordered before the buy, balance 0.0000; second user 409 insufficient_cash, no stock, no Main written
    test_data:
      input: [with-deposit, without]
      expected: [201, 409]
  - id: TC-U-3235
    scenario: deleting a stock whose sells fund a withdrawal
    given: P with buy and sell of ADBE adding net USD 400, then a withdrawal USD 400
    when: DELETE /stocks/ADBE
    then: 409 insufficient_cash { portfolioId P, currency USD, missing "400.0000" }; the stock and trades remain
    test_data:
      input: DELETE stock
      expected: 409
  - id: TC-U-3236
    scenario: portfolio delete, move all and list
    given: portfolio E with only a deposit; portfolio A (USD 1,000, buy 800); portfolio B (USD 0)
    when: DELETE E; POST /portfolios/A/move { to: B }; GET /portfolios
    then: 409 portfolio_not_empty { transactions 0, cashEntries 1 }; 409 insufficient_cash { portfolioId B }; each summary has cash { THB, USD } (A USD "200.0000")
    test_data:
      input: see when
      expected: [409, 409, cash-present]
  - id: TC-U-3237
    scenario: backup v12
    given: a user with a deposit, a conversion, a dividend and trades
    when: GET /exports/backup.json
    then: formatVersion 12; cash has the three entries (no trade rows), parsed by BackupV12; the CSV is byte-identical to before for the same stocks
    test_data:
      input: backup
      expected: { formatVersion: 12, cash: 3 }
```

### T-005 — Web: Cash tab, cash dialogs and portfolio cards

```yaml
- title: Web Cash tab, cash dialogs and portfolio cards
- description: >
  Implement per ux-design.md §Cash tab, §Cash entry dialog, §Delete cash entry and §Portfolios
  page card, in apps/web/src/features/cash/: readPortfolioTab accepts 'cash' and the three tabs
  always show (ADR-010); the /portfolios/:id loader adds cash: api.get('/portfolios/:id/cash')
  unawaited (Suspense + Await keyed per read, local error with Try again); CashPanel (balances
  dl, ButtonGroup actions, aria-disabled with hint when empty), CashTable on the shared DataTable
  (tableId 'cash' added to the data-table store, Date pinned, page param cpage kept in the page's
  KEEP), CashEntryDialog (kind radios on add, per-kind fields, live preview through the domain
  cashLedger, insufficient_cash on Amount, Ctrl/Cmd+Enter), CashDeleteDialog with
  SOLID_DESTRUCTIVE_LIGHT and a 5000 ms Undo that restores, focus by data-cash-menu and the
  neighbour after delete. Route action intents add-cash | edit-cash | delete-cash |
  restore-cash (cash-data.ts). Portfolio cards show "Cash ฿… · $…". New namespace cash (en, th)
  through the translator pass; no literal outside t() (literal-scan). Measure the entry chunk
  and catalogue sizes and report them; do not raise a budget without the owner. Covers FR-002..
  FR-004, FR-007..FR-009, FR-015, NFR-006, NFR-007.
- agent: react-vite-developer
- depends_on: [T-003]
- status: done
- size: L
- friction: the plan and design.md say the entry budget is 136,000 B, but the test constant is 136,500 B (9517f76) and the entry was already 136,119 B before this task (chains-v2-cases-static.test.tsx)
- friction: the plan listed TC-U-3240..3247 only, but ADR-010 also changed portfolio-panel.test.tsx TC-U-2252, portfolio-tabs.test.tsx TC-U-2301 and TC-U-2306 and the E2E specs pt-tabs, pt-keyboard and pt-thai (TC-E-2300, 2302, 2305), found only by test:quick (ddbbdef)
- friction: "re-reads only what the action needs" needs the app-shell /me rule in router.tsx and a route split, which the plan never mentions (cash-flows.test.tsx)
- friction: useFilterState.setKept flushes synchronously, so calling it from an effect gave "Maximum update depth exceeded" (cash-flows.test.tsx)
- friction: two test-id schemes cover the same web behaviour (TC-U-3240..3247 in dev-plan.md, TC-C-3200..3257 in test-cases.md), so extra tests have no clean id
- friction: the wireframe shows trade rows as "ADBE · 5 @ $506.00" but the T-003 log row has no shares or price, so the design cannot be built as drawn (cash-columns.tsx)
- friction: problems.test.ts TC-U-1035 greps source for code: '...', so any new API code needs a problems entry in both languages
- friction: TC-U-1543 failed once in an agent's full web run and passed every time after; two web-timing tests (TC-C-1545, TC-C-2146) failed while another test run shared the machine (gate run 03:19, passed alone at 03:35)
- friction: a gate script that kept going after a failed step started an E2E run that loaded the machine for 10 minutes (script error, 03:22)
```

#### Acceptance criteria

- [ ] The Cash tab, dialogs and cards match ux-design.md in light, dark, English and Thai
- [ ] A tab switch and a page change send no request; a save re-reads only what the action needs
- [ ] `literal-scan`, bundle budget (136,000 B) and catalogue ceiling (72 kB) tests pass, sizes reported in the task note
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3240
    scenario: the tab address
    given: readPortfolioTab
    when: called with ?tab=cash, ?tab=weights, ?tab=bad, no tab
    then: cash; weights; stocks with note badTab; stocks with no note
    test_data:
      input: ["cash", "weights", "bad", null]
      expected: ["cash", "weights", "stocks+note", "stocks"]
  - id: TC-U-3241
    scenario: Cash tab shows balances and rows, newest first
    given: StubApi answering GET /portfolios/P/cash with a deposit, a conversion and a buy row
    when: render /portfolios/P?tab=cash
    then: THB and USD figures in a dl; three rows in date-descending order; the buy row's Details is a link to /stocks/<id>?tab=transactions#transactions and has no menu; signs use U+2212
    test_data:
      input: three rows
      expected: { rows: 3, firstKind: "Buy" }
  - id: TC-U-3242
    scenario: empty and failed states
    given: an empty cash answer; then a rejected cash read
    when: render the tab
    then: "No cash yet…" with Withdraw, Convert, Dividend aria-disabled and described; then an alert with Try again that revalidates, and RouteError is not shown
    test_data:
      input: [empty, rejected]
      expected: [empty-state, local-error]
  - id: TC-U-3243
    scenario: conversion dialog computes what you receive
    given: the dialog on Convert, from THB
    when: type amount 100000 and rate 35.2
    then: "You receive $2,840.91"; preview "After this: THB ฿… · USD $…"; submit sends { kind conversion, from THB, amount "100000", rate "35.2", date }
    test_data:
      input: { amount: "100000", rate: "35.2" }
      expected: "You receive $2,840.91"
  - id: TC-U-3244
    scenario: live insufficient-cash problem
    given: balances THB 50,000 and the dialog on Withdraw THB
    when: type 60000
    then: FieldError "Not enough THB on <date>: 10,000.00 short." on Amount before any request; Submit moves focus to Amount and sends nothing
    test_data:
      input: "60000"
      expected: { requests: 0, error: "10,000.00 short" }
  - id: TC-U-3245
    scenario: delete with Undo and focus
    given: three entries, delete the middle one
    when: confirm Delete, then press Undo in the toast within 5000 ms
    then: DELETE sent; focus moves to the neighbour's menu button; Undo sends restore with the snapshot and focus returns to the restored row's menu
    test_data:
      input: middle row
      expected: [delete, restore]
  - id: TC-U-3246
    scenario: portfolio card balances
    given: GET /portfolios with cash { THB "12500", USD "310.25" } on Dime and { THB "0", USD "0" } on Main
    when: render /portfolios
    then: Dime card "Cash ฿12,500.00 · $310.25"; Main card "Cash ฿0.00 · $0.00"
    test_data:
      input: two portfolios
      expected: ["Cash ฿12,500.00 · $310.25", "Cash ฿0.00 · $0.00"]
  - id: TC-U-3247
    scenario: Thai
    given: renderInThai on the Cash tab and each dialog kind
    when: inspect visible and aria text
    then: expectNoEnglish passes (USD, THB, tickers allowlisted); dates use the Thai month table
    test_data:
      input: th
      expected: no English leaks
```

### T-006 — Web: cash in the trade dialog, first-buy card and delete dialogs

```yaml
- title: Web cash in the trade dialog, first-buy card and delete dialogs
- description: >
  Implement per ux-design.md §Trade dialog and first-buy card and §Delete portfolio and Delete
  stock: the trade dialog loads the picked portfolio's cash (GET /portfolios/:id/cash, cached for
  the dialog) and shows the polite cash line from the domain availableFrom and cashLedger with the
  pending trade (a move shows both portfolios); a shortfall shows FieldError tx-cash-error with an
  Add cash link button that opens the nested CashEntryDialog (Deposit, the portfolio's currency,
  the missing amount, the trade's date), keeps the typed values and returns focus to Shares; a
  server 409 insufficient_cash shows the same text. The first-buy card shows Deposit (prefilled
  with the missing amount until edited, hidden when cash suffices, always shown for Main (new))
  and sends firstBuy.deposit. Delete stock shows the refused text with Open <portfolio> cash
  (link to /portfolios/:id?tab=cash) and Close; Delete portfolio's not-empty text adds the cash
  entry count. Covers FR-010, FR-011, FR-013, ADR-005.
- agent: react-vite-developer
- depends_on: [T-004, T-005]
- status: done
- size: M
- friction: the plan gives TC-U-3250 as "$310.25" with a same-day deposit, but the domain availableFrom returns $0.00 for it (it starts from the balance before the date); the web asks from the next day instead (trade-cash.ts), found only by running the test
- friction: T-004's E2E workarounds said "until T-006" but only the first-buy specs (TC-E-1609, 2009, 414, 422) could go back to the Deposit path; TC-E-1641, 1622, 1607 and 2010 buy through the trade dialog and still fund first; a per-spec list would have saved the analysis
- friction: the entry chunk had 383 B of headroom and the plan did not say what a string costs; the marginal cost (about 350 B of catalogue) was found only by building
- friction: the plan's default funding for StubApi (funded) conflicts with T-005's empty-log default; the plan should have named which default wins (stub-api.ts)
- friction: test:quick printed shared code changed and had already run 2,451 E2E tests in 28.7 min, so the full run that the rule then requires repeated most of it (about 30 min more)
- friction: TC-C-3237 (a moved edit), 3238 and 3245 have no dedicated test after T-006
```

#### Acceptance criteria

- [ ] The cash line, problem and Add cash flow match ux-design.md, with the typed trade kept
- [ ] Existing transaction, first-buy and delete tests keep their ids and assertions (fakes answer the cash read as funded)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3250
    scenario: cash line and shortfall
    given: Dime (USD) with USD 310.25 on 2026-12-01; Add trade, Buy, date 2026-12-01
    when: type shares 5, price 506
    then: "Cash on 1 Dec 2026: $310.25 · after: −$2,219.75" and FieldError "Not enough USD: 2,219.75 short." with Add cash; Add trade sends nothing and focuses Shares
    test_data:
      input: { shares: "5", price: "506" }
      expected: { short: "2,219.75", requests: 0 }
  - id: TC-U-3251
    scenario: Add cash nested flow
    given: the shortfall above
    when: press Add cash, keep the prefilled deposit, save
    then: the nested dialog posts { kind deposit, currency USD, amount "2219.75", date 2026-12-01 }, closes, the cash re-reads, the problem clears, focus is on Shares, shares 5 and price 506 remain
    test_data:
      input: prefilled deposit
      expected: { posted: "2219.75", focus: "Shares" }
  - id: TC-U-3252
    scenario: a sell never shows a problem
    given: USD 0 cash
    when: Sell 1 at 500
    then: "after: $500.00", no FieldError
    test_data:
      input: sell
      expected: no error
  - id: TC-U-3253
    scenario: server 409 maps to the same field
    given: the stub answers POST transactions with 409 insufficient_cash { currency USD, date 2026-12-10, missing "100" }
    when: submit a buy that looked funded
    then: tx-cash-error "Not enough USD on 10 Dec 2026: 100.00 short." and focus on Shares
    test_data:
      input: 409
      expected: tx-cash-error
  - id: TC-U-3254
    scenario: first-buy deposit
    given: Add stock with no portfolios (Main (new)), price 120, shares 10, fee 1
    when: tick I bought this stock and fill the trade
    then: Deposit shows $1,201.00; Save sends firstBuy.deposit "1201"; editing Deposit to 2000 sends "2000" and no longer follows the trade
    test_data:
      input: { shares: "10", price: "120", fee: "1" }
      expected: ["1201", "2000"]
  - id: TC-U-3255
    scenario: delete stock refused
    given: DELETE /stocks/ADBE answers 409 insufficient_cash { portfolioId Dime, currency USD, date 2026-12-05, missing "1000" }
    when: confirm Delete stock
    then: the dialog shows the refused text naming ADBE, Dime, USD, 1,000.00 and 5 Dec 2026, with Open Dime cash linking to /portfolios/<Dime>?tab=cash; the stock page stays
    test_data:
      input: 409
      expected: refused-alert
```

### T-007 — Design test cases — portfolio cash

```yaml
- title: Design test cases — portfolio cash
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 3200 range
  (TC-A-32xx API, TC-C-32xx component, TC-E-32xx E2E), after the TC-U ids used above. Must
  cover every FR and NFR; the cash balance rule by decision table (entry kind x add/edit/delete/
  restore x before/after a dependent trade, and trade add/edit/move/delete/restore, firstBuy,
  stock delete, move all); boundaries of amounts (4 places), rates (6 places), dates (today, future,
  same day with and without time, ADR-002); the opening-deposit migration on populated data;
  the 5,000 limit; concurrent writes; two-user isolation; log privacy; backup v12; the nested Add
  cash flow; 360 px, keyboard-only and Thai paths; the axe states listed in ux-design.md
  §Accessibility Audit. Save as docs/features/portfolio-cash/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: done
- size: M
- friction: design.md REDACT_PATHS lacks `missing` and `date`, which appear in 409 bodies; NFR-004 forbids amounts in logs, so TC-A-3288 asserts none appear (test-cases.md TC-A-3288)
- friction: requirements.md FR-001 does not say whether the 5,000 limit is per portfolio or per investor; only this plan implies per portfolio (test-cases.md R-1)
- friction: ux-design.md sample balances (310.25) differ from what its sample entries sum to, so the cases use computed numbers (test-cases.md TC-C-3200)
- friction: ten behaviours were undecided in requirements, design and ux-design: R-1..R-10 in test-cases.md, 11 cases blocked until the owner answers (7024944)
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-015 and NFR-001 to NFR-007 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-008 — Automate tests — portfolio cash

```yaml
- title: Automate tests — portfolio cash
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-007 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation. E2E specs are e2e/cash-*.spec.ts
  (cash-tab, cash-dialogs, cash-trades, cash-privacy, cash-a11y, cash-responsive,
  cash-keyboard, cash-thai, and cash-perf in FINAL_SPECS) with e2e/lib/cash.ts (seedCashA:
  Dime USD and Dime THB with deposits, a conversion, a dividend and trades; seedCashB by SQL with
  1,000 trades and 1,000 entries; CASH_STATES in four variants: light, dark, Thai light, Thai
  dark; fresh: true for states that write) and apiAs helpers cash, addCash, patchCash,
  deleteCash, restoreCash, fundFor. Add e2e/quick-map.json entries so features/cash/ selects
  cash-* (and features/portfolios/, features/transactions/ also select cash-trades). Add
  pnpm test:report:cash (scripts/portfolio-cash-report.mjs), write
  docs/features/portfolio-cash/v1.0/test-report.md, and update CLAUDE.md (portfolio cash, the
  409 codes, BackupV12, fundFor, commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007]
- status: review
- size: L
- friction: adding domain MESSAGES entries needs en and th entries in apps/web/src/i18n/locales/*/validation.ts (messages.test.ts TC-U-1034); the plan did not list it (ab7bf96)
- friction: `pnpm test:quick` with its default ref `main` selects nothing on main after a commit ("nothing to test"), so the E2E part of a task gate is skipped silently; pass the commit before the task as ref (scripts/test-quick.mjs)
- friction: packages/domain/src is in no e2e/quick-map.json entry, so a domain-only task always prints `shared code changed` and needs the full pnpm test:e2e (e2e/quick-map.json)
- friction: a half-stopped local stack (a leftover supabase_analytics container, no db container) made `db:start` fail and 1,141 API tests fail with ECONNREFUSED; a gate script without a stop at the first failed step still printed OK (gate log 2026-12-16)
- friction: pnpm build failed on a cash test helper under apps/api/src that the task gates had not caught (198c392)
```

#### Acceptance criteria

- [ ] All TC-* from T-007 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 95 % lines for `packages/domain`, 85 % for `apps/api/src/modules/{cash,transactions,portfolios,exports}` and 70 % for `apps/web/src/features`
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes** — Report "T-008 done" with the full test report when all TCs pass. Any contrast or focus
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
