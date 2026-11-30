---
version: 2.0
status: active
date: 2026-11-30
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Value Chains — Managed chains and membership editing

Builds [requirements.md](requirements.md) per [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows the test gate (green before, green
after, then human review). The gate is the **Investhesis gate** in `CLAUDE.md` (Tests and the
Investhesis gate), run from the repo root: `pnpm db:start && pnpm db:reset`, `pnpm test:supabase`,
`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (with `E2E_WEB_PORT`
when 5173 is taken). `.claude/rules/test-gate.md` still lists Pacta's commands (carried work in
`docs/todo.md`).

**Test ids.** This slice uses the **1300 range** (1200 is taken by the Faster Test Suite plan):
`TC-U-13xx` in the task contracts below, and `TC-A-13xx`, `TC-C-13xx`, `TC-E-13xx` from
[T-011](#t-011--design-test-cases--value-chains-v20). Every test title starts with its id.

**Keeping `main` green while the model changes.** Each commit must pass the whole gate, including
the E2E suites of earlier slices that read `valueChain` and `valueChainPosition`. So the switch
happens in steps ([design.md, Conversion](design.md#conversion)):

1. [T-002](#t-002--database-chains-tables-and-conversion) adds the tables and converts the data;
   the old columns stay.
2. From [T-003](#t-003--chains-api-chain-and-membership-routes) on, every membership write also
   **mirrors** the stock's first membership (by chain order) into the old columns
   (`mirrorLegacyColumns(tx, userId, stockIds)`), so the columns never disagree with the tables.
3. From [T-004](#t-004--stocks-api-memberships-on-every-stock) on, the API **reads** only the
   tables. A `Stock` carries `chains` **and** the legacy `valueChain` / `valueChainPosition`
   (derived from the first membership); requests take `chains` or the legacy pair;
   `POST /chains/rename` is an adapter on the tables.
4. The web switches in [T-006](#t-006--web-chain-lenses-and-filters-by-id) to
   [T-009](#t-009--web-stock-form-stock-page-and-import-preview).
5. [T-010](#t-010--switch-over-drop-the-old-columns-and-compatibility-code) adds the second
   migration (idempotent re-conversion, then drop), removes the mirror, the legacy fields and the
   rename adapter.

**Domain changes made by the web agent.** `groupChains`, the two chain lenses and the filter
labels are read only by the web (the API does not group or filter), so T-006 and T-007 change
them in `packages/domain` together with their web callers; the API compiles against them
unchanged.

## Summary

- **Total tasks** — 12 (10 engineering, 1 test design, 1 test automation)
- **Estimated effort** — about 11 days of agent work (S ≈ 0.4 day, M ≈ 0.75 day, L ≈ 1.5 days);
  about 8 days elapsed with the API and web lanes in parallel
- **Critical path** — [T-001](#t-001--domain-chain-schemas-cell-format-and-edit-rules) →
  [T-002](#t-002--database-chains-tables-and-conversion) →
  [T-003](#t-003--chains-api-chain-and-membership-routes) →
  [T-004](#t-004--stocks-api-memberships-on-every-stock) →
  [T-006](#t-006--web-chain-lenses-and-filters-by-id) →
  [T-007](#t-007--web-manage-chains-on-the-chains-page) →
  [T-008](#t-008--web-add-move-and-remove-stocks-in-a-chain) →
  [T-010](#t-010--switch-over-drop-the-old-columns-and-compatibility-code) →
  [T-012](#t-012--automate-tests--value-chains-v20)
- **Parallel lanes** — [T-011](#t-011--design-test-cases--value-chains-v20) starts at once.
  T-001 and T-002 can run together (T-002's key test imports `chainKey`, which exists already).
  After T-004: API [T-005](#t-005--imports-and-exports-with-many-chains) beside web T-006; after
  T-006: web T-007 (then T-008) beside web
  [T-009](#t-009--web-stock-form-stock-page-and-import-preview) (needs T-005 for the preview).

## Tasks

### T-001 — Domain: chain schemas, cell format and edit rules

```yaml
- title: Add the managed-chain schemas, limits, cell format, decideEdit and BackupV3 (additive)
- description: >
  In packages/domain/src/chains.ts implement design.md §Shared rules, additively (nothing that
  exists today is removed or changes behaviour in this task): CHAIN_POSITIONS, the Position type,
  CHAIN_LIMITS; ChainName (the v1.0 value-chain name rule) and ChainDescription (CRLF→LF, trim,
  0..500 code points, '' → null, NUL rejected); strict Zod ChainInput, ChainPatch (at least one of
  name/description), ChainMove, ChainAddStocks (1..200 unique uuids), ChainRemoveStocks,
  MembershipPatch, ChainRestore, StockChainRef (by chainId or by name), StockChains (0..20 refs,
  no two refs to the same chainId or chainKey); the StockChain type; parseChainCell and
  formatChainCell (split on ';', position after the LAST '>', position matched ignoring case,
  'None' → null); decideEdit({ chain, name, description, chains }) → invalid | unchanged | edit |
  merge { target, targetCount, overlap }. In export.ts add BackupV3 (Backup stays BackupV2 until
  T-005). Messages in messages.ts: chainExists, chainLimit, stockChainLimit,
  chainDescriptionLength, chainDuplicateRef, chainUnknownPosition, chainPositionConflict.
  Export everything from index.ts. Covers FR-201, FR-202, FR-206 (rules), FR-214 (cell), FR-216
  (backup shape).
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Web and API can import every new name from `@investhesis/domain`; erasable syntax, `.ts` relative imports
- [ ] Every existing domain, API and web test passes unchanged
- [ ] Unknown keys fail with the key as the issue path in every new strict schema
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95% lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1300
    scenario: ChainInput trims the name and normalises the description
    given: ChainInput
    when: parsing { name: "  EV Batteries ", description: " Cells\r\nand packs  " }, then { name: "EV", description: "   " }
    then: name "EV Batteries", description "Cells\nand packs"; second description null
    test_data:
      input: [{ name: "  EV Batteries ", description: " Cells\r\nand packs  " }, { name: "EV", description: "   " }]
      expected: [{ name: "EV Batteries", description: "Cells\nand packs" }, { name: "EV", description: null }]
  - id: TC-U-1301
    scenario: name and description limits count code points
    given: ChainInput
    when: parsing a 60-code-point name of "𝔸" (120 UTF-16 units), a 61-code-point name, a 500 and a 501 code-point description, a name "a\u0000b"
    then: 60 and 500 pass; 61 fails on name, 501 fails on description with chainDescriptionLength; NUL fails on name
    test_data:
      input: ["𝔸"x60, "𝔸"x61, "ก"x500, "ก"x501, "a\u0000b"]
      expected: [ok, error name, ok, error description, error name]
  - id: TC-U-1302
    scenario: ChainPatch needs a field and rejects unknown keys
    given: ChainPatch
    when: parsing {}, { merge: true }, { description: null }, { name: "X", colour: "red" }
    then: {} and { merge: true } fail (a name or description is required); { description: null } passes; colour fails with path ["colour"]
    test_data:
      input: [{}, { merge: true }, { description: null }, { name: "X", colour: "red" }]
      expected: [error, error, ok, error path colour]
  - id: TC-U-1303
    scenario: ChainAddStocks bounds and uniqueness
    given: ChainAddStocks
    when: parsing 0 ids, 1 id, 200 ids, 201 ids, two equal ids, position "Sideways"
    then: 0 fails, 1 and 200 pass, 201 fails, duplicates fail, unknown position fails; position null passes
    test_data:
      input: [[], [u1], 200 uuids, 201 uuids, [u1, u1], { position: "Sideways" }]
      expected: [error, ok, ok, error, error, error]
  - id: TC-U-1304
    scenario: StockChains refuses two refs to the same chain
    given: StockChains
    when: parsing [{ chainId: c1 }, { chainId: c1 }], [{ name: "AI & Semis" }, { name: " ai & semis" }], 21 distinct names, [{ chainId: c1, name: "X" }]
    then: first two fail with chainDuplicateRef at the second ref; 21 fails with stockChainLimit; a ref with both chainId and name fails
    test_data:
      input: as given
      expected: [error chains.1, error chains.1, error chains, error chains.0]
  - id: TC-U-1305
    scenario: parseChainCell reads pairs, bare names and None
    given: parseChainCell
    when: called with "AI & Semis > Upstream; Gaming>midstream ;Cloud; Oil > None"
    then: four refs in order with positions Upstream, Midstream, null, null and no errors
    test_data:
      input: "AI & Semis > Upstream; Gaming>midstream ;Cloud; Oil > None"
      expected: [{ name: "AI & Semis", position: Upstream }, { name: Gaming, position: Midstream }, { name: Cloud, position: null }, { name: Oil, position: null }]
  - id: TC-U-1306
    scenario: parseChainCell keeps '>' inside a name and reports bad positions
    given: parseChainCell
    when: called with "A > B > Downstream; Chips > Sideways; ;  "
    then: refs [{ name: "A > B", position: Downstream }]; error chainUnknownPosition("Sideways") for the second part; empty parts ignored
    test_data:
      input: "A > B > Downstream; Chips > Sideways; ;  "
      expected: { refs: [{ name: "A > B", position: Downstream }], errors: [chainUnknownPosition Sideways] }
  - id: TC-U-1307
    scenario: formatChainCell round-trips through parseChainCell
    given: chains [{ name: "AI & Semis", position: Upstream }, { name: Cloud, position: null }]
    when: formatChainCell then parseChainCell
    then: "AI & Semis > Upstream; Cloud" and the same refs back
    test_data:
      input: as given
      expected: "AI & Semis > Upstream; Cloud"
  - id: TC-U-1308
    scenario: decideEdit tells edit, case-only rename, merge and unchanged apart
    given: chains AI semis (id a, 3 stocks: s1 s2 s3) and AI & Semis (id b, 12 stocks incl. s3)
    when: decideEdit on a with name "AI semis" + same description; "AI Semis"; "ai & semis"; ""
    then: unchanged; edit (case-only); merge { target b, targetCount 12, overlap 1 }; invalid
    test_data:
      input: as given
      expected: [unchanged, edit, merge b 12 1, invalid]
  - id: TC-U-1309
    scenario: BackupV3 accepts chains and memberships and rejects the old stock fields
    given: a V3 document with one chain and one stock whose chains = [{ chainId, position: null, addedAt }]
    when: BackupV3.parse, then with the stock carrying valueChain
    then: first passes; second fails with path stocks.0.valueChain; formatVersion 2 fails
    test_data:
      input: as given
      expected: [ok, error stocks.0.valueChain, error formatVersion]
```

**Notes** — `decideEdit` counts stocks from the `chains` it is given (`stockCount`, member ids
when known); the web passes `GET /chains` plus the loaded stocks, the API passes the locked rows.

### T-002 — Database: chains tables and conversion

```yaml
- title: Migration for app.chains and app.chain_stocks with the data conversion; Drizzle typings
- description: >
  Add supabase/migrations/<ts>_managed_chains.sql per design.md §Data Model and §Conversion:
  both tables with their checks, composite foreign keys, the deferred unique order constraint,
  the name_key unique constraint, the chain_stocks_stock index, RLS on with no policy, and the
  conversion (chains per user and lower(btrim) key, title = earliest-created stock's spelling,
  order = stock count desc then title in C collation, memberships with position or null). The
  old stock columns stay (they are dropped in T-010). Hand-write apps/api/src/db/schema/chains.ts
  (Drizzle) and extend schema.drift.test.ts. Constraint tests in
  apps/api/src/db/chains.constraints.test.ts; migration tests on populated data in
  scripts/chains-migration.test.ts (pnpm test:supabase): apply on a database seeded before the
  migration and compare. Covers FR-201, FR-202, FR-203, NFR-204, NFR-205 (database part).
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies every migration from empty; the drift test passes
- [ ] The tables are not reachable through the Data API (`anon`/`authenticated` get permission denied), as TC-A-106 proves for the other tables
- [ ] After the conversion, `groupChains` over the old columns and over the new tables gives the same chains, lanes, counts and values for the seeded dataset (titles and membership equal; order equal to the v1.0 all-stocks order)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1310
    scenario: a chain name key is unique per user, not across users
    given: user A has chain name_key "ai & semis"
    when: inserting another A chain with key "ai & semis", and a B chain with the same key
    then: the A insert fails on chains_user_key; the B insert succeeds
    test_data:
      input: as given
      expected: [unique violation, ok]
  - id: TC-U-1311
    scenario: a membership cannot join one user's stock to another user's chain
    given: chain c of user A, stock s of user B
    when: inserting chain_stocks (c, s, user_id A) and (c, s, user_id B)
    then: both fail with a foreign key violation (23503)
    test_data:
      input: as given
      expected: [23503, 23503]
  - id: TC-U-1312
    scenario: order is unique per user but swappable inside a transaction
    given: A's chains x (order 0) and y (order 1)
    when: in one transaction set x=1, y=0; then outside a transaction set y=1
    then: the swap commits; the single update fails at commit with chains_user_order
    test_data:
      input: as given
      expected: [ok, unique violation]
  - id: TC-U-1313
    scenario: checks on name, description and position
    given: the chains and chain_stocks tables
    when: inserting name " x" (untrimmed), name of 61 chars, description '', position 'None'
    then: each fails its check constraint
    test_data:
      input: as given
      expected: [check violation x4]
  - id: TC-U-1314
    scenario: deleting a stock or a chain cascades to memberships only
    given: chain c with stocks s1, s2
    when: delete s1, then delete c
    then: after the first, c has one membership and c exists; after the second, no membership is left and s2 exists
    test_data:
      input: as given
      expected: [c members [s2], s2 exists with no membership]
  - id: TC-U-1315
    scenario: conversion groups names by key and titles with the earliest-created spelling
    given: before the migration, user A stocks s1 "ai & semis" (2026-01-01, Midstream), s2 "AI & Semis" (2026-02-01, Upstream), s3 " Oil & Gas " (None), s4 no chain; user B s5 "AI & Semis"
    when: the migration runs
    then: A has chains "ai & semis" (order 0, members s1 Midstream, s2 Upstream) and "Oil & Gas" (order 1, s3 null); B has "AI & Semis" (order 0); s4 has no membership
    test_data:
      input: as given
      expected: { A: [{ name: "ai & semis", order: 0 }, { name: "Oil & Gas", order: 1 }], B: [{ name: "AI & Semis", order: 0 }] }
  - id: TC-U-1316
    scenario: conversion order is size, then title in code-unit order
    given: user A with chains "beta" (2 stocks), "Alpha" (2 stocks), "Zed" (3 stocks)
    when: the migration runs
    then: order Zed 0, Alpha 1, beta 2
    test_data:
      input: as given
      expected: [Zed, Alpha, beta]
  - id: TC-U-1317
    scenario: the SQL key equals the domain chainKey for the sentinel names
    given: names "AI & Semis", "ÉNERGIE", "Ölgesellschaft", "น้ำมันและก๊าซ", "Mixed Ünïcode"
    when: the migration stores name_key and chainKey(name) is computed in TypeScript
    then: they are equal for every name
    test_data:
      input: as given
      expected: equal x5
```

**Notes** — `scripts/chains-migration.test.ts` needs a database at the migration before this one:
apply migrations up to `*_user_language.sql` into a scratch schema or a second local database
(`supabase db reset --version`), seed, then apply this file. Record the approach in the test
file header.

### T-003 — Chains API: chain and membership routes

```yaml
- title: Chains module routes for chains and memberships, with the per-user lock
- description: >
  Rewrite apps/api/src/modules/chains per design.md §API Contracts (routes → service →
  repository): GET /chains, POST /chains, PATCH /chains/{id} (edit, case-only rename, merge with
  the 409 guard and overlap), POST /chains/{id}/move, DELETE /chains/{id} (returns ChainRestore),
  POST /chains/restore, POST /chains/{id}/stocks, POST /chains/{id}/stocks/remove,
  PATCH /chains/{id}/stocks/{stockId}, DELETE /chains/{id}/stocks/{stockId}. chain-lock.ts:
  lockChains(tx, userId) = pg_advisory_xact_lock(hashtextextended('chains:' || userId, 0)) taken
  by every write; dense sort_order maintained on create, move, delete, merge, restore. Limits
  from CHAIN_LIMITS. resolveChains(tx, userId, refs) (ids or names; names matched by chainKey,
  missing ones created at the end, in ref order) and replaceMemberships(tx, userId, stockId,
  refs) for T-004 and T-005. mirrorLegacyColumns(tx, userId, stockIds) after every membership
  write (see the plan intro). Keep POST /chains/rename working on the old columns (T-004 turns it
  into an adapter). AppDeps.chainsRepo stays the fault seam. REDACT_PATHS gains description and
  chain names; routes log ids and counts only. Covers FR-201, FR-205..FR-210, NFR-201, NFR-203,
  NFR-205, NFR-206.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every route needs a token (401 otherwise) and answers 404 for another user's chain or stock id
- [ ] Every write is one transaction under the per-user lock; a fault injected through `chainsRepo` mid-merge or mid-delete leaves the data unchanged
- [ ] Two concurrent `POST /chains` with the same key end with one chain and one `409 chain_exists`; ten concurrent creates give orders 0..9 with no gap
- [ ] After every membership write the old columns equal the first membership by chain order (or null)
- [ ] No chain name, description or amount reaches a log line (sentinel test)
- [ ] The module's line coverage is at least 85%
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1320
    scenario: create appends to the order and refuses a taken key
    given: user with chains "AI & Semis" (0) and "Oil" (1)
    when: POST /chains { name: "EV Batteries", description: "Cells" }, then POST /chains { name: " ai & semis " }
    then: 201 with order 2 and stockCount 0; then 409 chain_exists with existingId and existingName "AI & Semis"
    test_data:
      input: as given
      expected: [201 { order: 2 }, 409 chain_exists]
  - id: TC-U-1321
    scenario: the 200-chain limit
    given: a user with 200 chains
    when: POST /chains { name: "One more" }
    then: 409 chain_limit and still 200 chains
    test_data:
      input: 200 chains
      expected: 409 chain_limit
  - id: TC-U-1322
    scenario: PATCH edits the description and renames by case only
    given: chain "ai semis" (id a)
    when: PATCH /chains/a { name: "AI Semis", description: "Chips" }
    then: 200 { chain: { name: "AI Semis", description: "Chips" }, merged: null }; name_key unchanged
    test_data:
      input: as given
      expected: { name: "AI Semis", merged: null }
  - id: TC-U-1323
    scenario: merge needs the flag and keeps the target's position for shared stocks
    given: chain a "AI semis" with s1 Upstream, s3 Midstream; chain b "AI & Semis" (order 0, no description) with s2, s3 Downstream; a has description "old" and order 1; chain c at order 2
    when: PATCH /chains/a { name: "AI & Semis" }, then the same with merge true
    then: first 409 chain_exists { existingId b, existingCount 2, overlap 1 }; second 200 { chain: b with description "old", merged: { fromId a, moved 1, overlap 1 } }; b holds s1 Upstream, s2, s3 Downstream; a is gone; c is now order 1
    test_data:
      input: as given
      expected: [409 overlap 1, 200 moved 1, orders [b 0, c 1]]
  - id: TC-U-1324
    scenario: move swaps with the neighbour and is a no-op at the ends
    given: chains x 0, y 1, z 2
    when: POST /chains/y/move { direction: "up" }; POST /chains/y/move { direction: "up" }; POST /chains/z/move { direction: "down" }
    then: 200 { order 0 } (y 0, x 1, z 2); 200 { order 0 } unchanged; 200 { order 2 } unchanged
    test_data:
      input: as given
      expected: [[y, x, z], [y, x, z], [y, x, z]]
  - id: TC-U-1325
    scenario: delete returns a snapshot and restore puts it back in place
    given: chains x 0, y 1 (description "d", members s1 Upstream, s2 null), z 2
    when: DELETE /chains/y, then POST /chains/restore with the answer
    then: delete 200 with the snapshot and z becomes order 1; restore 201 { members 2, skipped 0 } and orders are x 0, y 1, z 2 with y's id, description and positions as before
    test_data:
      input: as given
      expected: [snapshot y, restored y at 1]
  - id: TC-U-1326
    scenario: restore refuses a taken name or an existing id, and skips deleted stocks
    given: the snapshot of y; then a new chain " Y " was created; separately s2 was deleted
    when: POST /chains/restore after the create; after the stock delete; twice in a row
    then: 409 chain_exists; 201 { members 1, skipped 1 }; second call 409 chain_restored
    test_data:
      input: as given
      expected: [409 chain_exists, 201 skipped 1, 409 chain_restored]
  - id: TC-U-1327
    scenario: add stocks is all or nothing and keeps existing members
    given: chain c with s1 Upstream; user stocks s2, s3; another user's stock t1
    when: POST /chains/c/stocks { stockIds: [s1, s2, s3], position: "Midstream" }; then { stockIds: [s2, t1], position: null }
    then: 200 { added: [s2, s3], alreadyIn: [s1] } with s1 still Upstream; second 404 not_found and nothing added
    test_data:
      input: as given
      expected: [200 added 2, 404]
  - id: TC-U-1328
    scenario: the 20-chains-per-stock limit on add
    given: stock s in 20 chains, chain c without s
    when: POST /chains/c/stocks { stockIds: [s], position: null }
    then: 409 stock_chain_limit with stockIds [s]
    test_data:
      input: as given
      expected: 409 stock_chain_limit
  - id: TC-U-1329
    scenario: move and remove one membership, with the legacy mirror
    given: s in chains a (order 0, Upstream) and b (order 1, Midstream)
    when: PATCH /chains/a/stocks/s { position: "Downstream" }; DELETE /chains/a/stocks/s; DELETE /chains/b/stocks/s
    then: 200 position Downstream and the stock's old columns read (a, Downstream); 200 { position: "Downstream" } and old columns read (b, Midstream); then old columns null
    test_data:
      input: as given
      expected: [(a, Downstream), (b, Midstream), (null, null)]
  - id: TC-U-1330
    scenario: resolveChains reuses by key and creates missing chains in ref order
    given: user with chain "AI & Semis" (id a, order 0)
    when: resolveChains(tx, user, [{ name: "ai & semis" }, { name: "Gaming" }, { chainId: a }, { name: "Cloud" }])
    then: ids [a, new Gaming (order 1), a, new Cloud (order 2)]; an unknown chainId throws validation at chains.<i>.chainId
    test_data:
      input: as given
      expected: [a, gaming@1, a, cloud@2]
  - id: TC-U-1331
    scenario: concurrent creates and the lock
    given: a user with no chains
    when: 10 parallel POST /chains with names c0..c9, and 2 parallel POST /chains "Same"
    then: orders 0..10 assigned without gaps or duplicates; exactly one "Same" (201) and one 409
    test_data:
      input: as given
      expected: { orders: [0..10], same: [201, 409] }
```

### T-004 — Stocks API: memberships on every stock

```yaml
- title: Stocks read and write memberships; compatibility fields; rename adapter
- description: >
  In apps/api/src/modules/stocks read each stock's memberships (one aggregate per stock, ordered
  by chain order) and return Stock.chains: StockChain[] plus the legacy valueChain /
  valueChainPosition derived from the first membership (removed in T-010). POST and PATCH accept
  chains: StockChainRef[] (StockInput/StockPatch gain an optional chains field; PATCH: absent
  keeps, array replaces, [] clears) or the legacy pair (valueChain set → exactly that one chain
  with that position, created if missing; valueChain null → no chains); both in one body is 400.
  Writes go through resolveChains and replaceMemberships inside the stock transaction, then
  mirrorLegacyColumns; stocks.updated_at moves only when the set changed. The import confirm path
  writes its rows' legacy valueChain through the same function, so imports keep their chains.
  Exports read the derived legacy fields (unchanged output). POST /chains/rename becomes an
  adapter: find the chain by chainKey(from) (404 chain_not_found), apply the PATCH /chains/{id}
  rename/merge logic (409 chain_exists with existingName and existingCount), answer
  { name, changed, merged } as before. valueChain and valueChainPosition leave LENS_FIELDS.
  Covers FR-202, FR-212 (API), NFR-203, NFR-205.
