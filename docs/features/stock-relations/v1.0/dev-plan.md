---
version: 1.0
status: active
date: 2026-12-04
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Stock Relations — suppliers, customers and competitors

Builds [requirements.md](requirements.md) per [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`: develop
with `pnpm test:quick`, then the full **Investhesis gate** in `CLAUDE.md` (Tests and the
Investhesis gate), run from the repo root: `pnpm db:start && pnpm db:reset`, `pnpm test:supabase`,
`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e` (never the unit suites
beside an E2E run).

**When to start.** After Value Chains v2.0 is done (its T-009, T-010 and T-012; T-010 drops the
old chain columns and the compatibility code this slice must not build on) and after the carried
F-VC-4, F-VC-5 and HF-8 fixes ([Constraints](requirements.md#constraints)). The tasks below assume
`stock.chains`, `GET /chains`, `BackupV3` and the v2.0 `/chains` page as they are after v2.0's
T-010.

**Test ids.** This slice uses the **1500 range** (1300 and 1400 are Value Chains v2.0):
`TC-U-15xx` in the task contracts below, `TC-A-15xx`, `TC-C-15xx` and `TC-E-15xx` from
[T-009](#t-009--design-test-cases--stock-relations-v10). Every test title starts with its id.

**Nothing reachable before it works.** The API routes can land before the web; the web shows the
Relations section and the Graph switch only from the tasks that build them, so every commit keeps
`main` working without a flag.

## Summary

- **Total tasks** — 10 (8 engineering, 1 test design, 1 test automation)
- **Estimated effort** — about 9 days of agent work (S ≈ 0.4 day, M ≈ 0.75 day, L ≈ 1.5 days);
  about 6 days elapsed with the API and web lanes in parallel
- **Critical path** — [T-001](#t-001--domain-relation-schemas-grouping-and-backupv4) →
  [T-004](#t-004--relations-api-relations-outside-companies-and-the-sweep) →
  [T-006](#t-006--web-relations-section-relation-and-company-dialogs) →
  [T-007](#t-007--web-watch-points-and-the-paste-dialog) →
  [T-010](#t-010--automate-tests--stock-relations-v10)
- **Parallel lanes** — [T-009](#t-009--design-test-cases--stock-relations-v10) starts at once.
  T-001, [T-002](#t-002--domain-paste-format-ticker-parts-and-matching) and
  [T-003](#t-003--database-relations-tables) run together. After T-004: API
  [T-005](#t-005--relations-api-watch-points-paste-and-backup) beside web T-006 and
  [T-008](#t-008--web-relations-on-the-chains-page).

## Tasks

### T-001 — Domain: relation schemas, grouping and BackupV4

```yaml
- title: Add relation keys, schemas, groupStockRelations, chainRelations and BackupV4
- description: >
  New packages/domain/src/relations.ts per design.md §Shared rules: RELATION_KINDS,
  CRITICALITIES (display order very_high..low), SEGMENTS (OQ-303 order), RELATION_LIMITS
  (OQ-301); companyKey (= chainKey rule); text normalisers (trim, CRLF→LF, '' → null, code-point
  lengths, NUL rejected); strict Zod PartyRef (exactly one of stockId | companyId | newCompany),
  RelationInput (rejects role/criticality/segment on competes, the same ref at both ends, two
  newCompany ends), RelationPatch (null clears, at least one field), OutsideCompanyPatch,
  WatchPointText, RelationRestore (snapshot shape); canonicalCompetes(a, b);
  groupStockRelations(stockId, { parties, relations, watchPoints }) with the FR-303 orders and
  the FR-306 tier-2 rule (code-unit name order, never localeCompare); chainRelations(relations,
  stockIds, outsideCounts) → { drawn, leaveChain, countsByStock } for FR-310 and FR-312. In
  export.ts add BackupV4 (BackupV3 + outsideCompanies, relations, watchPoints) and point Backup
  at it (the API export switches in T-005; until then exports keep returning BackupV3, so leave
  a BackupV3 export in place). Messages in messages.ts. Export from index.ts. Covers FR-301,
  FR-302, FR-303, FR-306, FR-310, FR-311, FR-312 (rules), FR-315 (shape).
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Web and API import every new name from `@investhesis/domain`; erasable syntax, `.ts` relative imports
- [ ] Unknown keys fail with the key as the issue path in every strict schema
- [ ] No `localeCompare` in `relations.ts` (the i18n test that bans a Thai locale compare still passes)
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95% lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1500
    scenario: RelationInput normalises text and accepts both end types
    given: RelationInput
    when: parsing { kind: "supplies", from: { newCompany: { name: "  TSMC ", tickerText: " TSM / 2330.TW " } }, to: { stockId: S1 }, role: " Wafers\r\n+ CoWoS ", criticality: "very_high", note: "   " }
    then: name "TSMC", tickerText "TSM / 2330.TW", role "Wafers\n+ CoWoS", note null
    test_data:
      input: { kind: supplies, from: newCompany "  TSMC ", to: stock S1, role: " Wafers\r\n+ CoWoS ", note: "   " }
      expected: { from.newCompany.name: "TSMC", role: "Wafers\n+ CoWoS", note: null }
  - id: TC-U-1501
    scenario: competes refuses supply fields
    given: RelationInput
    when: parsing { kind: "competes", from: { stockId: A }, to: { stockId: B }, criticality: "high" }
    then: fails with path ["criticality"]
    test_data:
      input: { kind: competes, criticality: high }
      expected: error path criticality
  - id: TC-U-1502
    scenario: an end cannot be itself and PartyRef takes exactly one key
    given: RelationInput and PartyRef
    when: parsing from = to = { stockId: A }; PartyRef { stockId: A, companyId: C }; PartyRef {}; two newCompany ends
    then: all four fail (self, two keys, no key, two new companies)
    test_data:
      input: [self, two keys, empty, two newCompany]
      expected: [error, error, error, error]
  - id: TC-U-1503
    scenario: limits count code points
    given: RelationInput and OutsideCompanyPatch
    when: name of 120 and 121 "𝔸"; tickerText of 40 and 41; role of 200 and 201 "ก"; note of 1000 and 1001; name "a\u0000b"
    then: 120, 40, 200, 1000 pass; 121, 41, 201, 1001 and NUL fail on their field
    test_data:
      input: [boundaries]
      expected: [ok at limit, error above, error on NUL]
  - id: TC-U-1504
    scenario: unknown criticality, segment or key
    given: RelationInput
    when: criticality "critical"; segment "telco"; extra key "weight"
    then: errors on criticality, segment, and path ["weight"]
    test_data:
      input: [critical, telco, weight]
      expected: [error criticality, error segment, error path weight]
  - id: TC-U-1505
    scenario: canonicalCompetes orders by code unit
    given: ids "b1…" and "a9…"
    when: canonicalCompetes("b1…", "a9…") and the reverse
    then: both return ["a9…", "b1…"]
    test_data:
      input: [[b1, a9], [a9, b1]]
      expected: [a9, b1]
  - id: TC-U-1506
    scenario: groupStockRelations splits suppliers, customers and competitors from both directions
    given: NVDA with TSMC→NVDA (very_high), MU→NVDA (high), Fabrinet→NVDA (medium), Wistron→NVDA (no criticality), NVDA→MSFT (hyperscaler), NVDA→SMCI (oem_channel), NVDA→Tesla (no segment), competes(AMD, NVDA) stored with AMD first
    when: groupStockRelations(NVDA, read)
    then: suppliers TSMC, MU, Fabrinet, Wistron; customers groups hyperscaler [MSFT], oem_channel [SMCI], not set [Tesla] in that order; competitors [AMD]
    test_data:
      input: NVDA dataset above
      expected: { suppliers: [TSMC, MU, Fabrinet, Wistron], customers: [hyperscaler, oem_channel, null], competitors: [AMD] }
  - id: TC-U-1507
    scenario: tier-2 suppliers join "via" and leave out direct suppliers
    given: ASML→TSMC, ASML→Samsung, TSMC→NVDA, Samsung→NVDA, MU→TSMC, MU→NVDA
    when: groupStockRelations(NVDA, read)
    then: tier2 has ASML via [Samsung Electronics, TSMC] (name order); MU is not tier-2 (it supplies NVDA directly)
    test_data:
      input: dataset above
      expected: { tier2: [{ party: ASML, via: [Samsung Electronics, TSMC] }] }
  - id: TC-U-1508
    scenario: name order is by code unit, not locale
    given: suppliers "beta", "Alpha", "ไทย" with equal criticality
    when: grouped
    then: order "Alpha", "beta", "ไทย"
    test_data:
      input: [beta, Alpha, ไทย]
      expected: [Alpha, beta, ไทย]
  - id: TC-U-1509
    scenario: chainRelations draws only relations inside the stock set
    given: stocks in view {NVDA, MU, MSFT}; relations MU→NVDA, NVDA→MSFT, TSM→NVDA (TSM not in view), competes(AMD, NVDA); outsideCounts { NVDA: 9 }
    when: chainRelations(relations, ids, outsideCounts)
    then: drawn [MU→NVDA, NVDA→MSFT]; leaveChain 11 (TSM, AMD and 9 outside); countsByStock NVDA { suppliers 1, customers 1, competitors 0 }
    test_data:
      input: dataset above
      expected: { drawn: 2, leaveChain: 11, NVDA: { suppliers: 1, customers: 1, competitors: 0 } }
  - id: TC-U-1510
    scenario: BackupV4 accepts the new arrays and refuses unknown keys
    given: a BackupV3 sample plus outsideCompanies, relations (each end one id), watchPoints
    when: BackupV4.parse, then with relations[0].weight added
    then: first passes with formatVersion 4; second fails with path relations.0.weight
    test_data:
      input: [valid V4, V4 with relations[0].weight]
      expected: [ok, error path relations.0.weight]
```

**Notes** — Keep `groupStockRelations` pure over the API's `GET /stocks/{id}/relations` shape so
the web can call it directly.

### T-002 — Domain: paste format, ticker parts and matching

```yaml
- title: Add parsePaste, tickerParts, matchEntry and guessTier2
- description: >
  In relations.ts (or relations-paste.ts beside it), per design.md §Shared rules and FR-313,
  FR-314, OQ-303, OQ-304: parsePaste(text) → { entries, watchPoints, focalTicker, ignored,
  problems } or { error: { line, column, message } } (100 KB and 200-entry limits; JSON.parse
  error position turned into line and column); the section mapping of FR-313 (suppliers,
  customers, channel_partners_server_oem → segment oem_channel, competitors_or_substitutes,
  tier2_suppliers, edges_to_watch); an unknown customer type becomes "other" with "type: <text>"
  prefixed to the note; per-entry field errors with the RelationInput rules; tickerParts(text)
  (split on '/', ',', spaces; normaliseTicker; '.BK' suffix → market TH and the suffix removed;
  parts failing TICKER_PATTERN dropped); matchEntry(entry, stocks, companies) → stock | ambiguous
  | company | new; guessTier2(entry, suppliers). Pure, no I/O.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] The owner's NVIDIA block (requirements source) parses with no problem except the ones listed in TC-U-1511
