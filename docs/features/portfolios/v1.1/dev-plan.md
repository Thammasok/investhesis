---
version: 1.1
status: active
date: 2026-12-08
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Portfolio Currency

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`: develop
the task (using `pnpm test:quick` along the way), run the full **Investhesis gate** from
`CLAUDE.md`, commit, and move the task to `review`. The gate commands are
`pnpm db:start && pnpm db:reset`, `pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`,
`pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Test ids.** This slice uses the 2000 range:

- `TC-U-20xx` for the task contracts below;
- `TC-A-20xx`, `TC-C-20xx` and `TC-E-20xx` from
  [T-007](#t-007--design-test-cases--portfolio-currency).

Every test title starts with its id.

**Changed behaviour.** Trade bodies no longer accept `currency`, and `POST /portfolios` requires
it. Existing tests and helpers that send a trade `currency` or create a portfolio
(`apps/api/test/seed.ts`, `apps/api/test/chains.ts`, `transactions.{routes,cases,timing}.test.ts`,
`scripts/*-integration.test.ts`, `features/transactions/*.test.tsx`, `first-buy-form.test.tsx`,
`e2e/lib/{ss,sl,pf}.ts`, `ss-trades`, `sfe-export`, `tl-entries`) keep their ids and assertions.
Where a test needs a trade in a currency other than the stock's own, it puts the trade in a
portfolio of that currency instead (a `portfolioFor(currency)` helper in `apiAs` and
`test/seed.ts`). The `apiAs.stock` / `patchStock` holding shorthand with a `costCurrency` does the
same. The task that changes the behaviour updates them, never deletes them.

## Summary

- **Total tasks** — 8
- **Estimated effort** — 4 days
- **Critical path** — [T-001](#t-001--domain-portfolio-currency-trade-schemas-and-backup-v8) → [T-003](#t-003--portfolios-api-currency-and-the-lock-rule) → [T-004](#t-004--transactions-api-currency-from-the-portfolio-and-backup-v8) → [T-006](#t-006--web-trade-dialog-and-first-buy-card-without-currency) → [T-008](#t-008--automate-tests--portfolio-currency)

## Tasks

### T-001 — Domain: portfolio currency, trade schemas and backup v8

```yaml
- title: Domain portfolio currency, trade schemas and backup v8
- description: >
  In packages/domain per design.md §Data Model: add PortfolioCurrency ('USD' | 'THB') and
  Portfolio.currency (PortfolioCurrency | null) to portfolios.ts; PortfolioInput requires
  currency, PortfolioPatch takes an optional currency (null refused), PortfolioRestore's entry
  requires the currency key (USD | THB | null). In share-transactions.ts remove 'currency' from
  KNOWN and from transactionInput / transactionPatch, so it fails as an unknown key; keep
  Transaction.currency and logCurrency. In export.ts add BackupV8 (BackupV7 with currency on each
  portfolio, formatVersion 8) and point Backup at it. Add any new message to messages.ts. Code
  stays erasable TypeScript. Covers FR-001, FR-002, FR-006, FR-012, FR-013.
- agent: software-engineer-backend
- depends_on: []
- status: done
- size: S
```

#### Acceptance criteria

- [ ] `PortfolioInput`, `PortfolioPatch`, `PortfolioRestore`, `transactionInput`, `transactionPatch` and `BackupV8` behave as the cases below
- [ ] The web and API still type-check once their callers stop passing `currency` (later tasks); `Backup` is `BackupV8`
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95 % lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2000
    scenario: a new portfolio needs a currency
    given: PortfolioInput
    when: parse bodies with currency THB, USD, missing, "EUR", null
    then: the first two parse; the others give one issue on path currency
    test_data:
      input: [{ name: "Dime", currency: "THB" }, { name: "Dime", currency: "USD" }, { name: "Dime" }, { name: "Dime", currency: "EUR" }, { name: "Dime", currency: null }]
      expected: [ok, ok, currency, currency, currency]
  - id: TC-U-2001
    scenario: a patch may set the currency but never clear it
    given: PortfolioPatch
    when: parse { currency: "USD" }, { currency: null }, {}
    then: ok, issue on currency, ok (empty patch)
    test_data:
      input: [{ currency: "USD" }, { currency: null }, {}]
      expected: [ok, currency, ok]
  - id: TC-U-2002
    scenario: restore carries the snapshot's currency, null allowed
    given: PortfolioRestore
    when: parse an entry with currency null, "THB", and one without the key
    then: ok, ok, issue on entry.currency
    test_data:
      input: [{ entry: { ...snapshot, currency: null } }, { entry: { ...snapshot, currency: "THB" } }, { entry: snapshotWithoutCurrency }]
      expected: [ok, ok, entry.currency]
  - id: TC-U-2003
    scenario: trade bodies refuse currency
    given: transactionInput({ today: "2026-12-08" }) and transactionPatch({ today })
    when: parse a valid buy with currency "USD", and a patch { currency: "THB" }
    then: one issue each on path currency (unknown key)
    test_data:
      input: [{ type: "buy", date: "2026-12-01", shares: "1", price: "10", currency: "USD" }, { currency: "THB" }]
      expected: [currency, currency]
  - id: TC-U-2004
    scenario: a trade body without currency still parses
    given: transactionInput({ today: "2026-12-08" })
    when: parse { type: "buy", date: "2026-12-01", shares: "1", price: "10", portfolioId: <uuid> }
    then: ok; the output has no currency key
    test_data:
      input: { type: "buy", date: "2026-12-01", shares: "1", price: "10", portfolioId: "00000000-0000-4000-8000-000000000001" }
      expected: { ok: true, hasCurrency: false }
  - id: TC-U-2005
    scenario: backup v8 needs the portfolio currency key
    given: BackupV8
    when: parse a v7-shaped backup relabelled formatVersion 8, then with currency on each portfolio (USD, null)
    then: the first fails on portfolios.0.currency; the second parses; formatVersion 7 fails
    test_data:
      input: [v7AsV8, v8, v7]
      expected: [portfolios.0.currency, ok, formatVersion]
```

**Notes** — `firstBuy` on `POST /stocks` reuses `transactionInput`; it already had no currency, so
nothing changes there.

### T-002 — Database: portfolio currency column

```yaml
- title: Database portfolio currency column
- description: >
  Add supabase/migrations/20261210000000_portfolio_currency.sql per design.md §Data Model: an
  idempotent `alter table app.portfolios add column if not exists currency text check (currency
  in ('USD','THB'))`, nullable, no default, no backfill, rewriting no row. Add currency to the
  Drizzle typing in src/db/schema so schema.drift.test.ts passes. Covers FR-001, NFR-001.
- agent: software-engineer-backend
- depends_on: []
- status: done
- size: S
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies it; running the file a second time changes nothing
- [ ] On a populated database (portfolios, trades, both caches) every existing row of `share_transactions`, `holdings` and `portfolio_holdings` is byte-identical before and after, and every portfolio has `currency IS NULL`
- [ ] The drift test passes; RLS stays on with no policy
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2010
    scenario: the CHECK refuses other values
    given: the migrated schema and one portfolio
    when: update its currency to 'USD', 'THB', NULL, 'EUR', 'usd' through SQL
    then: the first three succeed; 'EUR' and 'usd' fail with a check violation (23514)
    test_data:
      input: ["USD", "THB", null, "EUR", "usd"]
      expected: [ok, ok, ok, 23514, 23514]
  - id: TC-U-2011
    scenario: the migration rewrites nothing
    given: a database at the previous migration with 2 users, 3 portfolios, 12 trades in USD and THB
    when: apply 20261210000000_portfolio_currency.sql twice
    then: trade, holdings and portfolio_holdings rows are equal to the snapshot; every portfolio currency is NULL
    test_data:
      input: { users: 2, portfolios: 3, trades: 12 }
      expected: { changedRows: 0, nullCurrencies: 3 }
```

**Notes** — TC-U-2011 lives in `scripts/portfolios-integration.test.ts` (runs under
`pnpm test:supabase`); TC-U-2010 in `apps/api/src/db/portfolios.currency.constraints.test.ts`.

### T-003 — Portfolios API: currency and the lock rule

```yaml
- title: Portfolios API currency and the lock rule
- description: >
  In apps/api/src/modules/portfolios per design.md §API Contracts: POST /portfolios writes the
  required currency; GET /portfolios items, PATCH answers and the DELETE snapshot carry it;
  PATCH applies the lock rule under lockPortfolios (same value = no change; stored NULL = always
  allowed; stored set, different, transactions > 0 = 409 portfolio_currency_locked with
  extensions { currency, transactions }; otherwise saved and updated_at moves); POST
  /portfolios/restore writes the snapshot's currency (null kept). ensureDefaultPortfolio(tx,
  userId, currency) takes the currency for an auto-created Main. Update the OpenAPI response
  schemas. Update test/seed.ts (seedPortfolio takes a currency, default THB) and every caller
  listed under Changed behaviour that creates a portfolio. Covers FR-001..FR-004, FR-010 (the
  repository side), FR-012, NFR-002.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: done
- size: M
```

#### Acceptance criteria

- [ ] The lock check and the write run in one transaction under `lockPortfolios`; a concurrent trade add and currency change never leave a trade in a portfolio whose currency changed after it (`portfolios.atomicity.test.ts` gains the case)
- [ ] Another user's portfolio id is still 404 on PATCH
- [ ] Coverage of `src/modules/portfolios/` stays at or above 85 %
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2020
    scenario: create stores and returns the currency
    given: an investor with no portfolios
    when: POST /portfolios { name: "Dime THB", currency: "THB" }
    then: 201, body.currency THB; GET /portfolios lists it with currency THB
    test_data:
      input: { name: "Dime THB", currency: "THB" }
      expected: { status: 201, currency: "THB" }
  - id: TC-U-2021
    scenario: create without a currency is refused
    given: an investor
    when: POST /portfolios { name: "Dime" }
    then: 400 validation_failed, errors[0].path currency; no row written
    test_data:
      input: { name: "Dime" }
      expected: { status: 400, path: "currency" }
  - id: TC-U-2022
    scenario: an empty portfolio can change currency
    given: portfolio P (USD, 0 trades)
    when: PATCH /portfolios/P { currency: "THB" }
    then: 200, currency THB, updatedAt moved
    test_data:
      input: { currency: "THB" }
      expected: { status: 200, currency: "THB" }
  - id: TC-U-2023
    scenario: a used portfolio's currency is locked
    given: portfolio P (USD, 2 trades)
    when: PATCH /portfolios/P { currency: "THB" }
    then: 409 portfolio_currency_locked, extensions { currency: "USD", transactions: 2 }; the row is unchanged
    test_data:
      input: { currency: "THB" }
      expected: { status: 409, code: "portfolio_currency_locked", extensions: { currency: "USD", transactions: 2 } }
  - id: TC-U-2024
    scenario: sending the same currency on a locked portfolio is no change
    given: portfolio P (USD, 2 trades)
    when: PATCH /portfolios/P { name: "Dime 2", currency: "USD" }
    then: 200, name changed, currency USD
    test_data:
      input: { name: "Dime 2", currency: "USD" }
      expected: { status: 200, name: "Dime 2", currency: "USD" }
  - id: TC-U-2025
    scenario: a migrated portfolio with trades can be given a currency once
    given: portfolio M (currency NULL, 5 trades in USD and THB)
    when: PATCH /portfolios/M { currency: "THB" }, then PATCH { currency: "USD" }
    then: the first 200 with currency THB; the second 409 portfolio_currency_locked
    test_data:
      input: [{ currency: "THB" }, { currency: "USD" }]
      expected: [200, 409]
  - id: TC-U-2026
    scenario: delete and restore keep the currency
    given: an empty portfolio P (THB), and an empty migrated portfolio Q (NULL)
    when: DELETE each, then POST /portfolios/restore with each snapshot
    then: the snapshots carry THB and null; the restored rows have THB and NULL
    test_data:
      input: [P, Q]
      expected: [THB, null]
  - id: TC-U-2027
    scenario: the auto-created Main takes the given currency
    given: an investor with no portfolios
    when: ensureDefaultPortfolio(tx, userId, "USD") inside a transaction
    then: one portfolio named Main with currency USD
    test_data:
      input: { currency: "USD" }
      expected: { name: "Main", currency: "USD" }
```

### T-004 — Transactions API: currency from the portfolio, and backup v8

```yaml
- title: Transactions API currency from the portfolio, and backup v8
- description: >
  In apps/api/src/modules/transactions per design.md §Add trade / §Edit trade: create (and POST
  /stocks firstBuy through addInTx) resolves the portfolio under lockPortfolios, creates Main
  with the stock's trading currency when the investor has none, refuses a portfolio with no
  currency (409 portfolio_currency_unset, extensions { portfolioId }), and writes the
  portfolio's currency; the existing currency_mismatch check still compares with the stock's
  other trades. A body with currency is 400 (from T-001). Update keeps the stored currency,
  including on a portfolio change. Restore and POST /portfolios/{id}/move are unchanged. In
  modules/exports emit BackupV8 (portfolio currency). Update the callers under Changed behaviour
  (API tests, scripts, e2e/lib helpers: apiAs.addPortfolio sends currency, default THB;
  portfolioFor(currency); the holding shorthand). Covers FR-006..FR-010, FR-013, NFR-002, NFR-004.
- agent: software-engineer-backend
- depends_on: [T-003]
- status: done
- size: M
```

#### Acceptance criteria

- [ ] No log line gains a price, fee, share count or portfolio name (the transactions privacy tests still pass)
- [ ] Every existing transactions, stocks, exports and portfolios test passes with the helpers updated (no assertion loosened)
- [ ] Coverage of `src/modules/{transactions,exports}/` stays at or above 85 %
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2030
    scenario: a trade takes its portfolio's currency
    given: a US stock S with no trades and portfolio P (THB)
    when: POST /stocks/S/transactions { type: buy, date: 2026-12-01, shares: "5", price: "4100", portfolioId: P }
    then: 201, transaction.currency THB, position in THB
    test_data:
      input: { type: "buy", date: "2026-12-01", shares: "5", price: "4100", portfolioId: "P" }
      expected: { status: 201, currency: "THB" }
  - id: TC-U-2031
    scenario: a currency in the body is refused
    given: stock S and portfolio P (USD)
    when: POST /stocks/S/transactions with currency "USD"
    then: 400 validation_failed, path currency; nothing written
    test_data:
      input: { type: "buy", date: "2026-12-01", shares: "1", price: "10", portfolioId: "P", currency: "USD" }
      expected: { status: 400, path: "currency" }
  - id: TC-U-2032
    scenario: a portfolio without a currency is refused
    given: stock S and migrated portfolio M (currency NULL)
    when: POST /stocks/S/transactions { ..., portfolioId: M }
    then: 409 portfolio_currency_unset, extensions { portfolioId: M }; nothing written
    test_data:
      input: { portfolioId: "M" }
      expected: { status: 409, code: "portfolio_currency_unset" }
  - id: TC-U-2033
    scenario: one currency per stock still holds
    given: stock S with a USD trade in portfolio A (USD), and portfolio B (THB)
    when: POST /stocks/S/transactions { ..., portfolioId: B }
    then: 409 currency_mismatch, extensions { currency: "USD" }
    test_data:
      input: { portfolioId: "B" }
      expected: { status: 409, code: "currency_mismatch", extensions: { currency: "USD" } }
  - id: TC-U-2034
    scenario: the first trade creates Main in the stock's currency
    given: an investor with no portfolios and a Thai stock T (THB)
    when: POST /stocks/T/transactions without portfolioId
    then: 201; GET /portfolios has one Main with currency THB; the trade is THB
    test_data:
      input: { type: "buy", date: "2026-12-01", shares: "100", price: "35" }
      expected: { main: { currency: "THB" }, trade: { currency: "THB" } }
  - id: TC-U-2035
    scenario: firstBuy on POST /stocks follows the portfolio
    given: portfolio P (USD) and portfolio M (NULL)
    when: POST /stocks (Thai stock) with firstBuy in P, then another with firstBuy in M
    then: the first 201 with the trade in USD; the second 409 portfolio_currency_unset and no stock created
    test_data:
      input: [{ firstBuy: { portfolioId: "P" } }, { firstBuy: { portfolioId: "M" } }]
      expected: [{ status: 201, currency: "USD" }, { status: 409, stockCreated: false }]
  - id: TC-U-2036
    scenario: editing or moving a trade keeps its currency
    given: a USD trade X of stock S in portfolio A (USD), portfolio B (THB) and portfolio M (NULL)
    when: PATCH X { portfolioId: B }, then PATCH X { portfolioId: M, price: "11" }
    then: both 200; X.currency stays USD
    test_data:
      input: [{ portfolioId: "B" }, { portfolioId: "M", price: "11" }]
      expected: [{ status: 200, currency: "USD" }, { status: 200, currency: "USD" }]
  - id: TC-U-2037
    scenario: a trade patch with currency is refused
    given: trade X
    when: PATCH X { currency: "THB" }
    then: 400 validation_failed, path currency
    test_data:
      input: { currency: "THB" }
      expected: { status: 400, path: "currency" }
  - id: TC-U-2038
    scenario: the backup is v8 with portfolio currencies
    given: portfolios P (USD) and M (NULL)
    when: GET /exports/backup.json
    then: formatVersion 8; the portfolios carry currency USD and null; BackupV8 parses it
    test_data:
      input: { portfolios: ["P:USD", "M:null"] }
      expected: { formatVersion: 8, currencies: ["USD", null] }
```

### T-005 — Web: currency in the portfolio dialog, cards and detail header

```yaml
- title: Web currency in the portfolio dialog, cards and detail header
- description: >
  Implement ux-design.md §Portfolio dialog and §Card and detail header in
  apps/web/src/features/portfolios: PortfolioDialog gains the Currency FieldSet + RadioGroup
  (required on create, nothing preselected; edit preselects; disabled with the locked hint when
  currency !== null && transactions > 0; the not-set hint for a migrated portfolio); the body
  sends currency on create and on edit only when changed; 409 portfolio_currency_locked shows on
  the field and switches to locked. Add an optional `action` prop (submits to /portfolios from
  other routes) and a `focus: 'currency'` option for Set currency. PortfolioCard and the detail
  header show an outline Badge (USD/THB) or italic "Currency not set" with a ghost Set currency
  button that opens Edit with returnFocusTo. The route action passes currency through. Add the
  portfolios i18n keys in en and th (translator-en-th pass). Covers FR-002, FR-003, FR-004 (web
  side), FR-011, FR-014, NFR-003.
- agent: react-vite-developer
- depends_on: [T-003]
- status: done
- size: M
```

#### Acceptance criteria

- [ ] Implemented per ux-design.md §Spec: Portfolio dialog and §Spec: Card and detail header
- [ ] The literal scan, the bundle-key test and `englishLeaks` in Thai pass (USD and THB allowlisted)
- [ ] Opening a dialog sends no request
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2040
    scenario: create needs a currency before any request
    given: the New portfolio dialog with name "Dime"
    when: press Create without picking a currency
    then: "Choose a currency." on the Currency group, focus on the first radio, no request sent
    test_data:
      input: { name: "Dime" }
      expected: { error: "Choose a currency.", requests: 0 }
  - id: TC-U-2041
    scenario: create sends the picked currency
    given: the New portfolio dialog
    when: type "Dime THB", pick THB, press Create
    then: one POST /portfolios with { name: "Dime THB", currency: "THB" }
    test_data:
      input: { name: "Dime THB", currency: "THB" }
      expected: { body: { name: "Dime THB", currency: "THB" } }
  - id: TC-U-2042
    scenario: a used portfolio shows the currency locked
    given: Edit for portfolio { currency: "USD", transactions: 3 }
    when: the dialog opens
    then: the USD radio is checked, both radios disabled, the group described by "Locked because this portfolio has trades."
    test_data:
      input: { currency: "USD", transactions: 3 }
      expected: { checked: "USD", disabled: true }
  - id: TC-U-2043
    scenario: a migrated portfolio can be given a currency
    given: Edit for portfolio { currency: null, transactions: 5 }
    when: pick THB and Save
    then: PATCH body is exactly { currency: "THB" }
    test_data:
      input: { currency: null, pick: "THB" }
      expected: { body: { currency: "THB" } }
  - id: TC-U-2044
    scenario: the lock race shows on the field
    given: Edit for portfolio { currency: "USD", transactions: 0 }, the server answers 409 portfolio_currency_locked
    when: pick THB and Save
    then: the field error text shows; the radios become disabled; the dialog stays open
    test_data:
      input: { status: 409, code: "portfolio_currency_locked" }
      expected: { fieldError: true, disabled: true }
  - id: TC-U-2045
    scenario: cards show the currency or the not-set state
    given: /portfolios with Dime (USD) and Main (null)
    when: the page renders
    then: Dime's card has a USD badge; Main's card has "Currency not set" and a Set currency button that opens Edit with the Currency group focused, and focus returns to the button on Cancel
    test_data:
      input: [{ name: "Dime", currency: "USD" }, { name: "Main", currency: null }]
      expected: { badge: "USD", notSet: "Main" }
```

### T-006 — Web: trade dialog and first-buy card without currency

```yaml
- title: Web trade dialog and first-buy card without currency
- description: >
  Implement ux-design.md §Transaction dialog and §Add stock first-buy card. In
  features/transactions: PortfolioChoice gains currency and transactions; remove the Currency
  FieldSet; FormValues, FIELD_ORDER, TransactionField, emptyValues, createBody and patchBody drop
  currency; currency is derived per design.md §Web Design (edit = stored, no portfolios = stock
  currency, else the picked portfolio's, null when unset); Portfolio options show "name · USD" or
  "Currency not set"; the not-set problem (with Set currency opening the nested PortfolioDialog,
  action /portfolios, focus currency) and the mismatch problem show on the Portfolio field as soon
  as the pick is made and block Save; server 409 currency_mismatch and portfolio_currency_unset map
  to the same field; no addon or preview while the currency is unknown; the Main hint names the
  currency. In features/stocks remove the Cost currency radios and costCurrency from the form
  values; costCurrencyOf follows the picked portfolio (market when there are none); the not-set
  problem blocks Save stock. Remove the dropped i18n keys and add the new ones (en, th). Update the
  existing transaction and first-buy tests that pick a currency. Covers FR-005, FR-007, FR-008,
  FR-009, FR-010 (web side), FR-014, NFR-003.
- agent: react-vite-developer
- depends_on: [T-004, T-005]
- status: done
- size: M
```

#### Acceptance criteria

- [ ] Implemented per ux-design.md §Spec: Transaction dialog and first-buy card
- [ ] No request body from either form contains `currency`
- [ ] After Set currency saves, the trade dialog keeps every typed value and focus returns to the Portfolio select
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2050
    scenario: the dialog has no Currency field
    given: Add trade for a stock with no trades and portfolios Dime (USD), Dime THB (THB)
    when: the dialog opens
    then: no radio group named Currency; the Portfolio options read "Dime · USD" and "Dime THB · THB"
    test_data:
      input: { portfolios: [["Dime", "USD"], ["Dime THB", "THB"]] }
      expected: { currencyGroup: false, options: ["Dime · USD", "Dime THB · THB"] }
  - id: TC-U-2051
    scenario: the symbol and preview follow the picked portfolio
    given: Add trade with shares 5 and price 4100
    when: pick Dime THB, then Dime
    then: the price addon reads ฿ then $; the preview average uses the same symbol
    test_data:
      input: { picks: ["Dime THB", "Dime"] }
      expected: { addons: ["฿", "$"] }
  - id: TC-U-2052
    scenario: an unset portfolio blocks the save
    given: Add trade with portfolio Main (currency null) picked and valid values
    when: press Add trade
    then: "Set a currency for Main first." on the Portfolio field with a Set currency button; no addon, no preview; no request; focus on the Portfolio select
    test_data:
      input: { portfolio: { name: "Main", currency: null } }
      expected: { requests: 0, problem: "Set a currency for Main first." }
  - id: TC-U-2053
    scenario: a mismatched portfolio is flagged on pick
    given: a stock whose trades are in USD; portfolio Dime THB (THB)
    when: pick Dime THB
    then: the mismatch text naming USD and THB shows at once; Add trade sends nothing
    test_data:
      input: { logCurrency: "USD", portfolio: "Dime THB" }
      expected: { problemShownOnPick: true, requests: 0 }
  - id: TC-U-2054
    scenario: Set currency keeps the typed trade
    given: Add trade with Main (null) picked, shares 5, price 4100 typed
    when: press Set currency, pick THB, Save, and the re-read brings Main with THB
    then: the nested dialog closes; the problem is gone; shares and price still read 5 and 4100; focus on the Portfolio select; the addon reads ฿
    test_data:
      input: { shares: "5", price: "4100", pick: "THB" }
      expected: { shares: "5", price: "4100", addon: "฿" }
  - id: TC-U-2055
    scenario: create and patch bodies carry no currency
    given: createBody and patchBody
    when: built from a valid input, and from an edit that changes the portfolio
    then: neither has a currency key
    test_data:
      input: { type: "buy", shares: "5", price: "10" }
      expected: { hasCurrency: false }
  - id: TC-U-2056
    scenario: editing uses the trade's own currency, and a move shows no problem
    given: Edit trade of a USD trade, portfolios Dime (USD) and Dime THB (THB)
    when: pick Dime THB
    then: the addon stays $; no Portfolio problem; Save sends { portfolioId }
    test_data:
      input: { entryCurrency: "USD", pick: "Dime THB" }
      expected: { addon: "$", problem: false }
  - id: TC-U-2057
    scenario: the first-buy card follows the portfolio and has no Cost currency
    given: Add stock (market US) with "I bought this stock" ticked and portfolios Dime THB (THB) and Main (null)
    when: pick Dime THB, then Main, then press Save stock
    then: no Cost currency group; addon ฿ for Dime THB; for Main the not-set problem and no request
    test_data:
      input: { market: "US", picks: ["Dime THB", "Main"] }
      expected: { costCurrencyGroup: false, addon: "฿", requestsAfterMain: 0 }
  - id: TC-U-2058
    scenario: with no portfolios Main follows the stock's currency
    given: Add trade on a Thai stock and no portfolios
    when: the dialog opens
    then: the option "Main (new)" with a hint naming THB; the addon reads ฿
    test_data:
      input: { stockCurrency: "THB", portfolios: [] }
      expected: { hintNames: "THB", addon: "฿" }
```

### T-007 — Design test cases — portfolio currency

```yaml
- title: Design test cases — portfolio currency
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 2000 range
  (TC-A-20xx API, TC-C-20xx component, TC-E-20xx E2E), after the TC-U ids used above. Must
  cover every FR and NFR; the portfolio currency by state transition (NULL, set and empty, set and
  used, deleted, restored); the trade currency by decision table (portfolio USD/THB/NULL x stock
  log empty/USD/THB x add/edit/move/restore/first buy/no portfolios); the lock race (currency
  change vs trade add) and the migration on populated data (no row changes); two-user
  isolation; log privacy; the backup v8 shape; the nested Set currency flow; 360 px,
  keyboard-only and Thai paths; the axe states listed in ux-design.md §Accessibility Audit.
  Save as docs/features/portfolios/v1.1/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: done
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-014 and NFR-001 to NFR-004 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-008 — Automate tests — portfolio currency

```yaml
- title: Automate tests — portfolio currency
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-007 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation. E2E specs are e2e/pc-*.spec.ts
  (pc-portfolios, pc-trades, pc-a11y, pc-responsive, pc-keyboard) with e2e/lib/pc.ts
  (seedPcA: Dime USD, Dime THB, a migrated Main with currency NULL set through SQL, stocks with
  USD and THB logs) and PC_STATES in four variants (light, dark, Thai light, Thai dark; fresh:
  true for states that write). Add e2e/quick-map.json entries so features/portfolios/ and
  features/transactions/ also select pc-*. Add pnpm test:report:pc
  (scripts/portfolio-currency-report.mjs), write docs/features/portfolios/v1.1/test-report.md,
  and update CLAUDE.md (portfolio currency, the 409 codes, BackupV8, the removed trade currency,
  commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007]
- status: blocked
- blocked_reason: full gate on 3ee4288 failed once - vcm-perf TC-E-1333 move p95 2500.15 ms vs 2500 ms budget (passed alone 3 of 3 at 2147-2240 ms); needs an owner decision on a quiet-machine re-run or a wider budget
- size: M
```

#### Acceptance criteria

- [ ] All TC-* from T-007 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 95 % lines for `packages/domain`, 85 % for `apps/api/src/modules/{portfolios,transactions,exports}` and 70 % for `apps/web/src/features`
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