- agent: software-engineer-backend
- depends_on: [T-001, T-002, T-003]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every existing API, web and E2E test passes unchanged (the compatibility shape holds the old contract)
- [ ] `GET /stocks` for 500 stocks with 2,000 memberships stays within the Stock Lists latency bar (logged p95)
- [ ] A stock save with chains that fails (a fault after the memberships are written) leaves no new chain and no membership
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1340
    scenario: a stock carries its chains in chain order plus the legacy pair
    given: chains a (order 1) and b (order 0); stock s in a Upstream and b no position
    when: GET /stocks/s
    then: chains [{ chainId: b, name, order: 0, position: null }, { chainId: a, order: 1, position: Upstream }]; valueChain = b's name, valueChainPosition null
    test_data:
      input: as given
      expected: { chains: [b, a], valueChain: b.name, valueChainPosition: null }
  - id: TC-U-1341
    scenario: create with chains by id and by name
    given: chain a "AI & Semis"
    when: POST /stocks { …, chains: [{ chainId: a, position: "Upstream" }, { name: "Gaming", position: "Midstream" }] }
    then: 201; a new chain Gaming at the end of the order; the stock in both with those positions
    test_data:
      input: as given
      expected: 201 chains [a Upstream, Gaming Midstream]
  - id: TC-U-1342
    scenario: PATCH chains replaces the set; absent keeps; [] clears
    given: stock s in a Upstream and b
    when: PATCH { name: "New name" }; PATCH { chains: [{ chainId: b, position: "Integrated" }] }; PATCH { chains: [] }
    then: chains unchanged and updated_at moves for the name only; then only b Integrated; then none and legacy fields null
    test_data:
      input: as given
      expected: [[a, b], [b Integrated], []]
  - id: TC-U-1343
    scenario: the legacy pair maps to one membership
    given: stock s in chains a and b
    when: PATCH { valueChain: "Oil & Gas", valueChainPosition: "Upstream" }; PATCH { valueChain: null }
    then: s is only in a new or existing "Oil & Gas" Upstream; then in no chain
    test_data:
      input: as given
      expected: [[Oil & Gas Upstream], []]
  - id: TC-U-1344
    scenario: chains and the legacy pair together, unknown id, duplicates
    given: a user's stock
    when: PATCH { chains: [], valueChain: "X" }; PATCH { chains: [{ chainId: <random uuid> }] }; PATCH { chains: [{ name: "A" }, { name: "a" }] }
    then: 400 validation_failed; 400 at chains.0.chainId; 400 at chains.1
    test_data:
      input: as given
      expected: [400, 400 chains.0.chainId, 400 chains.1]
  - id: TC-U-1345
    scenario: the rename adapter keeps the v1.0 contract on the tables
    given: chains "AI semis" (s1, s2) and "AI & Semis" (s3)
    when: POST /chains/rename { from: "ai semis", to: "AI & Semis" }, then with merge true, then { from: "nope", to: "x" }
    then: 409 chain_exists { existingName "AI & Semis", existingCount 1 }; 200 { name: "AI & Semis", changed: 2, merged: true }; 404 chain_not_found
    test_data:
      input: as given
      expected: [409, 200 changed 2 merged true, 404]
  - id: TC-U-1346
    scenario: an import keeps writing chains through memberships
    given: a CSV row with value_chain "EV" and value_chain_position "Downstream" for a new ticker
    when: POST /imports (skip mode)
    then: the stock exists in chain "EV" (created) at Downstream and GET /stocks shows valueChain "EV"
    test_data:
      input: as given
      expected: chains [EV Downstream]