- [ ] The same function runs in the browser and in Node (no Node-only API)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1511
    scenario: the owner's NVIDIA block maps to entries and watch points
    given: the JSON block from the owner's request (7 suppliers, 1 tier-2, 8 customers, 3 channel, 3 competitors, 4 edges)
    when: parsePaste(text)
    then: 22 entries (7 supplies→NVDA, 1 tier-2, 8 + 3 supplies NVDA→x with channel segment oem_channel, 3 competes), 4 watch points in order, focalTicker "NVDA", ignored []
    test_data:
      input: owner NVIDIA block
      expected: { entries: 22, watchPoints: 4, focalTicker: NVDA }
  - id: TC-U-1512
    scenario: invalid JSON reports line and column
    given: text with a missing comma on line 3, the second object starting at column 19
    when: parsePaste(text)
    then: { error: { line: 3, column: 19 } }
    test_data:
      input: "{\n \"suppliers\": [\n    {\"name\": \"A\"} {\"name\": \"B\"}]\n}"
      expected: { line: 3, column: 19 }
  - id: TC-U-1513
    scenario: size and entry limits
    given: 100 KB exactly; 100 KB + 1 byte; 200 entries; 201 entries
    when: parsePaste
    then: ok, error tooLarge, ok, error tooManyEntries
    test_data:
      input: [102400 B, 102401 B, 200, 201]
      expected: [ok, tooLarge, ok, tooManyEntries]
  - id: TC-U-1514
    scenario: unknown customer type becomes other with the text kept
    given: customers [{ name: "X", type: "telco", note: "big" }]
    when: parsePaste
    then: segment "other", note "type: telco\nbig"
    test_data:
      input: { type: telco, note: big }
      expected: { segment: other, note: "type: telco\nbig" }
  - id: TC-U-1515
    scenario: entry errors and ignored keys
    given: a supplier with no name; a supplier with criticality "extreme"; a top-level key "sources"; an entry key "weight"
    when: parsePaste
    then: two entries with errors (name, criticality); ignored ["sources", "weight"] once each
    test_data:
      input: [no name, extreme, sources, weight]
      expected: { errors: 2, ignored: [sources, weight] }
  - id: TC-U-1516
    scenario: tickerParts splits, normalises and reads .BK
    given: "TSM / 2330.TW", "ptt.bk", "005930.KS, smsn", null
    when: tickerParts
    then: [TSM, 2330.TW], [{ PTT, TH }], [005930.KS, SMSN], []
    test_data:
      input: ["TSM / 2330.TW", "ptt.bk", "005930.KS, smsn", null]
      expected: [[TSM, 2330.TW], [PTT TH], [005930.KS, SMSN], []]
  - id: TC-U-1517
    scenario: matchEntry prefers one saved stock, then a company, else new
    given: stocks US TSM, US PTT, TH PTT; company "Samsung Electronics" with tickerText "005930.KS"
    when: matching "TSM / 2330.TW", "PTT", "PTT.BK", "Samsung" (ticker 005930.KS), "samsung electronics" (no ticker), "Foxconn" (2317.TW)
    then: stock TSM; ambiguous [US PTT, TH PTT]; stock TH PTT; company by ticker; company by name; new
    test_data:
      input: [TSM, PTT, PTT.BK, 005930.KS, name only, 2317.TW]
      expected: [stock, ambiguous, stock TH, company, company, new]
  - id: TC-U-1518
    scenario: guessTier2 finds suppliers named in the relation text
    given: suppliers TSMC (TSM / 2330.TW), Samsung Electronics (005930.KS), Micron (MU); ASML relation "ขายเครื่อง EUV ให้ TSMC/Samsung (กระทบ NVDA ทางอ้อม)"
    when: guessTier2(asml, suppliers)
    then: [TSMC] only, because the whole name "samsung electronics" and the ticker part 005930.KS are not in the text (a supplier named just "Samsung" would also be guessed)
    test_data:
      input: relation text above
      expected: [TSMC]