```

### T-005 — Imports and exports with many chains

```yaml
- title: value_chains import column, preview of new chains, export columns and BackupV3
- description: >
  Domain: TEMPLATE_COLUMNS gains value_chains (after value_chain_position); canonicaliseRow
  returns chains: StockChainRef[] built from the old pair and the value_chains cell (union by
  chainKey, value_chains wins with the chainPositionConflict warning; parse errors make the row an
  error row; more than 20 is an error); exportRow writes value_chain / value_chain_position from
  the first chain and value_chains with formatChainCell (ExportableStock gains chains);
  Backup = BackupV3. API: the preview returns newChains (names not matching any chain of the
  user by chainKey, first spelling, file order); confirm resolves and creates chains under the
  lock inside the confirm transaction after the list step and before the stocks, writes
  memberships through replaceMemberships (update mode replaces the set only when the row has a
  non-empty chain cell), answers chainsCreated, and never exceeds the 200-chain limit (409
  chain_limit, nothing written). The templates' example rows fill value_chains. Exports:
  backup.json is BackupV3 (chains, stock memberships; legacy stock fields not written),
  backup.csv and the web CSV use the new columns. Covers FR-214, FR-216.
- agent: software-engineer-backend
- depends_on: [T-004]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The prototype CSV fixture imports exactly as before (same stocks, chains and positions)
- [ ] An export → import round trip of a user with stocks in several chains recreates the same memberships
- [ ] The backup snapshot test (repeatable read) still holds with the chains tables
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1350
    scenario: canonicaliseRow merges the old pair and the list column
    given: a row with value_chain "AI & Semis", value_chain_position "Upstream", value_chains "Gaming > Midstream; ai & semis > Downstream"
    when: canonicaliseRow
    then: chains [{ name: "Gaming", Midstream }, { name: "ai & semis", Downstream }] (one AI chain), warning chainPositionConflict("AI & Semis")
    test_data:
      input: as given
      expected: { chains: 2, warnings: [chainPositionConflict] }
  - id: TC-U-1351
    scenario: a bad cell makes an error row
    given: rows with value_chains "Chips > Sideways" and with 21 names
    when: canonicaliseRow
    then: error rows with chainUnknownPosition and stockChainLimit on column value_chains
    test_data:
      input: as given
      expected: [error, error]
  - id: TC-U-1352
    scenario: exportRow writes the first chain into the old columns and all into value_chains
    given: a stock with chains [b "Cloud" null, a "AI & Semis" Upstream] in that order
    when: exportRow
    then: value_chain "Cloud", value_chain_position "", value_chains "Cloud; AI & Semis > Upstream"; a stock in no chain writes three empty cells
    test_data:
      input: as given
      expected: ["Cloud", "", "Cloud; AI & Semis > Upstream"]
  - id: TC-U-1353
    scenario: preview names the chains an import would create
    given: user with chain "AI & Semis"; file rows with value_chain "ai & semis", value_chains "EV; Gaming > Upstream", value_chain "ev"
    when: POST /imports/preview
    then: newChains ["EV", "Gaming"]
    test_data:
      input: as given
      expected: ["EV", "Gaming"]
  - id: TC-U-1354
    scenario: update mode replaces chains only for rows with chain cells
    given: saved stocks X in a and b; Y in a; file rows X with value_chains "c > Upstream", Y with every chain cell empty
    when: POST /imports (update)
    then: X only in c Upstream; Y still in a
    test_data:
      input: as given
      expected: { X: [c Upstream], Y: [a] }
  - id: TC-U-1355
    scenario: an import that would pass 200 chains writes nothing
    given: a user with 199 chains; a file creating 2 new chains
    when: POST /imports
    then: 409 chain_limit; no stock, chain or membership written
    test_data:
      input: as given
      expected: 409 chain_limit, unchanged
  - id: TC-U-1356
    scenario: backup.json is BackupV3 in chain order
    given: chains b (order 0) and a (order 1), stock s in both
    when: GET /exports/backup.json
    then: BackupV3.parse passes; formatVersion 3; chains [b, a]; stocks[0].chains has both ids; no valueChain key
    test_data:
      input: as given
      expected: { formatVersion: 3, chains: [b, a] }