```

**Notes** — Guessing stays conservative (whole names or ticker parts found in the text); the
preview lets the investor tick the rest ([OQ-304](requirements.md#oq-304)).

### T-003 — Database: relations tables

```yaml
- title: Migration and Drizzle typings for outside_companies, stock_relations, watch_points
- description: >
  supabase/migrations/<ts>_stock_relations.sql exactly per design.md §Data Model (checks,
  generated from_party/to_party, unique constraints, composite FKs with cascade, the to_party
  index, the deferred watch-point order constraint, RLS on with no policy). Hand-written Drizzle
  typings in apps/api/src/db/schema/relations.ts (generated columns read-only), added to
  schema.drift.test.ts. Constraint tests in apps/api/src/db/relations.constraints.test.ts
  through SQL (need pnpm db:start). Covers FR-301, FR-302, FR-311 (storage), NFR-303, NFR-304.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration on a database holding the v2.0 data
- [ ] The drift test passes with the three tables
- [ ] Each constraint of the design has a test that proves the database refuses the bad row
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1519
    scenario: one end type per end
    given: a user with stock S and company C
    when: inserting a relation with both from_stock_id and from_company_id, and one with neither
    then: both fail with stock_relations_one_from
    test_data:
      input: [both, neither]
      expected: check violation stock_relations_one_from
  - id: TC-U-1520
    scenario: uniqueness spans end types and competes order
    given: S supplies C exists
    when: inserting S supplies C again; C supplies S; competes with from_party > to_party; competes(S, C) twice in order
    then: duplicate fails (unique); reverse supply passes; disordered competes fails (competes_order); second competes fails (unique)
    test_data:
      input: [dup, reverse, disordered, dup competes]
      expected: [23505, ok, 23514, 23505]
  - id: TC-U-1521
    scenario: rows of two users can never be joined
    given: user A's stock SA and user B's company CB
    when: inserting a relation for user A from SA to CB
    then: foreign key violation (23503)
    test_data:
      input: A.stock → B.company
      expected: 23503
  - id: TC-U-1522
    scenario: cascades
    given: S supplies C, C supplies D (two companies), S has 2 watch points
    when: deleting stock S; then deleting company C
    then: S's relations and watch points are gone; deleting C removes C→D
    test_data:
      input: [delete S, delete C]
      expected: [relations of S 0, watch points 0, C→D gone]
  - id: TC-U-1523
    scenario: self, fields on competes and the has-stock rule
    given: stock S, companies C, D
    when: S supplies S; competes(S, C) with role "x"; competes(C, D); supplies C→D
    then: not_self, competes_fields and has_stock fail; C→D supplies passes
    test_data:
      input: [self, competes role, competes companies, supplies companies]
      expected: [23514, 23514, 23514, ok]
  - id: TC-U-1524
    scenario: name key unique per user, not across users
    given: user A has company key "tsmc"
    when: A inserts key "tsmc" again; B inserts key "tsmc"
    then: A fails (outside_companies_user_key); B passes
    test_data:
      input: [A tsmc, B tsmc]
      expected: [23505, ok]