```

### T-006 — Web: chain lenses and filters by id

```yaml
- title: Value chain lenses and filters keyed by chain id, with labels and old-address fallback
- description: >
  Domain (lenses, read only by the web): GroupableStock gains chains: StockChain[] (the legacy
  fields stay optional until T-010); the valueChain lens becomes multi with values = chain ids,
  valueChainPosition multi with values `<chainId>:<position|''>`; ConcentrationLens gains
  optional label(value, stocks) and order(values, stocks), used by these two (names from the
  stocks' StockChain entries, `AI & Semis › Upstream`, `… › No position`, chain order);
  foldCase is dropped from valueChain; filterOptions and groupConcentration use label/order when
  present. Web: the Stock type gains chains; useLensLabels and the filter sheet show the labels;
  readFilters reads old valueChain values (a name or key matching a chain → that chain's id for
  the view, the address not rewritten) and drops bare-position values with one note each;
  concentration groups show chain names; concentrationHref and chainStocksHref write ids. Thai
  and English catalogue entries for the new note and No position label. Covers FR-217, FR-218
  (filters), NFR-202.
- agent: react-vite-developer
- depends_on: [T-004]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] A query change on `/stocks`, `/lists/:id`, `/concentration` and `/chains` still sends no request (TC-E-507 and TC-E-406 stay green)
- [ ] A stock in two chains counts in both groups on `/concentration`, with the multi-value note
- [ ] The literal scan and the Thai screens cases pass with the new labels
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1360
    scenario: the valueChain lens counts a stock in each chain, by id
    given: s1 in a ("AI & Semis") and b ("Gaming"); s2 in a; s3 in no chain
    when: groupConcentration with lens valueChain, measure count
    then: groups a (2) and b (1) labelled by name, plus Not set (1); the multi-value note is on
    test_data:
      input: as given
      expected: [{ value: a, label: "AI & Semis", count: 2 }, { value: b, label: Gaming, count: 1 }, { value: null, count: 1 }]
  - id: TC-U-1361
    scenario: the position lens groups by chain and position
    given: s1 in a Upstream and b null; s2 in a Upstream
    when: groupConcentration with lens valueChainPosition
    then: groups "a:Upstream" labelled "AI & Semis › Upstream" (2) and "b:" labelled "Gaming › No position" (1)
    test_data:
      input: as given
      expected: [{ value: "a:Upstream", count: 2 }, { value: "b:", count: 1 }]
  - id: TC-U-1362
    scenario: filter options follow the chain order and filter by id
    given: chains b (order 0), a (order 1) on the stocks; filter valueChain = {a}
    when: filterOptions and applyStockFilters
    then: options b, a, Not set in that order; only stocks in a remain
    test_data:
      input: as given
      expected: { options: [b, a, null], kept: stocks in a }
  - id: TC-U-1363
    scenario: old addresses are read once without a rewrite
    given: chains a "AI & Semis"; address ?valueChain=AI%20%26%20Semis&valueChain=gone&valueChainPosition=Upstream
    when: readFilters
    then: picks valueChain {a}; notes for "gone" and for the bare position; the address string is unchanged
    test_data:
      input: as given
      expected: { valueChain: [a], notes: 2 }
  - id: TC-U-1364
    scenario: links write chain ids
    given: scope held, filters market TH, chain a
    when: chainStocksHref(scope, filters, a) and concentrationHref(scope, filters, 'valueChain')
    then: "/stocks?held=yes&market=TH&valueChain=<a>" and "/concentration?scope=held&lens=valueChain&market=TH"
    test_data:
      input: as given
      expected: as given
  - id: TC-U-1365
    scenario: Thai labels for the position groups
    given: the same groups as TC-U-1361, language th
    when: the filter sheet renders
    then: "AI & Semis › ต้นน้ำ" (the Thai Upstream label) and the Thai No position label; chain names as typed
    test_data:
      input: th
      expected: no English word outside chain names