```

### T-004 — Relations API: relations, outside companies and the sweep

```yaml
- title: Relations module with reads, relation writes, company edit and link, and the sweep
- description: >
  apps/api/src/modules/relations/ per design.md §API Contracts: relation-lock.ts
  (lockRelations), sweep.ts (sweepOrphanCompanies returns removed rows), repository and service
  for GET /stocks/{stockId}/relations, GET /relations, GET /outside-companies, POST /relations
  (newCompany reuses an existing name key; tier2_unreachable; limits under the lock),
  PATCH /relations/{id} (writes only on change), DELETE /relations/{id} (snapshot with swept
  rows), POST /relations/restore (all or nothing, 409 restore_conflict, 404 for a gone stock),
  PATCH /outside-companies/{id} (409 company_name_taken), POST /outside-companies/{id}/link
  (dryRun, move, merge, drop, re-canonicalise competes, delete company, sweep). DELETE
  /stocks/{id} takes the lock and sweeps. Logger: SECRET_KEYS role, tickerText, text; company
  name redact paths. OpenAPI bearerAuth on every route. Add src/modules/relations/ to the 85%
  coverage config. Covers FR-302..FR-309, NFR-301, NFR-303..NFR-305.
- agent: software-engineer-backend
- depends_on: [T-001, T-003]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Every route needs a token; another user's ids answer 404; no query runs without `user_id`
- [ ] Every write runs in one transaction under the per-user relation lock
- [ ] No company name, role, note or ticker text reaches a log line (sentinel test)
- [ ] `GET /stocks/{id}/relations` uses a fixed number of queries whatever the relation count
- [ ] Coverage of `src/modules/relations/` at or above 85% lines
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1525
    scenario: add a supplier as a new outside company
    given: user with NVDA
    when: POST /relations { kind: supplies, from: { newCompany: { name: "TSMC", tickerText: "TSM / 2330.TW" } }, to: { stockId: NVDA }, criticality: very_high }
    then: 201; one company "TSMC"; GET /stocks/NVDA/relations lists it with the relation
    test_data:
      input: as above
      expected: { status: 201, companies: 1 }
  - id: TC-U-1526
    scenario: newCompany with a taken name reuses the company
    given: company "TSMC" exists
    when: POST /relations with newCompany { name: "tsmc " } to AMD
    then: 201; still one company; the relation's fromId is the existing company
    test_data:
      input: newCompany "tsmc "
      expected: { companies: 1 }
  - id: TC-U-1527
    scenario: duplicate and reversed competes
    given: competes(AMD, NVDA) exists
    when: POST competes from NVDA to AMD
    then: 409 relation_exists with existingRelationId
    test_data:
      input: competes NVDA→AMD
      expected: { status: 409, code: relation_exists }
  - id: TC-U-1528
    scenario: tier-2 between companies needs a link to a stock
    given: company TSMC supplies NVDA; company ASML; company Orphan with no relation
    when: POST supplies ASML→TSMC; POST supplies ASML→Orphan
    then: 201; 409 tier2_unreachable
    test_data:
      input: [ASML→TSMC, ASML→Orphan]
      expected: [201, 409]
  - id: TC-U-1529
    scenario: delete sweeps orphan companies and restore brings them back
    given: TSMC→NVDA (only stock link of TSMC), ASML→TSMC
    when: DELETE the TSMC→NVDA relation, then POST /relations/restore with its snapshot
    then: snapshot holds 2 relations and companies [TSMC, ASML]; after restore both relations and companies exist with the same ids and times
    test_data:
      input: delete then restore
      expected: { snapshot.relations: 2, snapshot.companies: 2, restored: true }
  - id: TC-U-1530
    scenario: restore conflict is all or nothing
    given: a deleted snapshot; meanwhile a new company named "TSMC" was created
    when: POST /relations/restore
    then: 409 restore_conflict; nothing restored
    test_data:
      input: conflicting name
      expected: { status: 409, rowsAdded: 0 }
  - id: TC-U-1531
    scenario: two users are isolated
    given: user A's relation R and company C
    when: user B calls PATCH /relations/R, DELETE /relations/R, PATCH /outside-companies/C, GET /stocks/{A's stock}/relations, POST /relations with A's stock id
    then: every call 404; A's rows unchanged
    test_data:
      input: B with A's ids
      expected: 404 x5
  - id: TC-U-1532
    scenario: link a company to a stock moves, merges and drops
    given: company CoreWeave with NVDA→CoreWeave (customer, note "72%"), competes(CoreWeave, AMD) and CoreWeave→CRWV (supplies; a self-join after the link); stock CRWV already has NVDA→CRWV with no note
    when: POST /outside-companies/{CoreWeave}/link { stockId: CRWV, dryRun: true } then without dryRun
    then: dryRun { moved: 1, merged: 1, dropped: 1 } and nothing changed; then the same figures, NVDA→CRWV has note "72%" (empty field filled), competes(AMD, CRWV) stored in canonical order, the CoreWeave→CRWV row dropped, the company deleted
    test_data:
      input: dataset above
      expected: { moved: 1, merged: 1, dropped: 1 }
  - id: TC-U-1533
    scenario: limits under concurrency
    given: a stock with 149 relations
    when: two POST /relations for that stock at the same time
    then: one 201, one 409 relation_limit
    test_data:
      input: 2 parallel posts
      expected: [201, 409]
  - id: TC-U-1534
    scenario: deleting a stock sweeps companies
    given: company Fabrinet linked only to NVDA
    when: DELETE /stocks/NVDA
    then: Fabrinet and NVDA's relations are gone; other companies stay
    test_data:
      input: delete NVDA
      expected: { Fabrinet: gone }
  - id: TC-U-1535
    scenario: no private text in the log
    given: a log stream sink
    when: POST /relations with role "SENTINEL-ROLE", note "SENTINEL-NOTE", newCompany name "SENTINEL-NAME", tickerText "SENTINEL-T", and a 400 and a 409 path
    then: no log line contains any SENTINEL- text
    test_data:
      input: sentinels
      expected: 0 matches
```

### T-005 — Relations API: watch points, paste and backup

```yaml
- title: Watch-point routes, paste preview and confirm, BackupV4 export
- description: >
  Per design.md §API Contracts: the watch-point routes (append, edit, move by swap, delete with
  index, restore at index, 20-point limit) in modules/relations; paste.service.ts with
  POST /stocks/{stockId}/relations/paste/preview (parsePaste + matchEntry + guessTier2 against
  the user's stocks and companies, exists detection, focal mismatch; writes nothing; 413
  paste_too_large) and POST /stocks/{stockId}/relations/paste (re-parse and re-match under the
  lock, apply choices by index, skip entries that became exists, create companies, relations and
  watch points in one transaction). modules/exports: buildBackup reads the three tables in its
  snapshot transaction and returns BackupV4. Covers FR-311, FR-313, FR-314, FR-315, NFR-301,
  NFR-303.
- agent: software-engineer-backend
- depends_on: [T-002, T-004]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Preview writes nothing (row counts equal before and after)
- [ ] A failing write in the paste confirm leaves no row behind (fault injected through the repository seam)
- [ ] `GET /exports/backup.json` parses with `BackupV4` and holds every company, relation and watch point
- [ ] Saving the 200-entry paste responds within 1 s p95 (logged by a latency test)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1536
    scenario: preview of the owner's block against a seeded user
    given: user with NVDA, MU, MSFT, META, AMD saved; company "TSMC" saved; MU→NVDA exists
    when: POST /stocks/NVDA/relations/paste/preview with the owner's block
    then: TSMC outcome company; MU exists; MSFT, META, AMD stock; Sovereign AI new; ASML new with tier2Guess [TSMC]; writes nothing
    test_data:
      input: owner block
      expected: { TSMC: company, MU: exists, MSFT: stock, Sovereign AI: new }
  - id: TC-U-1537
    scenario: confirm writes all in one step and reports counts
    given: the preview above, all entries ticked, ASML supplying TSMC
    when: POST …/paste with choices and includeWatchPoints true
    then: 201 { added: 21, companiesCreated: 17, watchPointsAdded: 4, skipped: 1 }
    test_data:
      input: all ticked
      expected: { added: 21, companiesCreated: 17, watchPointsAdded: 4, skipped: 1 }
  - id: TC-U-1538
    scenario: an entry that became exists between preview and confirm is skipped
    given: after the preview, MSFT as customer was added by another tab
    when: confirm with MSFT ticked
    then: 201; MSFT counted in skipped; no duplicate
    test_data:
      input: race
      expected: { skipped includes MSFT }
  - id: TC-U-1539
    scenario: a choice naming another user's stock
    given: user B's stock id in a match
    when: confirm
    then: 404; nothing written
    test_data:
      input: foreign stockId
      expected: { status: 404, rows: 0 }
  - id: TC-U-1540
    scenario: watch-point order survives delete and restore
    given: points P0, P1, P2
    when: DELETE P1, then restore at index 1; move P2 up
    then: order P0, P1, P2 after restore; P0, P2, P1 after the move
    test_data:
      input: delete, restore, move
      expected: [[P0,P1,P2], [P0,P2,P1]]
  - id: TC-U-1541
    scenario: backup carries the new data
    given: 2 companies, 3 relations, 1 watch point
    when: GET /exports/backup.json
    then: formatVersion 4; arrays of 2, 3, 1; BackupV4.parse succeeds
    test_data:
      input: seeded user
      expected: { formatVersion: 4, outsideCompanies: 2, relations: 3, watchPoints: 1 }
```

### T-006 — Web: Relations section, relation and company dialogs

```yaml
- title: Relations section on the stock page with add, edit, delete, Undo and the company dialogs
- description: >
  Implement ux-design.md §Stock page, Relations section, §Relation dialog and §Outside company
  dialogs in apps/web/src/features/relations/: RelationsPanel (Suspense + Await keyed per read,
  skeleton, local error with Retry, last data kept during a re-read), groups via
  groupStockRelations, RelationEntry with the Party line, criticality and segment labels,
  More/Less and Show all; RelationMenu; RelationDialog (kind radios worded from the stock,
  fixed customer for Add supplier of X, Edit it on 409); PartyCombobox (GET /stocks and
  GET /outside-companies per opening, groups, Add outside company); CompanyDialog;
  LinkCompanyDialog (dryRun figures). createStockDetailLoader adds relations unawaited;
  createStockDetailAction routes add-relation, edit-relation, delete-relation,
  restore-relation, edit-company, link-company to relation-actions.ts; delete toast with Undo
  for 5000 ms naming swept companies; DeleteStockDialog gets relationCount. Focus targets per
  ux-design. i18n namespace relations in en and th; literal-scan passes. Covers FR-303..FR-309,
  FR-316, NFR-306, NFR-307.
- agent: react-vite-developer
- depends_on: [T-001, T-004]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] The stock page renders at once while relations load; a failed relations read never reaches `RouteError`
- [ ] Every new text comes from the catalogues; Thai has every key; `literal-scan` passes
- [ ] Menu buttons are named "Actions for {name} as a {role}"; criticality is text, never colour alone
- [ ] At 360 px nothing scrolls sideways (component test with a phone width plus the E2E later)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1542
    scenario: groups render in order with headings and counts
    given: StubApi answering GET /stocks/NVDA/relations with the NVDA dataset of TC-U-1506 plus ASML tier-2
    when: renderApp("/stocks/NVDA")
    then: headings Suppliers · 4, Tier-2 suppliers · 1, Customers · 3 (Hyperscaler, OEM / channel, Not set), Competitors · 1 in that order; TSMC shows Outside and Very high
    test_data:
      input: NVDA dataset
      expected: [Suppliers, Tier-2 suppliers, Customers, Competitors]
  - id: TC-U-1543
    scenario: a failed relations read is local
    given: GET /stocks/NVDA/relations rejects with 500
    when: renderApp("/stocks/NVDA")
    then: the stock header and thesis show; the Relations card shows "Relations could not be loaded." and Retry; Retry re-reads
    test_data:
      input: 500 then 200
      expected: error alert, then groups
  - id: TC-U-1544
    scenario: add a customer from the dialog
    given: saved stock MSFT; empty relations
    when: Add relation → Customer of NVDA → pick MSFT → Segment Hyperscaler → Add
    then: POST /relations { kind: supplies, from: { stockId: NVDA }, to: { stockId: MSFT }, segment: hyperscaler }; toast "Added Microsoft as a customer"; the entry has focus
    test_data:
      input: dialog steps
      expected: request body above
  - id: TC-U-1545
    scenario: Add outside company appears only without a name match
    given: company "TSMC" exists
    when: typing "tsmc" then "Foxconn" in the combobox
    then: "tsmc" offers TSMC and no Add option; "Foxconn" offers Add outside company "Foxconn" and picking it shows the Ticker field
    test_data:
      input: [tsmc, Foxconn]
      expected: [no add option, add option + ticker field]
  - id: TC-U-1546
    scenario: 409 relation_exists offers Edit it
    given: POST /relations answers 409 relation_exists existingRelationId R
    when: Add
    then: "This relation is already recorded." with Edit it; Edit it opens the edit dialog of R
    test_data:
      input: 409
      expected: edit dialog of R
  - id: TC-U-1547
    scenario: delete with Undo restores the snapshot
    given: DELETE answers a snapshot with companies [TSMC, ASML]
    when: Delete relation on TSMC, then Undo within 5 s
    then: toast names ASML as removed too; Undo posts restore-relation with that snapshot; focus moved to the next supplier on delete
    test_data:
      input: delete, undo
      expected: POST /relations/restore { snapshot }
  - id: TC-U-1548
    scenario: link dialog shows dry-run figures before confirming
    given: link dryRun answers { moved: 2, merged: 1, dropped: 0 }
    when: Link to saved stock… → pick CRWV
    then: the figures line reads "2 relations move to CRWV, 1 is merged …"; Link and move is disabled until the answer
    test_data:
      input: dryRun answer
      expected: figures text, enabled button
  - id: TC-U-1549
    scenario: Thai wording
    given: the NVDA dataset
    when: renderInThai the stock page
    then: group headings, criticality and segment labels are Thai; no English leak outside names and tickers (englishLeaks)
    test_data:
      input: th
      expected: expectNoEnglish passes