```

### T-007 — Web: manage chains on the chains page

```yaml
- title: /chains reads GET /chains; New chain, Edit (merge), Move, Delete with Undo, descriptions, empty chains
- description: >
  Domain: groupChains({ chains, stocks, usdThbRate, narrowed }) per design.md (list order, id,
  description, order, empty chains when not narrowed, hiddenEmpty when narrowed; spellings
  removed; lanes, counts and values unchanged). Web per ux-design.md §Value chains, Lanes, §Value
  chains, Graph, §Chain dialog and §Delete chain dialog: the loader adds GET /chains; the action
  handles create-chain, edit-chain, move-chain, delete-chain, restore-chain (design.md §Web);
  ChainDialog (replaces ChainRenameDialog, merge step from decideEdit and from a 409),
  ChainMenu, DeleteChainDialog with the Undo toast, description with More/Less, New chain in the
  header, the no-chains empty state, the hidden-chains note, the move announcer, the focus
  targets (data-chain-heading, data-chain-menu). Graph: chain=<id> with the chainKey fallback,
  ChainHeader with the menu and Add stocks slot, empty chains in the list and on the canvas,
  selection after delete and merge, pendingChain kept with ids. Thai and English text. Covers
  FR-204..FR-208, FR-211, FR-215, FR-218 (chain=), FR-219, NFR-207, NFR-208.
- agent: react-vite-developer
- depends_on: [T-003, T-006]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Implemented per ux-design.md (wireframes, component table, accessibility) in Lanes and Graph
- [ ] Focus lands where ux-design.md says after create, edit, merge, move, delete and Undo
- [ ] A query change still sends no request; each action re-reads once
- [ ] Spinners have `motion-reduce:animate-none`; the literal scan passes; no tinted destructive text
- [ ] The v1.1 import fence and the entry-chunk size check stay green
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1370
    scenario: groupChains follows the list order and shows empty chains when not narrowed
    given: chains [x (0, no stocks), y (1, s1 Upstream)]
    when: groupChains({ chains, stocks: [s1], narrowed: false }) and with narrowed true
    then: [x (empty lanes), y]; narrowed gives [y] and hiddenEmpty 1
    test_data:
      input: as given
      expected: [[x, y], { chains: [y], hiddenEmpty: 1 }]
  - id: TC-U-1371
    scenario: a stock in two chains counts in each
    given: chains a, b; s1 held THB 10 x 10 in a Upstream and b Downstream
    when: groupChains
    then: a and b each count 1 held with value "100.00"
    test_data:
      input: as given
      expected: [a 100.00, b 100.00]
  - id: TC-U-1372
    scenario: New chain creates and focuses the new heading
    given: /chains with chains x, y (StubApi answers POST /chains 201 with id z, order 2)
    when: click New chain, type "EV Batteries", Create
    then: POST /chains { name: "EV Batteries" } sent once; toast "Created EV Batteries"; after the re-read focus is on the h2 of z (last card)
    test_data:
      input: "EV Batteries"
      expected: focus data-chain-heading=z
  - id: TC-U-1373
    scenario: Create with a taken name shows Open it
    given: StubApi answers 409 chain_exists { existingId: x, existingName: "AI & Semis" }
    when: create "ai & semis"
    then: the dialog stays open with the field message naming "AI & Semis"; Open it closes the dialog and focuses x's heading
    test_data:
      input: "ai & semis"
      expected: field error, focus x heading
  - id: TC-U-1374
    scenario: Edit to another chain's name goes through the merge step
    given: chains a "AI semis" (3) and b "AI & Semis" (12), one stock in both
    when: Edit a → name "AI & Semis" → Save
    then: no request yet; merge step text names both chains, says 1 stock is in both; Merge 14 stocks sends PATCH /chains/a { name, merge: true }; focus on b's heading after the re-read
    test_data:
      input: as given
      expected: PATCH merge true, focus b heading
  - id: TC-U-1375
    scenario: Move up and down, disabled at the ends, announced
    given: chains x, y, z
    when: open x's menu; open y's menu and choose Move up
    then: x's Move up is disabled; POST /chains/y/move { direction: "up" }; the live region says "y moved to 1 of 3"; focus on y's menu button
    test_data:
      input: as given
      expected: move up, announce, focus data-chain-menu=y
  - id: TC-U-1376
    scenario: Delete with Undo
    given: chains x, y, z; StubApi DELETE /chains/y returns snapshot S
    when: Delete chain… on y, confirm, then Undo in the toast
    then: DELETE sent; toast with Undo for 5000 ms; focus on z's heading; Undo sends POST /chains/restore with S
    test_data:
      input: as given
      expected: [DELETE, restore S]
  - id: TC-U-1377
    scenario: Graph selects by id, falls back to an old key, and follows delete
    given: chains a "AI & Semis" (0), b (1); addresses ?view=graph&chain=<b>, ?view=graph&chain=ai%20%26%20semis
    when: render each; then delete b from the Graph header
    then: b selected; a selected with no note; after delete a is selected and chain= is removed (first chain)
    test_data:
      input: as given
      expected: [b, a, a]