```

### T-007 — Web: watch points and the paste dialog

```yaml
- title: Watch points list and the Paste JSON dialog with preview
- description: >
  Implement ux-design.md §Watch points and §Paste JSON dialog in features/relations/:
  WatchPoints (numbered list, add and edit dialog, Move up/down with announcer, delete with
  Undo, 20 limit) with intents add-watch-point, edit-watch-point, move-watch-point,
  delete-watch-point, restore-watch-point; PasteDialog step 1 (Textarea, size counter, format
  Collapsible, parse errors shown from the preview's 400 with line and column) and step 2
  (groups, include checkbox per entry, outcome line, Match combobox, ambiguous choice, tier-2
  supplier checkboxes pre-ticked by tier2Guess, Add all watch points, Save N relations count),
  preview called directly through the api client, save through the paste-relations intent; focus
  and toast per ux-design. Covers FR-311, FR-313, FR-314, FR-316, NFR-306, NFR-307.
- agent: react-vite-developer
- depends_on: [T-005, T-006]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] Nothing is written before Save (the stub records no write request during preview)
- [ ] Already recorded and Error rows are unticked and disabled; an ambiguous row stays unticked until a stock is picked
- [ ] The entry list scrolls inside the dialog at 360 px
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1550
    scenario: invalid JSON keeps the text and shows the position
    given: preview answers 400 paste_invalid_json { line: 12, column: 5 }
    when: Preview
    then: "This is not valid JSON: line 12, column 5." under the box; the text is unchanged; focus on the box
    test_data:
      input: 400
      expected: error text with line and column
  - id: TC-U-1551
    scenario: the save button counts what will be written
    given: preview with 10 savable entries, 1 exists, 1 error, 1 ambiguous, 4 watch points
    when: step 2 opens; then untick 2 and pick a stock for the ambiguous row
    then: "Save 10 relations"; then "Save 9 relations"; with Add all ticked the button adds "+ 4 watch points"
    test_data:
      input: preview above
      expected: [10, 9]
  - id: TC-U-1552
    scenario: tier-2 with no supplier ticked is not counted
    given: ASML with tier2Guess [TSMC]
    when: untick TSMC under ASML
    then: the row says "Pick at least one supplier or untick"; the save count drops by 1
    test_data:
      input: untick
      expected: count - 1
  - id: TC-U-1553
    scenario: save sends the choices by index and closes
    given: step 2 with a forced new company on entry 3
    when: Save
    then: the action posts { text, choices[3].match: 'new', includeWatchPoints: true }; the dialog closes; toast with the four counts; focus on the Relations heading
    test_data:
      input: save
      expected: request choices as above
  - id: TC-U-1554
    scenario: watch-point move is announced and keeps focus
    given: points A, B, C
    when: Move down on A
    then: order B, A, C; live region "Moved to position 2 of 3"; focus on A's menu button
    test_data:
      input: move down A
      expected: [B, A, C]