```

### T-008 — Web: add, move and remove stocks in a chain

```yaml
- title: Add stocks dialog, per-area Add, stock entry menu (Move to, Remove) with Undo
- description: >
  Per ux-design.md §Add stocks dialog and the entry menu of §Value chains, Lanes: AddStocksDialog
  (candidates = every stock not in the chain, Held first then ticker; multi-select up to 200;
  position preset from the area or No position; search by ticker and name; empty states), the
  Add stocks button on the chain header (Lanes and Graph) and the [+] per area, StockEntryMenu
  (Move to each other area, Remove from chain) beside each lane entry. Action intents add-stocks,
  undo-add, move-stock, remove-stock, undo-remove (design.md §Web); toasts with Undo for adds and
  removes; focus targets data-area-heading and data-stock-entry. Errors: 404 (chain gone),
  409 stock_chain_limit naming the stocks, network. Thai and English text. Covers FR-209,
  FR-210, NFR-207, NFR-208.
- agent: react-vite-developer
- depends_on: [T-007]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Implemented per ux-design.md; the add list scrolls inside the dialog at 360 px with the footer visible
- [ ] The list is one listbox with `aria-multiselectable`; a row is one control
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1380
    scenario: candidates are every stock not in the chain, whatever the view
    given: /chains?scope=held; chain a holds s1; stocks s1 (held), s2 (held), s3 (not held)
    when: open Add stocks on a
    then: the list shows s2 then s3 (Held first); s1 is absent
    test_data:
      input: as given
      expected: [s2, s3]
  - id: TC-U-1381
    scenario: the area [+] presets the position and Add sends one request
    given: chain a
    when: click [+] on Midstream, pick s2 and s3, Add 2 stocks
    then: POST /chains/a/stocks { stockIds: [s2, s3], position: "Midstream" }; toast "Added 2 stocks to AI & Semis" with Undo; focus on a's Midstream heading
    test_data:
      input: as given
      expected: POST position Midstream, focus data-area-heading=a:Midstream
  - id: TC-U-1382
    scenario: Undo of an add removes exactly the added stocks
    given: the answer { added: [s2], alreadyIn: [s3] }
    when: Undo
    then: POST /chains/a/stocks/remove { stockIds: [s2] }
    test_data:
      input: as given
      expected: [s2]
  - id: TC-U-1383
    scenario: Add is limited to 200 and disabled with nothing picked
    given: 250 candidates
    when: nothing picked; pick 201
    then: Add disabled; with 201 picked Add disabled and "Select up to 200 stocks" shown
    test_data:
      input: as given
      expected: [disabled, disabled with hint]
  - id: TC-U-1384
    scenario: Move to lists only the other areas and moves focus with the stock
    given: TSM in a Midstream; Integrated in use
    when: open TSM's menu; choose Upstream
    then: items Upstream, Downstream, Integrated, No position (not Midstream); PATCH /chains/a/stocks/tsm { position: "Upstream" }; focus on TSM's link in Upstream
    test_data:
      input: as given
      expected: PATCH Upstream, focus data-stock-entry=a:tsm
  - id: TC-U-1385
    scenario: Remove with Undo puts the stock back in its area
    given: TSM in a Midstream; DELETE answers { position: "Midstream", addedAt }
    when: Remove from chain, then Undo
    then: toast "Removed TSM from AI & Semis"; focus on a's Midstream heading; Undo sends POST /chains/a/stocks { stockIds: [tsm], position: "Midstream" }
    test_data:
      input: as given
      expected: [DELETE, POST position Midstream]
  - id: TC-U-1386
    scenario: limit error names the stock and keeps the selection
    given: StubApi answers 409 stock_chain_limit { stockIds: [s2] }
    when: Add with s2 and s3 picked
    then: the dialog stays open, says s2 is already in 20 chains, both stay selected
    test_data:
      input: as given
      expected: message names s2's ticker
```

### T-009 — Web: stock form, stock page and import preview

```yaml
- title: Value chains section in the stock form, Value chains card on the stock page, new-chains note in the import preview
- description: >
  Per ux-design.md §Stock form, Value chains section, §Stock page, Value chains card and §Import
  preview note. ValueChainsField replaces the value-chain name and position fields of
  ClassificationCard: rows { ref, position }, picker (Popover + Command) listing the loader's
  chains minus the used ones plus "Create “<text>”" when no chainKey matches, New badge, position
  Select, remove, Add chain (max 20), row errors from chains.<i>.*. The form loaders add
  GET /chains. stock-form-model: createBody sends chains; patchBody sends chains only when the
  set (ids, new names, positions, order) changed; edit mode validates with StockChains.
  StockChainsCard on /stocks/:id from stock.chains, links /chains?view=graph&chain=<id>. The web
  Stock type drops valueChain and valueChainPosition (the API still sends them until T-010; they
  are ignored). Import preview: a status note listing newChains (5 names, then "and N more"),
  the chainPositionConflict row warning text. Thai and English text. Covers FR-212, FR-213,
  FR-214 (preview), NFR-207, NFR-208.