```

### T-008 — Web: relations on the chains page

```yaml
- title: Show relations switch, Graph arrows, text list and the Lanes count line
- description: >
  Implement ux-design.md §Value chains, Graph and §Value chains, Lanes: the /chains loader adds
  GET /relations in parallel with the existing reads; readChainsView reads rel=1 (other values a
  note) and chainGraphSearch writes it with replace; RelationsSwitch (add shadcn switch, cn fix,
  i18n check of the ui file) beside the view switch, Graph only, hidden below 768 px;
  chainRelations over the selected chain's stocks in view; buildChainGraph returns edges;
  relation-edge.css (and an edge component only if needed) inside the graph import fence;
  stock-node hidden handles; legend, note and ChainRelationsList (Collapsible, in the page chunk);
  Lanes count line. No request on switch, scope, search or filter changes. Covers FR-310,
  FR-312, FR-316, NFR-302, NFR-306.
- agent: react-vite-developer
- depends_on: [T-001, T-004]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `@xyflow/*` is still imported by value only from the fenced files (TC-U-1102 and TC-C-1139 pass, the fence list updated if an edge file is added)
- [ ] The entry chunk stays within the TC-C-1142 bound
- [ ] Turning the switch, or changing scope, search or filter, sends no request
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-1555
    scenario: buildChainGraph returns edges only for relations inside the chain
    given: chain with NVDA, MU, MSFT; relations MU→NVDA (high), NVDA→MSFT (very_high), TSM→NVDA, competes(AMD, NVDA)
    when: buildChainGraph(chain, { relations })
    then: 2 edges; MU→NVDA with markerEnd and no strong class; NVDA→MSFT with class rel-strong; no edge for TSM or AMD
    test_data:
      input: dataset above
      expected: { edges: 2, strong: [NVDA→MSFT] }
  - id: TC-U-1556
    scenario: rel=1 is read and written with replace
    given: /chains?view=graph
    when: turning Show relations on, then off; then loading /chains?view=graph&rel=yes
    then: address gets rel=1 then loses it, history length unchanged; rel=yes shows a note and the switch off, address not rewritten
    test_data:
      input: [on, off, rel=yes]
      expected: [rel=1, no rel, note]
  - id: TC-U-1557
    scenario: no request on switch or filter change
    given: StubApi counting requests, /chains?view=graph
    when: switch on, change scope, type a search
    then: 0 new requests
    test_data:
      input: three changes
      expected: 0
  - id: TC-U-1558
    scenario: the note and the text list
    given: TC-U-1509 dataset in view
    when: switch on, open Relations in this chain
    then: note "2 relations shown · 11 lead outside this chain."; list items "MU supplies NVDA · HBM · High", "NVDA supplies MSFT · Very high"; names are links
    test_data:
      input: dataset
      expected: note and 2 items
  - id: TC-U-1559
    scenario: Lanes count line
    given: NVDA with 1 supplier and 1 customer in the chain view
    when: render Lanes
    then: NVDA's entry shows "1 supplier · 1 customer in this chain"; a stock with no relation in view shows no line
    test_data:
      input: dataset
      expected: line text
  - id: TC-U-1560
    scenario: below 768 px the switch is hidden and rel stays
    given: phone width, /chains?view=graph&rel=1
    when: render
    then: Lanes with the v1.1 note; no switch; address keeps rel=1; graph chunk not loaded
    test_data:
      input: 360 px
      expected: no switch, rel=1 kept
```

### T-009 — Design test cases — stock relations v1.0

```yaml
- title: Design test cases — stock relations v1.0
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, API (happy path + error paths + auth), frontend
  component, and E2E flows. Run Steps 0–4 (SUT definition → business flow → field specs
  → scenarios → test data). Output must be in TC-xxx format for software-tester-automation.
  Inputs: requirements.md, design.md, ux-design.md of this slice. Ids in the 1500 range
  (TC-A-15xx API, TC-C-15xx component, TC-E-15xx E2E), after the TC-U-1500..1560 of the tasks.
  Must cover every FR and NFR, and in particular: the two-user isolation proof for every route
  and every composite key; uniqueness across end types and the competes order under concurrent
  writes; the sweep (relation delete, stock delete, link) and Undo including conflicts; link
  move/merge/drop; tier-2 two hops and the tier2_unreachable rule; the owner's NVIDIA block end
  to end (preview outcomes, ambiguous US/TH ticker, tier-2 guess, race between preview and
  save, all or nothing); limits (500, 3,000, 150, 20, 200, 100 KB); BackupV4 round trip shape;
  the Graph arrows, note and text list, the no-request rule and the import fence; focus after
  every action; Thai and English with no English leaks; log privacy sentinels; axe and contrast
  in light and dark for the section, dialogs, paste preview and arrows; 360 px and keyboard-only
  paths; performance of NFR-301 and NFR-302. Save as
  docs/features/stock-relations/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-301–FR-316 and NFR-301–NFR-307 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-010 — Automate tests — stock relations v1.0