- agent: react-vite-developer
- depends_on: [T-004, T-005, T-006]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Implemented per ux-design.md; at 360 px the rows wrap as specified with no horizontal scroll
- [ ] No web source reads `valueChain` or `valueChainPosition` from a stock (only the lens keys remain)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1390
    scenario: create sends chains by id and by name
    given: /stocks/new; chains a "AI & Semis"
    when: Add chain → pick a → position Upstream; Add chain → type "Gaming" → Create "Gaming" → Midstream; Save
    then: POST /stocks body chains [{ chainId: a, position: "Upstream" }, { name: "Gaming", position: "Midstream" }]
    test_data:
      input: as given
      expected: chains [a Upstream, { name: Gaming } Midstream]
  - id: TC-U-1391
    scenario: the picker hides used chains and offers Create only for a new key
    given: rows [a]; chains a "AI & Semis", b "Gaming"
    when: open row 2's picker; type "ai & semis"; type "gam"; type "Chips"
    then: lists only b; "ai & semis" shows no option and no Create (a is used); "gam" shows Gaming and Create "gam"; "Chips" shows Create "Chips"
    test_data:
      input: as given
      expected: as given
  - id: TC-U-1392
    scenario: edit sends chains only when they changed
    given: /stocks/s/edit, s in a Upstream
    when: change only the name; then change a's position to Downstream
    then: first PATCH has no chains key; second PATCH has chains [{ chainId: a, position: "Downstream" }]
    test_data:
      input: as given
      expected: [no chains, chains changed]
  - id: TC-U-1393
    scenario: row limit and remove focus
    given: 20 rows
    when: look at Add chain; remove row 3
    then: Add chain disabled with the 20-chain hint; after removing, focus on row 3's picker (the former row 4)
    test_data:
      input: as given
      expected: [disabled, focus row 3 picker]
  - id: TC-U-1394
    scenario: server errors land on the row
    given: StubApi answers 400 errors [{ path: "chains.1.chainId", message }]
    when: Save
    then: the error shows under row 2 and its picker has aria-invalid
    test_data:
      input: as given
      expected: row 2 error
  - id: TC-U-1395
    scenario: the stock page lists chains with links
    given: stock s in b (order 0, null) and a (order 1, Upstream)
    when: render /stocks/s
    then: rows "Gaming · No position" then "AI & Semis · Upstream", linking /chains?view=graph&chain=<b> and <a>; a stock in no chain shows "Not in any chain."
    test_data:
      input: as given
      expected: [b, a]
  - id: TC-U-1396
    scenario: the import preview names new chains
    given: preview answer newChains ["EV", "Gaming", "Cloud", "Ag", "Rail", "Ships", "Air"]
    when: render the review step
    then: the note "7 new chains will be created: EV, Gaming, Cloud, Ag, Rail and 2 more."
    test_data:
      input: as given
      expected: note with 5 names and "2 more"
```

### T-010 — Switch-over: drop the old columns and compatibility code

```yaml
- title: Second migration (re-convert then drop), remove the legacy fields, mirror and rename adapter
- description: >
  Add supabase/migrations/<ts>_drop_stock_value_chain.sql per design.md §Conversion (two
  migration files): re-run the conversion idempotently for stocks whose chain name has no
  membership, then drop stocks.value_chain and value_chain_position and strip the valueChain and
  valueChainPosition keys from lens_sources. Remove mirrorLegacyColumns, the legacy valueChain /
  valueChainPosition from the Stock response and from StockInput / StockPatch (now unknown keys →
  400), CLEARABLE_SINGLE, the chainNeedsName rule, the optional legacy fields of GroupableStock,
  ChainRename and POST /chains/rename (and its v1.0 tests, replaced by the PATCH /chains/{id}
  cases), the Drizzle columns. Update the earlier slices' tests and E2E helpers that still send
  or read the legacy fields to use chains (keeping each TC id and its intent). Update CLAUDE.md
  (chains module, routes, domain names, migration, the stock shape). Covers FR-203, NFR-204,
  ADR-204.
- agent: software-engineer-backend
- depends_on: [T-005, T-007, T-008, T-009]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `pnpm db:reset` from empty and the populated-data migration test both pass
- [ ] `grep -rn "valueChainPosition\|value_chain\b" apps packages scripts e2e` finds only lens keys, the CSV header names and migrations
- [ ] The full Investhesis gate is green
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1400
    scenario: the second migration picks up names written before the switch and drops the columns
    given: after the first migration, stock s9 got value_chain "Late" (no membership) and s1 is in chain a with matching columns
    when: the second migration runs
    then: chain "Late" exists at the end of the order with s9; s1's memberships are unchanged (no duplicate); the columns are gone; lens_sources has no valueChain key
    test_data:
      input: as given
      expected: { Late: [s9], s1: unchanged, columns: absent }
  - id: TC-U-1401
    scenario: the legacy fields are now unknown keys
    given: a user's stock
    when: PATCH /stocks/s { valueChain: "X" }; POST /chains/rename { from: "a", to: "b" }
    then: 400 validation_failed at valueChain; 404 (route removed)
    test_data:
      input: as given
      expected: [400 valueChain, 404]
  - id: TC-U-1402
    scenario: the stock response carries only chains
    given: stock s in chain a
    when: GET /stocks/s
    then: chains [a]; no valueChain or valueChainPosition key; lensSources has no valueChain key
    test_data:
      input: as given
      expected: keys without the legacy pair
```

### T-011 — Design test cases — value chains v2.0

```yaml
- title: Design test cases — value chains v2.0
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 1300 range
  (TC-A-13xx API, TC-C-13xx component, TC-E-13xx E2E), after the TC-U-1300..1402 of the tasks.
  Must cover every FR and NFR, and in particular: the conversion on populated data (titles,
  order, positions, figures equal before and after, NFR-204); the two-user isolation proof for
  every route and the composite keys; concurrency (parallel creates, a merge against a stale
  second tab, add and delete racing); atomicity of merge, delete, stock save with new chains and
  import with new chains; the limits (200, 20, 500, 200 per add); Undo of delete, add and remove
  including the failure paths; the prototype CSV round trip and an export → import round trip
  with several chains per stock; old addresses (chain=<key>, valueChain=<name>, bare position);
  the no-request rule for query changes; focus after every action; Thai and English text with no
  English leaks; log privacy for names and descriptions; axe and contrast in light and dark for
  the menus, add list, New badge and clamped description; 360 px and keyboard-only paths;
  performance of NFR-201 and NFR-202. Save as docs/features/value-chains/v2.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-201–FR-219 and NFR-201–NFR-208 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-012 — Automate tests — value chains v2.0

```yaml
- title: Automate tests — value chains v2.0
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-011 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation. API cases in
  apps/api/src/modules/chains/chains.v2.*.test.ts with helpers in apps/api/test/chains.ts
  (seedManagedChain, seedMembership, snapshotOf); migration cases in
  scripts/chains-migration.test.ts; web cases in features/chains/chains-v2-cases-*.test.tsx and
  features/stocks/value-chains-*.test.tsx; E2E specs e2e/vcm-*.spec.ts (create, edit and merge,
  order, delete and Undo, add/move/remove, stock form, import/export round trip, a11y, responsive,
  keyboard, privacy, perf) with e2e/lib/vcm.ts (seed dataset VCM-A, dialog and menu locators),
  VCM states in e2e/lib/states.ts for axe and the 360 px check (also walked in Thai through
  switchInPlace), and apiAs helpers for the chain routes. Add pnpm test:report:vcm
  (scripts/value-chains-managed-report.mjs) and write
  docs/features/value-chains/v2.0/test-report.md; update CLAUDE.md for the tests and commands.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007, T-008, T-009, T-010, T-011]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-011 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage >= 95% lines for `packages/domain`; >= 85% for `apps/api/src/modules/chains`, `stocks`, `imports`, `exports`; >= 70% for `apps/web/src/features`
- [ ] Test report produced with pass/fail per TC-id
- [ ] The full Investhesis gate is green

**Notes** — Report "T-012 done" with the full test report when all TCs pass. Any contrast or
focus failure found here goes back to the owning web task as a fix.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