```yaml
- title: Automate tests — stock relations v1.0
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-009 into
  runnable scripts at the appropriate levels (Unit, API, Frontend Component, E2E).
  Run the full suite against the implementation. API cases in
  apps/api/src/modules/relations/relations.{routes,cases,auth,privacy,concurrency,atomicity,
  latency,supabase}.test.ts with helpers in apps/api/test/relations.ts (seedCompany,
  seedRelation, seedNvdaDataset = dataset SR-A); database cases in
  scripts/relations-integration.test.ts (RLS, Data API refusal, migration on populated data);
  web cases in features/relations/relations-cases-*.test.tsx and
  features/chains/chains-relations-cases-*.test.tsx; E2E specs e2e/sr-{entries,paste,link,
  chains,a11y,responsive,keyboard,privacy,perf}.spec.ts with e2e/lib/sr.ts (seed SR-A through
  apiAs, dialog and preview locators), SR_STATES in e2e/lib/states.ts for axe and the 360 px
  check (also walked in Thai through switchInPlace), apiAs helpers for the relation routes;
  sr-perf in FINAL_SPECS; an e2e/quick-map.json entry for features/relations/. Add
  pnpm test:report:sr (scripts/stock-relations-report.mjs) and write
  docs/features/stock-relations/v1.0/test-report.md; update CLAUDE.md for the tests, commands
  and the new module.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007, T-008, T-009]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-009 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage >= 95% lines for `packages/domain`; >= 85% for `apps/api/src/modules/relations` and `exports`; >= 70% for `apps/web/src/features`
- [ ] Test report produced with pass/fail per TC-id
- [ ] The full Investhesis gate is green

**Notes** — Report "T-010 done" with the full test report when all TCs pass. Any contrast or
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
