---
version: 1.0
status: review
date: 2026-12-05
requires: requirements.md, design.md, ux-design.md, dev-plan.md
task: T-009
---

# Test Cases: Stock Relations — suppliers, customers and competitors

Test design for [requirements.md](requirements.md), [design.md](design.md) and
[ux-design.md](ux-design.md). It keeps the 61 `TC-U-1500..1560` cases already written into tasks
T-001 to T-008 of [dev-plan.md](dev-plan.md) (same ids, none renumbered or redefined; section 3
indexes them and they are implemented and green) and adds three series in the same 1500 range:
`TC-A-1500..1549` (API, database, script and privacy), `TC-C-1500..1545` (web component, static and
build) and `TC-E-1500..1532` (end to end). `software-tester-automation` (T-010) turns every case
into a test whose title starts with its id. API cases go in
`apps/api/src/modules/relations/relations.{routes,cases,auth,privacy,concurrency,atomicity,latency,supabase}.test.ts`
(timing cases in `*.timing.test.ts`, which run alone) and `scripts/relations-integration.test.ts`;
component cases in `features/relations/relations-cases-*.test.tsx` and
`features/chains/chains-relations-cases-*.test.tsx`; E2E cases in `e2e/sr-*.spec.ts`.

**ID scheme.** Value Chains v2.0 owns 13xx and 14xx, i18n 10xx, Graph view 11xx. This slice uses
15xx. `TC-A`, `TC-C` and `TC-E` are numbered from 1500 inside their own series, so no id collides
(`TC-C-1500` and `TC-U-1500` differ by the level letter, as in every earlier slice).

> **Re-titling needed in T-010.** While T-004 and T-005 were built, three API tests were titled
> with ids the plan gives to other cases: the paste atomicity test (`TC-U-1541`, now **TC-A-1540**),
> the paste timing test (`TC-U-1542`, now **TC-A-1547**) and the backup test (`TC-U-1543`, which
> the plan gives to a web case; it is **TC-U-1541** in the plan and **TC-A-1543** here). T-010
> renames them so every title is unique and starts with the right id.

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-301..FR-316, NFR-301..NFR-307, UC-301..UC-309, OQ-301..OQ-307 (all resolved 2026-12-04) |
| design.md | the three tables and their constraints, the domain rules, the API contracts, the web design, ADR-301..308 |
| ux-design.md | exact copy, wireframes, tab order, focus targets, `data-*` hooks, responsive rules, the contrast points left to E2E |
| dev-plan.md T-001..T-008 | the 61 `TC-U-15xx` cases (extended, not duplicated) |
| the code as built | error codes (`relation_exists`, `tier2_unreachable`, `relation_limit`, `company_limit`, `company_name_taken`, `restore_conflict`, `watch_point_limit`, `watch_point_exists`, `paste_invalid_json`, `paste_not_object`, `paste_too_large`, `paste_too_many_entries`), the `{ snapshot }`/`{ restored }` shapes, the `rel=1` address, `data-relation-entry`, `data-relation-menu`, `data-relation-group`, `data-watch-point`, `data-watch-menu` |
| earlier test-cases.md | house format and the fixtures (`StubApi`, `apiAs`, `trackPointer`, `contrast.ts`, `switchInPlace`, `englishLeaks`, `STATES`) |

Levels: **Unit** (pure functions and database constraints, in the task contracts), **API**
(`app.inject` on the real database, or script level against local Supabase), **Component**
(Testing Library in jsdom), **Static** (source scan), **Build** (`vite build` into a temp folder),
**E2E** (Playwright, real web and API on local Supabase, admin-created users). Priority: P1 smoke,
P2 regression, P3 edge. Technique: EP, BVA, DT (decision table), ST (state transition), EG (error
guessing), UC (use case), 2U (two users), RC (race). Where the documents are silent the expected
value is marked **(proposed)** and listed in section 7.

**Case anatomy.** Level, Priority, Technique, covers, **Pre** (preconditions), **Input**,
**Expected** (expected output), **Mock needed**.

**Datasets.**

| Id | Contents |
|---|---|
| SR-A | User A. Stocks NVDA (held), MU, MSFT, META, AMD, AMZN, PTT (US) and PTT (TH). Outside companies TSMC (`TSM / 2330.TW`), Samsung Electronics (`005930.KS`), CoreWeave (`CRWV`), ASML. Relations: TSMC→NVDA (very high, "Wafers + CoWoS"), Samsung→NVDA (high), MU→NVDA (high, "HBM"), NVDA→MSFT (hyperscaler), NVDA→CoreWeave (neocloud, note "72%"), competes(AMD, NVDA), ASML→TSMC, ASML→Samsung. Four watch points on NVDA. |
| SR-B | User B with one stock, one company and one relation of their own (for two-user cases). |
| SR-C | One chain of 60 stocks with 300 relations among them, one investor. |
| SR-D | Limit datasets by bulk insert: 500 companies; 3,000 relations; a stock with 150 relations; a stock with 19 or 20 watch points. |
| Owner block | The NVIDIA JSON of the owner's request: 7 suppliers, 1 tier-2, 8 customers, 3 channel partners, 3 competitors, 4 edges (fixture `nvidia-paste.fixture.ts`). |

**Behaviour the cases rely on** (from the documents and the code):

- Every write is one transaction under the per-investor relations lock; limits and the sweep run
  under it. A failed write leaves nothing behind (NFR-303).
- `competes` is stored with the smaller id first; a `supplies` pair is directed; a supply and a
  competes of the same pair coexist.
- The sweep deletes outside companies with no relation to a saved stock after a relation delete,
  a stock delete and a link; the delete answer holds a snapshot that Undo posts back.
- The web groups and counts in `@investhesis/domain`; the stock page reads
  `GET /stocks/{id}/relations` unawaited; `/chains` reads `GET /relations` with its page data, so a
  switch, scope, search or filter change sends no request.
- Undo toasts last 5,000 ms. Focus after an action is placed after the re-read by `data-*`
  attributes.

## 1. SUT, flows and techniques

**SUT.** Outside companies, relations (`supplies`, `competes`) and watch points of one investor:
their routes, rules, the paste, the backup, the stock page section and dialogs, and the `/chains`
Graph and Lanes additions.

**Flows.** Happy: add a supplier, customer or competitor (saved stock or new outside company); see
tier-2 suppliers; edit; delete with Undo; link a company to a stock; paste the owner block; keep
watch points; see arrows on a chain. Alternative: Add supplier of X; force a match; ambiguous
ticker; Show all/More. Exception: duplicate pair, tier-2 unreachable, limits, restore conflict, a
stock gone meanwhile, a paste race, a failed save, a failed read, an expired session. Edge: Thai
and astral text, NUL, 360 px, reduced motion, 300 relations.

**Techniques.** BVA for every limit (120/40/200/1,000/300 code points; 20, 150, 200, 500, 3,000;
100 KB); DT for the sweep, the link, the tier-2 gate and the menus; ST for Undo, restore, the
dialogs and the preview; RC for uniqueness and the paste race; 2U for isolation of every route and
composite key; EG for logs, markup in names and faults through the repository seam.

## 2. Coverage matrix

| Test area | Unit | API | Component | E2E | Covered |
|---|---|---|---|---|---|
| Happy paths (add, edit, delete, link, paste, watch points, arrows) | TC-U | TC-A | TC-C | TC-E | ✓ |
| Validation, limits, boundaries | TC-U-1503, 1519..1524 | TC-A-1522..1525, 1532, 1541 | TC-C-1510, 1524 | TC-E-1530 | ✓ |
| Business rules (uniqueness, tier-2, sweep, link) | TC-U-1506..1509, 1520..1523 | TC-A-1505..1520 | TC-C-1503, 1521 | TC-E-1503..1505 | ✓ |
| State and Undo | TC-U-1529, 1530 | TC-A-1508, 1516, 1517, 1530 | TC-C-1522, 1526, 1531 | TC-E-1502, 1503, 1507 | ✓ |
| Concurrency and atomicity | TC-U-1533 | TC-A-1505..1508, 1521, 1531, 1538..1540, 1549 | — | TC-E-1510, 1511, 1528 | ✓ |
| Isolation and auth | TC-U-1521, 1531 | TC-A-1500..1503, 1542 | — | TC-E-1523, 1529 | ✓ |
| Privacy | TC-U-1535 | TC-A-1545 | TC-C-1535, 1536 | TC-E-1524, 1525, 1532 | ✓ |
| Accessibility, focus, keyboard | TC-U-1554 | — | TC-C-1504, 1505, 1521 | TC-E-1519..1522 | ✓ |
| Responsive (360 px) | — | — | TC-C-1543 | TC-E-1516..1518 | ✓ |
| Thai and English | TC-U-1549 | TC-A-1529 | TC-C-1533, 1534 | TC-E-1526 | ✓ |
| Performance | — | TC-A-1546, 1547 | TC-C-1545 | TC-E-1514 | ✓ |
| Security (RLS, Data API, migration) | TC-U-1519..1524 | TC-A-1502..1504, 1548 | — | — | ✓ |
| Backup format | TC-U-1510, 1541 | TC-A-1543, 1544 | — | TC-E-1527 | ✓ |
| Import fence and chunk size | — | — | TC-C-1544 | — | ✓ |

## 3. Cases already written into the tasks (TC-U-1500..1560)

Defined in the `Test cases` section of each task in [dev-plan.md](dev-plan.md); not redefined here.
All 61 are implemented and pass.

| Id | Scenario | Covers |
|---|---|---|
| TC-U-1500 | RelationInput normalises text and accepts both end types | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1501 | competes refuses supply fields | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1502 | an end cannot be itself and PartyRef takes exactly one key | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1503 | limits count code points | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1504 | unknown criticality, segment or key | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1505 | canonicalCompetes orders by code unit | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1506 | groupStockRelations splits suppliers, customers and competitors from both directions | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1507 | tier-2 suppliers join "via" and leave out direct suppliers | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1508 | name order is by code unit, not locale | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1509 | chainRelations draws only relations inside the stock set | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1510 | BackupV4 accepts the new arrays and refuses unknown keys | FR-301, FR-302, FR-303, FR-306, FR-310, FR-311, FR-312, FR-315 |
| TC-U-1511 | the owner's NVIDIA block maps to entries and watch points | FR-313, FR-314 |
| TC-U-1512 | invalid JSON reports line and column | FR-313, FR-314 |
| TC-U-1513 | size and entry limits | FR-313, FR-314 |
| TC-U-1514 | unknown customer type becomes other with the text kept | FR-313, FR-314 |
| TC-U-1515 | entry errors and ignored keys | FR-313, FR-314 |
| TC-U-1516 | tickerParts splits, normalises and reads .BK | FR-313, FR-314 |
| TC-U-1517 | matchEntry prefers one saved stock, then a company, else new | FR-313, FR-314 |
| TC-U-1518 | guessTier2 finds suppliers named in the relation text | FR-313, FR-314 |
| TC-U-1519 | one end type per end | FR-301, FR-302, FR-311, NFR-303, NFR-304 |
| TC-U-1520 | uniqueness spans end types and competes order | FR-301, FR-302, FR-311, NFR-303, NFR-304 |
| TC-U-1521 | rows of two users can never be joined | FR-301, FR-302, FR-311, NFR-303, NFR-304 |
| TC-U-1522 | cascades | FR-301, FR-302, FR-311, NFR-303, NFR-304 |
| TC-U-1523 | self, fields on competes and the has-stock rule | FR-301, FR-302, FR-311, NFR-303, NFR-304 |
| TC-U-1524 | name key unique per user, not across users | FR-301, FR-302, FR-311, NFR-303, NFR-304 |
| TC-U-1525 | add a supplier as a new outside company | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1526 | newCompany with a taken name reuses the company | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1527 | duplicate and reversed competes | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1528 | tier-2 between companies needs a link to a stock | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1529 | delete sweeps orphan companies and restore brings them back | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1530 | restore conflict is all or nothing | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1531 | two users are isolated | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1532 | link a company to a stock moves, merges and drops | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1533 | limits under concurrency | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1534 | deleting a stock sweeps companies | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1535 | no private text in the log | FR-302, FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, NFR-301, NFR-303, NFR-304, NFR-305 |
| TC-U-1536 | preview of the owner's block against a seeded user | FR-311, FR-313, FR-314, FR-315, NFR-301, NFR-303 |
| TC-U-1537 | confirm writes all in one step and reports counts | FR-311, FR-313, FR-314, FR-315, NFR-301, NFR-303 |
| TC-U-1538 | an entry that became exists between preview and confirm is skipped | FR-311, FR-313, FR-314, FR-315, NFR-301, NFR-303 |
| TC-U-1539 | a choice naming another user's stock | FR-311, FR-313, FR-314, FR-315, NFR-301, NFR-303 |
| TC-U-1540 | watch-point order survives delete and restore | FR-311, FR-313, FR-314, FR-315, NFR-301, NFR-303 |
| TC-U-1541 | backup carries the new data | FR-311, FR-313, FR-314, FR-315, NFR-301, NFR-303 |
| TC-U-1542 | groups render in order with headings and counts | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1543 | a failed relations read is local | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1544 | add a customer from the dialog | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1545 | Add outside company appears only without a name match | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1546 | 409 relation_exists offers Edit it | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1547 | delete with Undo restores the snapshot | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1548 | link dialog shows dry-run figures before confirming | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1549 | Thai wording | FR-303, FR-304, FR-305, FR-306, FR-307, FR-308, FR-309, FR-316, NFR-306, NFR-307 |
| TC-U-1550 | invalid JSON keeps the text and shows the position | FR-311, FR-313, FR-314, FR-316, NFR-306, NFR-307 |
| TC-U-1551 | the save button counts what will be written | FR-311, FR-313, FR-314, FR-316, NFR-306, NFR-307 |
| TC-U-1552 | tier-2 with no supplier ticked is not counted | FR-311, FR-313, FR-314, FR-316, NFR-306, NFR-307 |
| TC-U-1553 | save sends the choices by index and closes | FR-311, FR-313, FR-314, FR-316, NFR-306, NFR-307 |
| TC-U-1554 | watch-point move is announced and keeps focus | FR-311, FR-313, FR-314, FR-316, NFR-306, NFR-307 |
| TC-U-1555 | buildChainGraph returns edges only for relations inside the chain | FR-310, FR-312, FR-316, NFR-302, NFR-306 |
| TC-U-1556 | rel=1 is read and written with replace | FR-310, FR-312, FR-316, NFR-302, NFR-306 |
| TC-U-1557 | no request on switch or filter change | FR-310, FR-312, FR-316, NFR-302, NFR-306 |
| TC-U-1558 | the note and the text list | FR-310, FR-312, FR-316, NFR-302, NFR-306 |
| TC-U-1559 | Lanes count line | FR-310, FR-312, FR-316, NFR-302, NFR-306 |
| TC-U-1560 | below 768 px the switch is hidden and rel stays | FR-310, FR-312, FR-316, NFR-302, NFR-306 |

## 4. API, database and script cases (TC-A-1500..1549)

### TC-A-1500

**Every route needs a bearer token and a bad one writes nothing**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-304
- **Pre:** Supabase-mode app, valid keys; no stock data needed
- **Input:** Each of the 14 routes (stock relations, /relations, /outside-companies, link, restore, watch points, paste preview and save) with no header, `not.a.jwt`, expired, wrong audience and anonymous tokens
- **Expected:** 401 `unauthenticated` with `WWW-Authenticate: Bearer` on every call; row counts of the three tables unchanged; a valid token passes authentication on every route
- **Mock needed:** none (real keys, real database)

### TC-A-1501

**Another investor's id answers 404 on every route that takes one**

- **Level:** API · **Priority:** P1 · **Technique:** 2U · **Covers:** NFR-304, FR-305, FR-307, FR-308, FR-311
- **Pre:** Dataset SR-A for user A; user B signed in with one stock of their own
- **Input:** B calls: GET relations of A's stock; PATCH and DELETE A's relation; POST /relations with A's stock or company id on either end; PATCH A's company; link A's company to B's stock; link B's company to A's stock; restore with a snapshot naming A's stock; watch-point add, edit, move, delete, restore on A's rows; paste preview and save on A's stock; paste choice naming A's stock
- **Expected:** 404 `not_found` for each; A's rows unchanged (relations, companies, watch points, `updated_at`); B has no new company
- **Mock needed:** none

### TC-A-1502

**The database refuses a relation or watch point joining two investors**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-304, NFR-303
- **Pre:** Local Supabase, users A and B each with a stock and a company
- **Input:** Through SQL: A.stock→B.company, B.stock→A.company, A.company→B.company, a watch point of A on B's stock, a relation with `user_id` A and ends of B
- **Expected:** every statement fails with `23503`; no row inserted
- **Mock needed:** none (script-level, `scripts/relations-integration.test.ts`)

### TC-A-1503

**The new tables have RLS on, no policy, and the Data API refuses them**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-304
- **Pre:** Local Supabase stack running
- **Input:** Query `pg_tables`/`pg_policies` for the three tables; request each table through PostgREST with the anon key and with a signed-in user's token
- **Expected:** `rowsecurity` true and no policy for each; PostgREST answers 401/403/404 (no rows) for every table; no role other than the owner holds a privilege
- **Mock needed:** none

### TC-A-1504

**The migration applies on a database that already holds v2.0 data and changes none of it**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-303, NFR-304
- **Pre:** A database migrated to the v2.0 head with 3 users, stocks, lists, theses, chains and holdings; then the relations migration
- **Input:** Apply `*_stock_relations.sql`; compare every existing table's row counts and a checksum of its rows before and after
- **Expected:** three new tables exist and are empty; existing rows identical; `schema.drift.test.ts` passes with the three tables
- **Mock needed:** none

### TC-A-1505

**Two concurrent writes with the same new company name make one company**

- **Level:** API · **Priority:** P1 · **Technique:** RC · **Covers:** NFR-303, FR-301
- **Pre:** User with NVDA and AMD
- **Input:** In parallel: POST /relations `newCompany "TSMC"` to NVDA and POST /relations `newCompany "tsmc "` to AMD
- **Expected:** both 201; exactly one outside company (`name_key` `tsmc`); both relations point at it
- **Mock needed:** none

### TC-A-1506

**Two concurrent identical supplies relations make one**

- **Level:** API · **Priority:** P1 · **Technique:** RC · **Covers:** NFR-303, FR-302
- **Pre:** Stocks NVDA, MU
- **Input:** In parallel: two POST /relations supplies MU→NVDA
- **Expected:** one 201, one 409 `relation_exists` with `existingRelationId` of the first; one row
- **Mock needed:** none

### TC-A-1507

**Concurrent A-competes-B and B-competes-A make one relation, stored in canonical order**

- **Level:** API · **Priority:** P1 · **Technique:** RC · **Covers:** NFR-303, FR-302
- **Pre:** Stocks AMD, NVDA
- **Input:** In parallel: POST competes AMD→NVDA and POST competes NVDA→AMD
- **Expected:** one 201 and one 409 `relation_exists`; the stored row has `from` the smaller id; reading from either page shows it once
- **Mock needed:** none

### TC-A-1508

**Two restores of one snapshot make one set of rows**

- **Level:** API · **Priority:** P2 · **Technique:** RC · **Covers:** NFR-303, FR-305
- **Pre:** Delete of TSMC→NVDA that swept TSMC and ASML; snapshot S
- **Input:** In parallel: two POST /relations/restore S
- **Expected:** one 201, one 409 `restore_conflict`; exactly the snapshot's companies and relations exist once
- **Mock needed:** none

### TC-A-1509

**A relation that exists answers 409 across end types and both kinds**

- **Level:** API · **Priority:** P2 · **Technique:** DT · **Covers:** FR-302, FR-304
- **Pre:** Relations: stock→stock supplies, company→stock supplies, stock→company supplies, competes(stock,company)
- **Input:** POST the same pair again for each; POST the reverse supply for each; POST competes in reversed order
- **Expected:** same pair and competes reversed: 409 `relation_exists`; reverse supply: 201 (supply is directed); a supply and a competes of one pair coexist (201)
- **Mock needed:** none

### TC-A-1510

**Competes is stored with the smaller id first and read from both pages**

- **Level:** API · **Priority:** P2 · **Technique:** EP · **Covers:** FR-302, FR-303
- **Pre:** Stocks A and B where `A.id > B.id` by code unit
- **Input:** POST competes A→B; GET /stocks/A/relations and GET /stocks/B/relations
- **Expected:** stored `fromId` = B.id, `toId` = A.id; both pages list the other as a competitor; `fromId`/`toId` never exposes input order
- **Mock needed:** none

### TC-A-1511

**A tier-2 relation between two companies needs the customer company linked to a stock**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** FR-306, FR-302
- **Pre:** Company TSMC supplies NVDA; company ASML; company Orphan with a relation only to another company
- **Input:** POST supplies ASML→TSMC; POST supplies ASML→Orphan; POST competes between two companies; POST supplies Orphan→ASML where ASML has no stock link
- **Expected:** 201; 409 `tier2_unreachable`; 400 `validation_failed` on `to` (needs a stock); 409 `tier2_unreachable`
- **Mock needed:** none

### TC-A-1512

**The stock read lists direct relations and one second hop, never a third**

- **Level:** API · **Priority:** P1 · **Technique:** EP · **Covers:** FR-306, FR-303
- **Pre:** ASML→TSMC→NVDA and ASML→Samsung→NVDA through the API; Applied→ASML (a third hop) inserted by SQL, because the API refuses it (ASML has no stock link)
- **Input:** GET /stocks/NVDA/relations
- **Expected:** `relations` holds TSMC→NVDA, Samsung→NVDA, ASML→TSMC, ASML→Samsung; not Applied→ASML; `parties` names only parties of those relations; the same number of queries as for an empty stock plus a fixed few
- **Mock needed:** none

### TC-A-1513

**Deleting a relation keeps a company that still has a stock link**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** FR-307, FR-305
- **Pre:** TSMC supplies NVDA and AMD; ASML supplies TSMC
- **Input:** DELETE TSMC→NVDA
- **Expected:** snapshot holds that one relation and no company; TSMC and ASML stay (TSMC still supplies AMD)
- **Mock needed:** none

### TC-A-1514

**Deleting the last stock link sweeps the company and its company-to-company relations**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** FR-307
- **Pre:** TSMC supplies NVDA only; ASML supplies TSMC; Samsung supplies NVDA, and Samsung→ASML inserted by SQL (the API refuses it: ASML has no stock link)
- **Input:** DELETE TSMC→NVDA
- **Expected:** TSMC and ASML are swept (neither has a stock link left); the snapshot holds relations TSMC→NVDA, ASML→TSMC and Samsung→ASML (it cascades with ASML) and companies TSMC and ASML; Samsung stays with its NVDA relation
- **Mock needed:** none

### TC-A-1515

**Deleting a stock sweeps companies left with no stock link, and keeps the shared ones**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** FR-309, FR-307
- **Pre:** Fabrinet linked to NVDA only; Shared linked to NVDA and MSFT; ASML supplies Fabrinet
- **Input:** DELETE /stocks/NVDA
- **Expected:** 204; relations and watch points of NVDA gone; Fabrinet and ASML gone; Shared stays with its MSFT relation; chain memberships and lists of other stocks unaffected
- **Mock needed:** none

### TC-A-1516

**Undo restores ids, fields and times and the swept companies**

- **Level:** API · **Priority:** P1 · **Technique:** ST · **Covers:** FR-305, FR-307, NFR-303
- **Pre:** Delete from TC-A-1514
- **Input:** POST /relations/restore with the snapshot
- **Expected:** 201 `{ restored: { relations: 2, companies: 2 } }`; same ids, `created_at`, `updated_at`, fields; the page reads as before the delete
- **Mock needed:** none

### TC-A-1517

**A restore that conflicts changes nothing; a gone stock is 404**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** NFR-303, FR-305
- **Pre:** A snapshot S; then (a) a company with the same name key created, (b) a relation with the same pair created, (c) a row with the same relation id (not possible for another investor), (d) the stock deleted
- **Input:** POST /relations/restore S in each situation
- **Expected:** (a)(b) 409 `restore_conflict`; (d) 404 `not_found`; in every case the row counts equal those before the call
- **Mock needed:** none

### TC-A-1518

**Link dry run reports the figures and writes nothing**

- **Level:** API · **Priority:** P1 · **Technique:** EP · **Covers:** FR-308
- **Pre:** Company CoreWeave: NVDA→CoreWeave (note "72%"), competes(CoreWeave, AMD), CoreWeave→CRWV; stock CRWV has NVDA→CRWV with no note
- **Input:** POST link `{ stockId: CRWV, dryRun: true }`
- **Expected:** 200 `{ moved: 1, merged: 1, dropped: 1 }`; every table byte-identical afterwards (compare `updated_at`)
- **Mock needed:** none

### TC-A-1519

**Link moves, merges (stock's fields first, empty ones filled) and drops, then deletes the company**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** FR-308
- **Pre:** As TC-A-1518; the stock's relation has `role` "GPUs" and no `note`, the company's has `role` "x" and `note` "72%"
- **Input:** POST link `{ stockId: CRWV }`
- **Expected:** same figures; NVDA→CRWV keeps role "GPUs" and gains note "72%"; competes(AMD, CRWV) stored in canonical order; the CoreWeave→CRWV row is gone; the company is deleted; relation ids of moved rows unchanged
- **Mock needed:** none

### TC-A-1520

**Linking keeps a tier-2 company reachable and sweeps nothing it should not**

- **Level:** API · **Priority:** P2 · **Technique:** DT · **Covers:** FR-308, FR-307
- **Pre:** CoreWeave supplies NVDA; ASML supplies CoreWeave (tier-2); competes(CoreWeave, AMD)
- **Input:** Link CoreWeave to CRWV
- **Expected:** ASML→CoreWeave becomes ASML→CRWV (ASML now has a stock link and is not swept); competes(AMD, CRWV) in canonical order; only CoreWeave is deleted
- **Mock needed:** none

### TC-A-1521

**A fault in the middle of a link leaves everything as it was**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-303, FR-308
- **Pre:** Dataset of TC-A-1519 with the repository forced to fail on the third write
- **Input:** POST link
- **Expected:** 500; the company, all its relations and the stock's relations are unchanged; no partial move
- **Mock needed:** repository seam (vi.mock of the relations repository)

### TC-A-1522

**The 501st outside company is refused**

- **Level:** API · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-301, NFR-303
- **Pre:** 500 companies for the user (bulk insert)
- **Input:** POST /relations with a `newCompany` of a new name; with an existing name
- **Expected:** 409 `company_limit` for the new name; 201 for the existing name (reused); company count stays 500
- **Mock needed:** none

### TC-A-1523

**The 3,001st relation and the 151st on one party are refused**

- **Level:** API · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-302, NFR-303
- **Pre:** 3,000 relations for the user (bulk insert); another stock with 150 relations
- **Input:** POST one more on each
- **Expected:** 409 `relation_limit` for both; count unchanged; 2,999 and 149 still accept one
- **Mock needed:** none

### TC-A-1524

**Field limits count code points and refuse NUL**

- **Level:** API · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-301, FR-302
- **Pre:** A stock and a company
- **Input:** name of 120 and 121 "𝔸"; tickerText of 40 and 41; role of 200 and 201 "ก"; note of 1,000 and 1,001; `"a\u0000b"` in each; CRLF in role and note
- **Expected:** 120/40/200/1,000 accepted, above refused with 400 on the field path; NUL refused; stored text has LF, trimmed, empty stored as null
- **Mock needed:** none

### TC-A-1525

**Validation errors name their field and unknown keys are refused**

- **Level:** API · **Priority:** P2 · **Technique:** EG · **Covers:** FR-302, FR-304
- **Pre:** Two stocks
- **Input:** unknown key `weight`; `criticality` "critical"; `segment` "telco"; competes with `role`; same stock at both ends; two `newCompany` ends; malformed UUID in a path; empty PATCH `{}`; PATCH `competes` with `criticality`
- **Expected:** 400 `validation_failed` with `errors[].path` = the key (`weight`, `criticality`, `segment`, `role`, `to`, `to`); 400 for the bad id and the empty patch; the PATCH of competes names `criticality`
- **Mock needed:** none

### TC-A-1526

**PATCH writes only a changed field and null clears one**

- **Level:** API · **Priority:** P2 · **Technique:** EP · **Covers:** FR-305
- **Pre:** Relation with role "GPU", criticality high, note "n"
- **Input:** PATCH `{ role: "GPU" }`; PATCH `{ role: null, segment: "cloud" }`
- **Expected:** first: `updatedAt` unchanged; second: role null, segment cloud, criticality high kept, `updatedAt` moved
- **Mock needed:** none

### TC-A-1527

**Renaming a company ignores case and spaces for the clash, not for itself**

- **Level:** API · **Priority:** P2 · **Technique:** EP · **Covers:** FR-307
- **Pre:** Companies "TSMC" and "Micron"
- **Input:** PATCH Micron name " tsmc"; PATCH TSMC name "TSMC LTD" then "tsmc ltd"; PATCH TSMC `{ note: null, tickerText: "TSM" }`
- **Expected:** 409 `company_name_taken`; both TSMC renames 200 (the key of itself is not a clash); note cleared, ticker text set
- **Mock needed:** none

### TC-A-1528

**GET /relations lists stock-to-stock relations with counts of outside links**

- **Level:** API · **Priority:** P2 · **Technique:** EP · **Covers:** FR-310
- **Pre:** NVDA, MSFT, AMD; NVDA→MSFT; competes(AMD, NVDA); TSMC→NVDA; NVDA→CoreWeave
- **Input:** GET /relations
- **Expected:** `relations` holds the two stock-to-stock rows only; `outsideCounts` = `{ NVDA: 2 }`; another investor's rows absent
- **Mock needed:** none

### TC-A-1529

**GET /outside-companies lists companies by name with their relation count**

- **Level:** API · **Priority:** P3 · **Technique:** EP · **Covers:** FR-304, FR-307
- **Pre:** Companies "beta", "Alpha", "ไทย" with 1, 1 and 3 relations
- **Input:** GET /outside-companies
- **Expected:** order Alpha, beta, ไทย (code unit); `relationCount` each; `type` "company"
- **Mock needed:** none

### TC-A-1530

**Watch points keep a dense order through every operation**

- **Level:** API · **Priority:** P1 · **Technique:** ST · **Covers:** FR-311
- **Pre:** Stock with points P0..P4
- **Input:** move P4 up twice; delete P1; restore P1 at index 1; move P0 down; add one; delete P0 and restore it at index 9
- **Expected:** after each step `sort_order` is 0..n-1 with no gap or duplicate; restore at an index past the end appends; read order matches
- **Mock needed:** none

### TC-A-1531

**Two concurrent moves keep the order valid**

- **Level:** API · **Priority:** P2 · **Technique:** RC · **Covers:** FR-311, NFR-303
- **Pre:** Points A, B, C
- **Input:** In parallel: move A down and move C up
- **Expected:** both 200; order is a permutation of A, B, C with orders 0..2 and no constraint error
- **Mock needed:** none

### TC-A-1532

**Watch points: 20 per stock, text rules, and cascade with the stock**

- **Level:** API · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-311
- **Pre:** Stock with 19 points
- **Input:** add the 20th (ok) and 21st; restore a deleted point at 20 points; text of 300 and 301 code points; text of spaces; delete the stock
- **Expected:** 201, 409 `watch_point_limit`, 409 `watch_point_limit`; 300 ok, 301 and blank 400; the stock's points are deleted with it
- **Mock needed:** none

### TC-A-1533

**The paste preview classifies the owner block against a seeded investor and writes nothing**

- **Level:** API · **Priority:** P1 · **Technique:** UC · **Covers:** FR-313, FR-314
- **Pre:** Dataset SR-A (NVDA, MU, MSFT, META, AMD saved; company TSMC linked; MU→NVDA exists); the owner NVIDIA block
- **Input:** POST /stocks/NVDA/relations/paste/preview
- **Expected:** TSMC `company`, Micron `exists`, Microsoft, Meta, AMD `stock`, Sovereign AI `new`, ASML `new` with `tier2Guess` [TSMC]; `focalMismatch` false; four watch points; row counts of all tables equal before and after
- **Mock needed:** none

### TC-A-1534

**A ticker saved in both markets is ambiguous and `.BK` picks TH**

- **Level:** API · **Priority:** P1 · **Technique:** EP · **Covers:** FR-314
- **Pre:** Saved PTT in US and PTT in TH
- **Input:** preview entries with ticker "PTT" and "PTT.BK"
- **Expected:** "PTT": outcome `ambiguous` with both candidates; "PTT.BK": `stock` TH PTT
- **Mock needed:** none

### TC-A-1535

**The preview refuses what cannot be read and names it**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** FR-313
- **Pre:** A stock
- **Input:** text with a missing comma at line 3 column 19; 102,401 bytes; 201 entries; `[1]`; unknown top-level key and entry key; `focal` another ticker; an entry with no name
- **Expected:** 400 `paste_invalid_json` with `line` 3 `column` 19; 413 `paste_too_large`; 400 `paste_too_many_entries`; 400 `paste_not_object`; `ignored` lists each unknown key once; `focalMismatch` true; the nameless entry is `error`
- **Mock needed:** none

### TC-A-1536

**Save honours forced matches and skips an unresolved ambiguous entry**

- **Level:** API · **Priority:** P1 · **Technique:** DT · **Covers:** FR-314
- **Pre:** Preview of TC-A-1533 plus an ambiguous PTT
- **Input:** POST paste with: TSMC forced `{ newCompany }`; MSFT forced to another stock id; PTT included with no match
- **Expected:** a company "TSMC" is created beside the existing (name clash reuses it: no duplicate, **proposed**); MSFT relation points at the chosen stock; PTT counted in `skipped`; no partial rows for PTT
- **Mock needed:** none

### TC-A-1537

**Save of a tier-2 entry writes one relation per ticked supplier and skips one with none**

- **Level:** API · **Priority:** P1 · **Technique:** EP · **Covers:** FR-313, FR-306
- **Pre:** ASML tier-2 entry with guess [TSMC]
- **Input:** save with `tier2Customers` [TSMC, Samsung]; with []; with a key `entry:99` that does not exist
- **Expected:** two relations ASML→TSMC and ASML→Samsung; [] counts ASML as skipped and creates no ASML company; unknown key ignored
- **Mock needed:** none

### TC-A-1538

**An entry that became recorded or a company that appeared between preview and save causes no duplicate**

- **Level:** API · **Priority:** P1 · **Technique:** RC · **Covers:** FR-314, NFR-303
- **Pre:** Preview taken; then another request adds MSFT as a customer and a company "Fabrinet"
- **Input:** POST paste save with every entry included
- **Expected:** 201; MSFT counted in `skipped`; the pasted Fabrinet entry reuses the new company (companiesCreated one less); no duplicate row
- **Mock needed:** none

### TC-A-1539

**A paste that exceeds the watch-point limit writes nothing**

- **Level:** API · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-311, NFR-303
- **Pre:** Stock with 18 watch points; block with 4 edges and 3 suppliers
- **Input:** POST paste save with `includeWatchPoints: true`
- **Expected:** 409 `watch_point_limit`; no company, relation or watch point added
- **Mock needed:** none

### TC-A-1540

**A failing write inside the save leaves no row behind**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-303, FR-314
- **Pre:** The owner block; the relation insert forced to fail on its 12th call
- **Input:** POST paste save
- **Expected:** 500; counts of companies, relations, watch points equal those before; a retry without the fault saves everything
- **Mock needed:** repository seam

### TC-A-1541

**Paste limits at the API: 100 KB, 200 entries, 150 per party**

- **Level:** API · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-313, FR-302
- **Pre:** A stock
- **Input:** text of exactly 102,400 and 102,401 bytes; 200 and 201 entries; 150 supplier entries saved to one stock and a 151st
- **Expected:** ok / 413; ok / 400; the 151st is refused with `relation_limit` and nothing of the paste is written
- **Mock needed:** none

### TC-A-1542

**Paste choices naming another investor's party or an index out of range are refused**

- **Level:** API · **Priority:** P1 · **Technique:** 2U · **Covers:** NFR-304, FR-314
- **Pre:** User B's stock id; entries 0..21
- **Input:** choice `match: { stockId: B's }`; choice index 99; the same index twice
- **Expected:** 404 for the foreign id; 400 `validation_failed` for the index and the duplicate; nothing written
- **Mock needed:** none

### TC-A-1543

**The backup carries companies, relations and watch points in format version 4**

- **Level:** API · **Priority:** P1 · **Technique:** EP · **Covers:** FR-315
- **Pre:** Dataset SR-A
- **Input:** GET /exports/backup.json
- **Expected:** `formatVersion` 4; `outsideCompanies`, `relations`, `watchPoints` hold every row with ids; every relation end is an id of a stock or company in the file; no `userId`; parses with `BackupV4` and not with `BackupV3`; an empty account has three empty arrays
- **Mock needed:** none

### TC-A-1544

**The backup is one consistent snapshot and the CSV backup is unchanged**

- **Level:** API · **Priority:** P2 · **Technique:** EG · **Covers:** FR-315, NFR-303
- **Pre:** Dataset SR-A; a relation committed mid-export (repository mock as `exports.snapshot`)
- **Input:** GET backup.json; GET backup.csv before and after adding relations
- **Expected:** no relation points at a company missing from the file; backup.csv byte-identical before and after
- **Mock needed:** repository mock (snapshot)

### TC-A-1545

**No private text reaches a log line on any path**

- **Level:** API · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-305
- **Pre:** Log sink; sentinels in company name, ticker text, role, note, watch point, paste text
- **Input:** every write route on its 200/201, 400, 404, 409 and a forced 500 path; paste preview with a 400
- **Expected:** no log line and no problem body contains a sentinel; request ids present; pg errors logged by code and constraint only
- **Mock needed:** repository seam for the 500

### TC-A-1546

**Reads and single writes answer within 300 ms at the sized dataset**

- **Level:** API · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-301
- **Pre:** One investor: 500 stocks, 500 companies, 2,000 relations, a stock with 100 direct relations
- **Input:** p95 of 50 runs each: GET stock relations, POST, PATCH, DELETE and restore of one relation
- **Expected:** p95 under 300 ms for each; the read uses a fixed number of queries; figures logged
- **Mock needed:** none (timing file, runs alone)

### TC-A-1547

**Saving a paste of 200 entries answers within 1 s**

- **Level:** API · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-301
- **Pre:** Fresh stock; 150 supplier entries plus 50 tier-2 entries
- **Input:** p95 of 10 saves
- **Expected:** p95 under 1,000 ms; every save 201 `added: 200`
- **Mock needed:** none (timing file, runs alone)

### TC-A-1548

**The OpenAPI document declares the routes with bearer auth and the problem shapes**

- **Level:** API · **Priority:** P3 · **Technique:** EP · **Covers:** NFR-304
- **Pre:** App built with a database
- **Input:** GET /openapi.json
- **Expected:** every relations, outside-company, watch-point and paste path is present with `bearerAuth`; `relation_exists` carries `existingRelationId`; `paste_invalid_json` carries `line` and `column`
- **Mock needed:** none

### TC-A-1549

**Stock and company deletes in one request never deadlock with chain writes**

- **Level:** API · **Priority:** P2 · **Technique:** RC · **Covers:** NFR-303
- **Pre:** A stock in a chain with relations
- **Input:** In parallel 20 times: DELETE the stock and add/remove the stock in its chain
- **Expected:** every request ends 2xx/404; no 500, no deadlock error; sweep ran once
- **Mock needed:** none

## 5. Component, static and build cases (TC-C-1500..1545)

### TC-C-1500

**A group of more than 8 shows 8 and Show all N; the choice is kept until the page is left**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** FR-303
- **Pre:** StubApi: NVDA with 11 suppliers
- **Input:** open the stock page; press Show all 11; press Show fewer; navigate to another stock and back
- **Expected:** first shows 8 entries and a button named "Show all 11" (`aria-expanded` false); after the press 11 entries and "Show fewer"; going away and back starts collapsed
- **Mock needed:** StubApi

### TC-C-1501

**A long or multi-line note is clamped to two lines with More and Less**

- **Level:** Component · **Priority:** P3 · **Technique:** EP · **Covers:** FR-303
- **Pre:** one supplier with a note of 300 characters and one with a two-line note
- **Input:** press More, then Less
- **Expected:** collapsed shows `line-clamp-2` and a More button (`aria-expanded` false); expanded shows all and Less; a short note shows no button; line breaks kept
- **Mock needed:** StubApi

### TC-C-1502

**The section heading counts direct relations only and each group shows its own count**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** FR-303, FR-306
- **Pre:** NVDA with 5 suppliers, 3 customers, 1 competitor and 2 tier-2 entries
- **Input:** open the stock page
- **Expected:** heading "Relations" with "9 relations"; group headings "Suppliers · 5", "Tier-2 suppliers · 2", "Customers · 3", "Competitors · 1"; a stock with none shows the empty state and no count
- **Mock needed:** StubApi

### TC-C-1503

**The entry menu offers the actions of its kind**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-305, FR-307, FR-308, FR-306
- **Pre:** one entry of each kind: saved supplier, outside supplier, customer, competitor, tier-2 entry
- **Input:** open each entry's menu
- **Expected:** saved supplier: Edit, Delete, Add supplier of X; outside supplier: also Edit company and Link to saved stock…; customer and competitor: Edit, Delete (outside ones add the company items); tier-2: Edit link, Delete link (+ company items for an outside party); no Add supplier of X outside suppliers
- **Mock needed:** StubApi

### TC-C-1504

**Menu buttons are named by party and role, so the list of buttons is unambiguous**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-306
- **Pre:** NVDA dataset SR-A
- **Input:** list the buttons whose name starts with "Actions for"
- **Expected:** names are "Actions for TSMC as a supplier", "… Microsoft as a customer", "… AMD as a competitor", "… ASML as a tier-2 supplier"; no two equal
- **Mock needed:** StubApi

### TC-C-1505

**Criticality, kind and the outside mark are text, not colour alone**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-306, FR-303
- **Pre:** entries with every criticality, an outside company, a held stock
- **Input:** read the entry text; render in light and dark
- **Expected:** badges read "Very high", "High", "Medium", "Low"; "Outside" and "Held" are words; none depends on a colour class to be understood
- **Mock needed:** StubApi

### TC-C-1506

**Empty, loading and failed states render in place**

- **Level:** Component · **Priority:** P1 · **Technique:** ST · **Covers:** FR-303
- **Pre:** three StubApi variants: no relations, a pending read, a rejected read
- **Input:** open the stock page
- **Expected:** empty: text "No suppliers, customers or competitors recorded for NVDA yet." with Add relation and Paste JSON; loading: `aria-busy` block with sr-only "Loading relations"; failed: alert with Retry; in all three the header and the Thesis section show
- **Mock needed:** StubApi (`deferred`)

### TC-C-1507

**While a re-read runs the last relations stay on screen**

- **Level:** Component · **Priority:** P2 · **Technique:** ST · **Covers:** FR-303
- **Pre:** a delete or an edit whose re-read is held
- **Input:** save an edit and watch the section until the re-read answers
- **Expected:** no skeleton at any point after the first read; the new data replaces the old when it arrives
- **Mock needed:** StubApi (`deferred`)

### TC-C-1508

**The kind radios are worded from the stock and set the body's direction**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-304
- **Pre:** NVDA page; saved stocks MSFT, AMD and a company TSMC
- **Input:** for each kind pick the party and save
- **Expected:** supplier of NVDA: `from` the party, `to` NVDA, role/criticality/note sent; customer: `from` NVDA, segment sent; competitor: kind `competes`, only note sent (role/criticality/segment fields are not shown)
- **Mock needed:** StubApi

### TC-C-1509

**Segment shows only for a customer; a competitor has the note only**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** FR-304
- **Pre:** open the add dialog
- **Input:** switch the radios and read the fields
- **Expected:** supplier: role, criticality, note; customer: role, criticality, segment, note; competitor: note only
- **Mock needed:** StubApi

### TC-C-1510

**Typed text is cut at its limits in code points and the counter follows**

- **Level:** Component · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-302, FR-304
- **Pre:** the add dialog
- **Input:** type 250 "ก" into role, 1,100 characters into note, 50 into ticker text, paste 130 "𝔸" as a company name
- **Expected:** role holds 200, note 1,000 (counter "1,000 / 1,000"), ticker 40, name 120 code points; no `maxLength` truncation of astral characters
- **Mock needed:** StubApi

### TC-C-1511

**Enter in a single-line field submits and Enter in the note is a line break**

- **Level:** Component · **Priority:** P3 · **Technique:** EP · **Covers:** FR-304
- **Pre:** the add dialog with a party chosen
- **Input:** press Enter in role; press Enter in note
- **Expected:** role: the form submits once; note: a line break is inserted and nothing is sent
- **Mock needed:** StubApi

### TC-C-1512

**Edit shows the sentence and sends only what changed; no change toasts and sends nothing**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-305
- **Pre:** a supplier entry TSMC→NVDA
- **Input:** open Edit; press Save unchanged; change the role; clear the note
- **Expected:** dialog description "TSMC supplies NVDA"; unchanged: toast "No changes to save", no request, dialog closes; changed: PATCH body `{ role }` then `{ note: null }`
- **Mock needed:** StubApi

### TC-C-1513

**Problems of the save show where the investor can act**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-304, FR-305
- **Pre:** the add or edit dialog
- **Input:** answer 404, 409 `relation_limit`, 409 `company_limit`, 400 with `errors[0].path` `role`, 500
- **Expected:** 404: "This stock or company no longer exists." and the dialog stays; limits: the limit text; 400: the message on the role field with `aria-invalid`; 500: the generic save failure; the dialog never closes on a failure
- **Mock needed:** StubApi

### TC-C-1514

**Add supplier of X fixes the customer and leaves the page stock out of the list**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-306
- **Pre:** NVDA page with supplier TSMC (company)
- **Input:** TSMC menu → Add supplier of TSMC; choose ASML; save
- **Expected:** title "Add supplier of TSMC"; no kind radios; body `{ kind: supplies, from: ASML, to: { companyId: TSMC } }`; NVDA and TSMC are not offered in the combobox
- **Mock needed:** StubApi

### TC-C-1515

**The party combobox searches ticker, name and ticker text, once per opening**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-304
- **Pre:** saved stocks and outside companies including Thai names
- **Input:** open, type "tsm", "ไทย", "2330"; close; open again
- **Expected:** matching options in "Saved stocks" and "Outside companies"; `GET /stocks` and `GET /outside-companies` once per opening; options are `option`s inside a `listbox` and the group labels are announced
- **Mock needed:** StubApi

### TC-C-1516

**A failed list read says so in the combobox and a retry works**

- **Level:** Component · **Priority:** P3 · **Technique:** ST · **Covers:** FR-304
- **Pre:** the first read of the parties rejects
- **Input:** open the combobox; close; open
- **Expected:** `role="alert"` "Couldn't load stocks and companies."; the next opening reads again and lists
- **Mock needed:** StubApi

### TC-C-1517

**A 409 relation_exists shows Edit it and the edit dialog opens that relation**

- **Level:** Component · **Priority:** P1 · **Technique:** ST · **Covers:** FR-304
- **Pre:** POST answers 409 with `existingRelationId`
- **Input:** press Add, then Edit it
- **Expected:** alert "This relation is already recorded."; the Add dialog is replaced by the Edit dialog of that relation (one dialog in the page, not two)
- **Mock needed:** StubApi

### TC-C-1518

**Edit company shows the usage count and a taken name on the field**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-307
- **Pre:** TSMC with 3 relations
- **Input:** open Edit company; rename to a taken name; then to a free one; change nothing and save
- **Expected:** "Used in 3 relations."; 409 `company_name_taken` → "Another outside company has this name." on the name field (`aria-invalid`); success toast "Company updated"; unchanged: "No changes to save"
- **Mock needed:** StubApi

### TC-C-1519

**The link dialog counts first, confirms second, and offers the matching stock first**

- **Level:** Component · **Priority:** P1 · **Technique:** ST · **Covers:** FR-308
- **Pre:** company with ticker text "CRWV"; stocks CRWV and AMD saved
- **Input:** open Link to saved stock…; open the picker; pick a stock
- **Expected:** CRWV is listed before AMD; the figures line shows a spinner until the dry run answers and the confirm button is disabled meanwhile; then "N relations move to CRWV, M merged …, K dropped …" and the button enables; Cancel returns focus to the entry menu button
- **Mock needed:** StubApi (`deferred`)

### TC-C-1520

**A failed link keeps the dialog and says why**

- **Level:** Component · **Priority:** P2 · **Technique:** ST · **Covers:** FR-308
- **Pre:** the link POST answers 404 and then 500
- **Input:** confirm twice
- **Expected:** the dialog stays open with the message each time; nothing on the page changed; the confirm can be pressed again
- **Mock needed:** StubApi

### TC-C-1521

**After a delete focus goes to the next entry, else the previous, else the group heading, else the section heading**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-305, NFR-306
- **Pre:** groups of three, one and zero entries after the delete
- **Input:** delete the first, the last, the only entry of a group, the only entry of the section
- **Expected:** focus lands on the next entry's menu button; the previous one's; the group heading; the section heading — each after the re-read, never on `body`
- **Mock needed:** StubApi

### TC-C-1522

**The delete toast lasts 5 s and Undo restores; a conflict says so**

- **Level:** Component · **Priority:** P1 · **Technique:** ST · **Covers:** FR-305
- **Pre:** fake timers; DELETE answers a snapshot; restore answers 201 then 409
- **Input:** delete; wait 4,999 ms; press Undo; repeat for 409
- **Expected:** the toast carries Undo with a 5,000 ms duration; Undo posts `{ snapshot }`; success "Relation restored", 409 "Couldn't restore the relation."
- **Mock needed:** StubApi, fake timers

### TC-C-1523

**The stock delete confirmation says how many relations go, and nothing while unknown**

- **Level:** Component · **Priority:** P2 · **Technique:** DT · **Covers:** FR-309
- **Pre:** relations loaded (N = 21), N = 1, N = 0, loading, failed
- **Input:** open Delete on the stock page
- **Expected:** "This also deletes its 21 relations."; "…its 1 relation."; nothing for 0, loading and failed (a failed read never says 0)
- **Mock needed:** StubApi

### TC-C-1524

**The watch-point dialog counts to 300 and refuses blank text**

- **Level:** Component · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-311
- **Pre:** the add dialog
- **Input:** type 310 characters; submit blank; submit "  a  "
- **Expected:** text cut at 300 with "300 / 300"; blank shows "Write what to watch." and sends nothing; "a" is sent trimmed
- **Mock needed:** StubApi

### TC-C-1525

**Move up and down are disabled at the ends and Add point is aria-disabled at 20**

- **Level:** Component · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-311
- **Pre:** lists of 1, 3 and 20 points
- **Input:** open menus; press Add point at 20
- **Expected:** first has no Move up, last no Move down, a single point neither; at 20 Add point is `aria-disabled` with the tooltip "20 watch points is the most allowed." and does not open the dialog
- **Mock needed:** StubApi

### TC-C-1526

**Delete of a watch point offers Undo that puts it back at its place**

- **Level:** Component · **Priority:** P2 · **Technique:** ST · **Covers:** FR-311
- **Pre:** points A, B, C; delete B
- **Input:** press Delete, then Undo within 5 s
- **Expected:** toast with Undo; the restore body carries the deleted point and index 1; focus after the delete is on C's menu button
- **Mock needed:** StubApi

### TC-C-1527

**Paste step 1 counts bytes, shows the format help and keeps focus after an error**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-313
- **Pre:** the paste dialog
- **Input:** paste 4.2 KB of text; open Show the format; Preview with a 400 `paste_too_large` and with `paste_too_many_entries`
- **Expected:** counter "4.2 / 100 KB"; the sample and the meaning of criticality and type appear; the matching message shows under the box; the text is unchanged and the box has focus
- **Mock needed:** StubApi

### TC-C-1528

**Paste step 2 groups entries in section order with icon-and-text outcomes**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-314
- **Pre:** a preview with every outcome in every section
- **Input:** open step 2
- **Expected:** sections Suppliers, Tier-2, Customers, Channel partners, Competitors, Watch points; each row is a named group with a checkbox "Include X" and an outcome line (icon aria-hidden, text); the summary line counts matches, new, recorded, errors
- **Mock needed:** StubApi

### TC-C-1529

**Recorded and error rows are disabled; an ambiguous row needs a pick**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-314
- **Pre:** preview with exists, error, ambiguous rows
- **Input:** try to tick each; pick a stock for the ambiguous row
- **Expected:** exists/error: unticked and disabled; ambiguous: unticked and disabled until a stock is picked, then ticked; the Save count follows
- **Mock needed:** StubApi

### TC-C-1530

**A tier-2 row lists the ticked suppliers and the stock's saved ones, pre-ticked by the guess**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-313, FR-306
- **Pre:** preview with suppliers TSMC (paste), Micron (saved supplier), Samsung (paste, unticked)
- **Input:** open step 2; untick Samsung's row
- **Expected:** options are TSMC and Micron; Samsung drops out when its own row is unticked; pre-ticked per `tier2Guess`; with none ticked "Pick at least one supplier or untick" and the count drops
- **Mock needed:** StubApi

### TC-C-1531

**Back keeps the text and Save failure keeps the preview**

- **Level:** Component · **Priority:** P2 · **Technique:** ST · **Covers:** FR-314
- **Pre:** step 2 reached; the save answers 409
- **Input:** press Back; Preview again; Save
- **Expected:** step 1 shows the same text; the preview is recomputed; a failed save shows "Nothing was saved: …" with Try again and the choices intact; nothing is written before Save
- **Mock needed:** StubApi

### TC-C-1532

**The focal mismatch and the ignored keys are shown as status notes**

- **Level:** Component · **Priority:** P3 · **Technique:** EP · **Covers:** FR-313
- **Pre:** preview with `focalMismatch` true and `ignored` ["sources", "weight"]
- **Input:** open step 2
- **Expected:** two `role="status"` notes: the block is about another stock; "Not used: sources, weight."
- **Mock needed:** StubApi

### TC-C-1533

**Every new screen reads in Thai with no English outside names and tickers**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-316, NFR-306
- **Pre:** Thai language; the section, add, edit, company, link, watch, paste (both steps) dialogs and the chains switch, list and Lanes line
- **Input:** open each; run `englishLeaks`
- **Expected:** no `[A-Za-z]{3,}` outside the allowlist of party names, tickers, role/note text typed in English and the format sample
- **Mock needed:** StubApi

### TC-C-1534

**The catalogues have the same keys, labels are looked up by key, and the literal scan passes**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** FR-316
- **Pre:** the source tree
- **Input:** `bundles`, `typed-keys`, `literal-scan` and problem-code tests
- **Expected:** en and th `relations` have the same keys; criticality, segment, kind labels exist for every canonical key; no literal UI text in `features/relations/`
- **Mock needed:** none

### TC-C-1535

**Text typed by the investor is shown as typed, in any language, and never as HTML**

- **Level:** Component · **Priority:** P1 · **Technique:** EG · **Covers:** FR-316, NFR-305
- **Pre:** a company name `<img src=x onerror=alert(1)>`, a note with `**bold**`, a role in Thai
- **Input:** render the section, the list on /chains and the paste preview
- **Expected:** shown verbatim as text; no element created; no markdown; the source scan finds no `dangerouslySetInnerHTML`, `innerHTML` or markdown library in `features/relations/` and the graph folder
- **Mock needed:** StubApi

### TC-C-1536

**The relations folder makes no network call of its own**

- **Level:** Component · **Priority:** P2 · **Technique:** EG · **Covers:** NFR-305
- **Pre:** the source tree
- **Input:** scan `features/relations/` for `fetch(`, XMLHttpRequest, sendBeacon, WebSocket, `https?://`, storage writes
- **Expected:** none found; every read goes through the api client in the stock page loader
- **Mock needed:** none

### TC-C-1537

**rel=1 is read and written with replace; other values are a note and off; rel survives scope, search and view changes**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-310, NFR-302
- **Pre:** /chains?view=graph
- **Input:** toggle the switch on and off; load `rel=yes`, `rel=0`, `rel=1&rel=1`; change scope, search, view and chain
- **Expected:** on writes `rel=1` (replace, history length unchanged), off removes it; invalid values give one note each and the address is not rewritten; other params and `rel` are kept by every other change
- **Mock needed:** StubApi

### TC-C-1538

**The note and the legend say what is drawn and what leads out**

- **Level:** Component · **Priority:** P1 · **Technique:** DT · **Covers:** FR-310
- **Pre:** chains with 0, 1 and 2 drawn relations; 0, 1 and 11 leading out
- **Input:** switch on
- **Expected:** "2 relations shown · 11 lead outside this chain."; "1 relation shown · 1 leads outside this chain."; none: "No relations between the stocks of this chain." plus "9 lead outside it." only when non-zero; legend only when something is drawn
- **Mock needed:** StubApi

### TC-C-1539

**The text list gives every arrow and links the stocks**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-310, NFR-306
- **Pre:** two drawn relations (one with role and criticality, one competes)
- **Input:** open Relations in this chain
- **Expected:** "MU supplies NVDA · HBM · High" and "AMD competes with NVDA"; each stock name is a link to its page; closed by default; the trigger has `aria-controls`
- **Mock needed:** StubApi

### TC-C-1540

**Arrow style by criticality and kind; competes has no arrowhead; edges are not focusable**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** FR-310
- **Pre:** relations of every criticality and both kinds
- **Input:** `buildChainGraph` and the canvas
- **Expected:** very high and high carry `rel-strong`; medium, low and not set do not; supplies has an arrowhead at the customer, competes none and is dashed; no edge is focusable, selectable or draggable; the canvas description gains the "list below the graph" sentence
- **Mock needed:** none (pure) / StubApi

### TC-C-1541

**Lanes show the count line only when a count is above zero, with plural rules**

- **Level:** Component · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-312
- **Pre:** a stock with 0, 1 and 3 suppliers/customers/competitors in view
- **Input:** render Lanes in English and Thai
- **Expected:** "1 supplier · 1 customer in this chain", "3 suppliers"; nothing for zero; Thai uses one form; the line is text, not a link; the count follows search and scope (only stocks in view)
- **Mock needed:** StubApi

### TC-C-1542

**Switching, scope, search and filter send no request; arrows redraw for the new set**

- **Level:** Component · **Priority:** P1 · **Technique:** EP · **Covers:** NFR-302, FR-310
- **Pre:** Graph with relations on
- **Input:** toggle; change scope; type a search; apply a filter; pick another chain
- **Expected:** the stub records no new request; the arrows and note match the stocks in view each time
- **Mock needed:** StubApi (request count)

### TC-C-1543

**Below 768 px the switch is hidden, Lanes show with the note, rel stays**

- **Level:** Component · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-307, FR-310
- **Pre:** matchMedia 360
- **Input:** /chains?view=graph&rel=1
- **Expected:** no switch, no Graph region; the "needs a wider screen" note; the address keeps `view=graph&rel=1`; the graph chunk is not requested
- **Mock needed:** StubApi (`mediaFor`)

### TC-C-1544

**The React Flow import fence and the entry chunk bound hold**

- **Level:** Component · **Priority:** P2 · **Technique:** EG · **Covers:** NFR-302
- **Pre:** source tree and a production build into a temp folder
- **Input:** the fence scan (value imports only in `chain-graph.tsx`, `stage-group-node.tsx`, `stock-node.tsx`) and the chunk-size test
- **Expected:** no other file imports `@xyflow/*` by value; the entry chunk grows by at most the switch and the address code (bound updated in the task that adds them, proposed +2 KB gzip); `relation-edge.css` is imported only by `chain-graph.tsx`
- **Mock needed:** build

### TC-C-1545

**Drawing 300 relations among 60 stocks takes under 300 ms in jsdom (logged)**

- **Level:** Component · **Priority:** P3 · **Technique:** EP · **Covers:** NFR-302
- **Pre:** 60 stocks in one chain, 300 relations among them
- **Input:** turn the switch on; time to the last edge in the DOM
- **Expected:** median of 5 under 300 ms (jsdom bound, logged; the browser figure is TC-E-1514)
- **Mock needed:** StubApi (timing file)

## 6. End-to-end cases (TC-E-1500..1532)

### TC-E-1500

**Add a supplier that is an outside company (UC-301) and see it on the page**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-304, FR-301, FR-303
- **Pre:** fresh user with NVDA saved; sign in
- **Input:** NVDA page → Add relation → Supplier of NVDA → type "TSMC" → Add outside company → ticker "TSM / 2330.TW" → criticality Very high → role "Wafers + CoWoS" → Add
- **Expected:** toast "Added TSMC as a supplier"; the entry appears under Suppliers with "Outside" and "Very high" and takes focus; reload shows it; the API has one company and one relation
- **Mock needed:** real API (`apiAs` to read back)

### TC-E-1501

**Add a customer that is a saved stock and a competitor (UC-302, UC-303)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-304, FR-303
- **Pre:** NVDA, MSFT, AMD saved
- **Input:** Add relation → Customer of NVDA → MSFT, segment Hyperscaler; Add relation → Competitor → AMD with a note; open MSFT's page
- **Expected:** NVDA shows Microsoft under Customers › Hyperscaler and AMD under Competitors; MSFT's page shows NVDA as a supplier and AMD's shows NVDA as a competitor (one fact, both pages)
- **Mock needed:** real API

### TC-E-1502

**Edit, delete and Undo a relation from its menu (UC-305)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-305
- **Pre:** NVDA with supplier TSMC
- **Input:** menu → Edit relation → change role and criticality → Save; menu → Delete relation → Undo within 5 s; delete again and let the toast expire
- **Expected:** the entry updates and takes focus; delete removes it at once with a toast "Removed TSMC as a supplier"; Undo brings it back with the same fields; after expiry it stays gone
- **Mock needed:** real API

### TC-E-1503

**Deleting the last link of an outside company removes it and Undo brings back the swept ones**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-307, NFR-303
- **Pre:** TSMC supplies NVDA; ASML supplies TSMC
- **Input:** delete TSMC→NVDA; read the toast; Undo
- **Expected:** toast names ASML as removed too; companies gone in the API; after Undo both relations and both companies exist with their ids
- **Mock needed:** real API

### TC-E-1504

**Record a second-hop supplier from a supplier's menu (UC-304)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-306
- **Pre:** TSMC outside supplier of NVDA
- **Input:** TSMC menu → Add supplier of TSMC → "ASML" as a new outside company → Add
- **Expected:** NVDA shows Tier-2 suppliers · 1 with ASML "via TSMC"; the tier-2 entry has Edit link and Delete link
- **Mock needed:** real API

### TC-E-1505

**Link an outside company to a saved stock (UC-308)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-308
- **Pre:** Fabrinet outside supplier of NVDA; FN saved later
- **Input:** Fabrinet menu → Link to saved stock… → FN; read the figures; Link and move
- **Expected:** figures appear before the button enables; after: toast "Fabrinet is now linked to FN"; NVDA's supplier entry is now a stock line with a link; FN's page shows NVDA as a customer; no outside company left
- **Mock needed:** real API

### TC-E-1506

**Deleting a stock says how many relations go and sweeps the companies**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-309, FR-307
- **Pre:** NVDA with 4 relations to companies and 1 to a stock
- **Input:** open Delete on NVDA
- **Expected:** text "This also deletes its 5 relations."; after confirm the stock, its relations and companies with no other link are gone; the other stock keeps its page
- **Mock needed:** real API

### TC-E-1507

**Keep and reorder watch points (UC-309)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-311
- **Pre:** NVDA with no watch points
- **Input:** Add point ×3; Edit the second; Move the third up; Delete the first and Undo
- **Expected:** order after each step as expected; a live message "Moved to position 2 of 3"; focus stays on the moved point's menu button; reload keeps the order
- **Mock needed:** real API

### TC-E-1508

**Paste the owner NVIDIA block end to end (UC-307)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-313, FR-314, FR-311, FR-316
- **Pre:** dataset SR-A seeded through the API
- **Input:** Paste JSON → paste the block → Preview → read outcomes → untick one → Save
- **Expected:** outcomes as TC-A-1533; the Save button shows the count; after Save the dialog closes, focus is on the Relations heading, the toast reads "21 relations added · 17 outside companies created · 4 watch points added · 1 skipped"; the page shows the groups; the API holds exactly those rows
- **Mock needed:** real API

### TC-E-1509

**An ambiguous ticker asks which stock and the choice is saved**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** FR-314
- **Pre:** saved PTT in US and TH; block with "PTT"
- **Input:** Preview; pick TH · PTT; Save
- **Expected:** the row is unticked and `aria-invalid` until picked; the relation points at the TH stock
- **Mock needed:** real API

### TC-E-1510

**Another tab records a relation between preview and save: it is skipped, not duplicated**

- **Level:** E2E · **Priority:** P2 · **Technique:** RC · **Covers:** FR-314, NFR-303
- **Pre:** two pages of one user
- **Input:** tab 1 previews; tab 2 adds MSFT as a customer; tab 1 saves
- **Expected:** toast counts MSFT as skipped; one MSFT relation in the API
- **Mock needed:** real API (two contexts)

### TC-E-1511

**A save the server refuses leaves nothing behind and the preview stays**

- **Level:** E2E · **Priority:** P2 · **Technique:** EG · **Covers:** NFR-303, FR-314
- **Pre:** NVDA with 19 watch points
- **Input:** paste a block with 3 edges; Save with "Add all watch points" ticked
- **Expected:** message "Nothing was saved: …" with Try again; the preview and choices stay; the API has no new company, relation or watch point
- **Mock needed:** real API

### TC-E-1512

**Show relations draws the arrows, the note and the list on /chains (UC-306)**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** FR-310
- **Pre:** chain "AI & Semis" with MU, NVDA, MSFT; relations as TC-U-1509
- **Input:** Graph → Show relations on
- **Expected:** two arrows (supplier to customer, arrowhead at the customer; the very high one thick); note "2 relations shown · 11 lead outside this chain."; the list has both items with links; off returns the v1.1 canvas
- **Mock needed:** real API

### TC-E-1513

**rel=1 and view survive reload, Back and sharing the link**

- **Level:** E2E · **Priority:** P2 · **Technique:** ST · **Covers:** FR-310
- **Pre:** /chains?view=graph
- **Input:** switch on; reload; navigate to /stocks and Back; open the address in a new tab
- **Expected:** the switch is on each time; history grew by no entry from the switch; `chain` and `scope` kept
- **Mock needed:** real API

### TC-E-1514

**Drawing 300 relations among 60 stocks takes under 300 ms and the switch sends no request**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-302
- **Pre:** dataset SR-C: one chain of 60 stocks, 300 relations
- **Input:** start timing at the switch press; stop when the last edge is in the DOM; network spy during the press, a scope change, a search and a filter
- **Expected:** median of 5 under 300 ms; zero requests from the four actions
- **Mock needed:** real API; `page.on("request")`

### TC-E-1515

**Lanes show the relation line per stock**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** FR-312
- **Pre:** dataset of TC-E-1512
- **Input:** /chains (Lanes)
- **Expected:** NVDA reads "1 supplier · 1 customer in this chain"; XOM none; a search that hides MU removes the supplier count
- **Mock needed:** real API

### TC-E-1516

**The Relations section works at 360 px with no sideways scroll**

- **Level:** E2E · **Priority:** P1 · **Technique:** EP · **Covers:** NFR-307
- **Pre:** viewport 360×740; dataset SR-A
- **Input:** open the stock page; open each dialog (add, edit, company, link, watch, paste)
- **Expected:** `document.documentElement.scrollWidth <= 360` in every state; header buttons stack full width; entry badges wrap under the name; menu button stays top right
- **Mock needed:** real API

### TC-E-1517

**The paste preview scrolls inside its dialog at 360 px**

- **Level:** E2E · **Priority:** P1 · **Technique:** EP · **Covers:** NFR-307, FR-314
- **Pre:** 360×740; the 22-entry block
- **Input:** Preview
- **Expected:** the dialog fills the screen, the entry list scrolls inside it (`scrollHeight > clientHeight`), the page does not; Save stays visible
- **Mock needed:** real API

### TC-E-1518

**On /chains at 360 px the switch is hidden, rel stays, Lanes carry the count line**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-307, FR-310, FR-312
- **Pre:** 360×740; /chains?view=graph&rel=1
- **Input:** open
- **Expected:** no switch, Lanes with the wider-screen note, the count line visible, the address unchanged
- **Mock needed:** real API

### TC-E-1519

**No serious axe finding in any new state, in four theme and language variants**

- **Level:** E2E · **Priority:** P1 · **Technique:** EP · **Covers:** NFR-306, FR-316
- **Pre:** states in `SR_STATES`: section (filled, empty, loading, error), menu open, add dialog (each kind, exists error), edit dialog, company dialog, link dialog (counting, ready), watch dialog, paste step 1 (error), step 2 (all outcomes), chains Graph with arrows and list open
- **Input:** run axe in light, dark, Thai light, Thai dark (`switchInPlace`); modal states disable `aria-hidden-focus` as the other walkers do
- **Expected:** no violation of impact serious or critical; the walker names each failing state in its title
- **Mock needed:** real API

### TC-E-1520

**Arrows, the Outside badge and the focus rings reach their contrast in both themes**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-306, FR-310
- **Pre:** chain with a thick and a thin arrow and a dashed competes line; entries with the Outside badge
- **Input:** `applyTheme` light then dark; measure stroke against the canvas and the badge border against the card, and the text of every new control with `contrast.ts`
- **Expected:** strokes and badge border at least 3:1; text at least 4.5:1; the thick stroke is also named in the list
- **Mock needed:** real API

### TC-E-1521

**Every action is reachable and operable by keyboard alone, with focus where the UX says**

- **Level:** E2E · **Priority:** P1 · **Technique:** UC · **Covers:** NFR-306, FR-304, FR-305, FR-311
- **Pre:** pointer tracked (`trackPointer`)
- **Input:** Tab to Add relation; fill and save; open an entry menu with Enter; Edit; Delete; the toast's Undo; Move up; the paste dialog from Preview to Save; the Show relations switch
- **Expected:** no pointer event fired; focus after add/edit is the entry's menu button, after delete the neighbour, after paste the section heading; Esc closes a combobox first, then the dialog and returns focus to the opener
- **Mock needed:** real API

### TC-E-1522

**Dialogs trap focus, start on the right control and return it**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** NFR-306
- **Pre:** each dialog
- **Input:** open and cancel with Esc, the Cancel button and the × ; tab around
- **Expected:** initial focus: first radio (add), the company combobox (Add supplier of X), the first field (edit), Cancel in the link alert dialog; focus returns to the opener; Tab never leaves the dialog
- **Mock needed:** real API

### TC-E-1523

**Another investor cannot see or change this investor's relations through the UI or the API**

- **Level:** E2E · **Priority:** P1 · **Technique:** 2U · **Covers:** NFR-304, FR-303
- **Pre:** users A and B; A has dataset SR-A
- **Input:** B opens A's stock URL; B calls the API with A's ids (GET, PATCH, DELETE, paste, backup); B's backup
- **Expected:** B sees the not-found page; every API call 404; B's backup has none of A's companies, relations or watch points
- **Mock needed:** real API (`apiAs`)

### TC-E-1524

**The paste and every relation action send no request outside the API**

- **Level:** E2E · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-305
- **Pre:** network spy for all origins
- **Input:** run add, edit, delete, link, watch points and the whole paste flow
- **Expected:** every request goes to the app origin or the API; none to another host; the paste text appears in no URL and in no request to a third party
- **Mock needed:** real API; `page.on("request")`

### TC-E-1525

**Company names, roles, notes and watch points do not reach the server log**

- **Level:** E2E · **Priority:** P1 · **Technique:** EG · **Covers:** NFR-305
- **Pre:** sentinel strings typed into every field and the paste box
- **Input:** run the flows; read `dev-server.log` without the `[vite]` lines (as TC-E-516)
- **Expected:** no sentinel found; request ids present
- **Mock needed:** real API

### TC-E-1526

**The slice reads in Thai on every screen and typed Thai text sorts by code unit**

- **Level:** E2E · **Priority:** P1 · **Technique:** EP · **Covers:** FR-316, FR-303
- **Pre:** Thai names and notes; Thai UI
- **Input:** `switchInPlace(page, "th")` on the stock page, each dialog, paste, chains Graph and Lanes; add companies "ก", "ข", "Alpha", "beta"
- **Expected:** `englishLeaks` finds none outside names, tickers and typed text; entries order "Alpha", "beta", "ก", "ข" (code unit) in both languages; switching language re-words the page with no request but the one settings save
- **Mock needed:** real API

### TC-E-1527

**The JSON backup carries the relations and its shape is documented**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** FR-315
- **Pre:** dataset SR-A
- **Input:** download backup.json from /import-export
- **Expected:** `formatVersion` 4; arrays of the expected sizes; ids consistent; parses with `BackupV4`; the CSV backup unchanged
- **Mock needed:** real API

### TC-E-1528

**A relation another tab deleted shows "no longer exists" and nothing else breaks**

- **Level:** E2E · **Priority:** P2 · **Technique:** RC · **Covers:** FR-305
- **Pre:** two pages of one user
- **Input:** tab 2 deletes a relation; tab 1 presses Edit then Save on it; tab 1 deletes it too
- **Expected:** edit: "This stock or company no longer exists." and the dialog stays; delete: a failure toast, the entry disappears after the re-read; the page stays usable
- **Mock needed:** real API

### TC-E-1529

**An expired session during an action ends at sign-in, with the action not repeated**

- **Level:** E2E · **Priority:** P3 · **Technique:** ST · **Covers:** NFR-304
- **Pre:** access token expired and refresh failing
- **Input:** press Add in the add dialog
- **Expected:** the app goes to sign-in with the notice; after signing in no relation was created; no sensitive text in the address
- **Mock needed:** real API

### TC-E-1530

**The 20 watch point limit and the limits of a relation are met in the UI**

- **Level:** E2E · **Priority:** P2 · **Technique:** BVA · **Covers:** FR-311, FR-302
- **Pre:** NVDA with 19 points; a user near the limits (bulk seeded through the API)
- **Input:** add the 20th; try to add a 21st; add a 151st relation to one stock
- **Expected:** Add point becomes `aria-disabled` with the tooltip; the 151st shows the limit message in the dialog; nothing created
- **Mock needed:** real API

### TC-E-1531

**Existing pages are unchanged: stock page cards, Lanes without relations, Graph with the switch off**

- **Level:** E2E · **Priority:** P2 · **Technique:** EP · **Covers:** FR-303, FR-310
- **Pre:** a user with stocks, chains and no relations
- **Input:** open /stocks/:id, /chains, /chains?view=graph
- **Expected:** Relations section shows its empty state under the other cards and above Thesis; Lanes have no count lines; the Graph with the switch off is the v1.1/v2.0 canvas with the stage arrows
- **Mock needed:** real API

### TC-E-1532

**Typed names that look like markup are shown as text everywhere**

- **Level:** E2E · **Priority:** P2 · **Technique:** EG · **Covers:** NFR-305, FR-316
- **Pre:** a company named `<script>alert(1)</script>` and a note with `[x](javascript:alert(1))`
- **Input:** add it, view the section, the chains list and the paste preview
- **Expected:** text appears verbatim; no dialog, no navigation, no element injected; no console error
- **Mock needed:** real API

## 7. Traceability

Every requirement maps to at least one case (checked when this document was written).

| Requirement | Cases |
|---|---|
| FR-301 | TC-A-1505, TC-A-1522, TC-A-1524, TC-E-1500, TC-U T-001 (1500..1510, 11 cases), TC-U T-003 (1519..1524, 6 cases) |
| FR-302 | TC-A-1506, TC-A-1507, TC-A-1509, TC-A-1510, TC-A-1511, TC-A-1523, TC-A-1524, TC-A-1525, TC-A-1541, TC-C-1510, TC-E-1530, TC-U T-001 (1500..1510, 11 cases), TC-U T-003 (1519..1524, 6 cases), TC-U T-004 (1525..1535, 11 cases) |
| FR-303 | TC-A-1510, TC-A-1512, TC-C-1500, TC-C-1501, TC-C-1502, TC-C-1505, TC-C-1506, TC-C-1507, TC-E-1500, TC-E-1501, TC-E-1523, TC-E-1526, TC-E-1531, TC-U T-001 (1500..1510, 11 cases), TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-304 | TC-A-1509, TC-A-1525, TC-A-1529, TC-C-1508, TC-C-1509, TC-C-1510, TC-C-1511, TC-C-1513, TC-C-1515, TC-C-1516, TC-C-1517, TC-E-1500, TC-E-1501, TC-E-1521, TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-305 | TC-A-1501, TC-A-1508, TC-A-1513, TC-A-1516, TC-A-1517, TC-A-1526, TC-C-1503, TC-C-1512, TC-C-1513, TC-C-1521, TC-C-1522, TC-E-1502, TC-E-1521, TC-E-1528, TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-306 | TC-A-1511, TC-A-1512, TC-A-1537, TC-C-1502, TC-C-1503, TC-C-1514, TC-C-1530, TC-E-1504, TC-U T-001 (1500..1510, 11 cases), TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-307 | TC-A-1501, TC-A-1513, TC-A-1514, TC-A-1515, TC-A-1516, TC-A-1520, TC-A-1527, TC-A-1529, TC-C-1503, TC-C-1518, TC-E-1503, TC-E-1506, TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-308 | TC-A-1501, TC-A-1518, TC-A-1519, TC-A-1520, TC-A-1521, TC-C-1503, TC-C-1519, TC-C-1520, TC-E-1505, TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-309 | TC-A-1515, TC-C-1523, TC-E-1506, TC-U T-004 (1525..1535, 11 cases), TC-U T-006 (1542..1549, 8 cases) |
| FR-310 | TC-A-1528, TC-C-1537, TC-C-1538, TC-C-1539, TC-C-1540, TC-C-1542, TC-C-1543, TC-E-1512, TC-E-1513, TC-E-1518, TC-E-1520, TC-E-1531, TC-U T-001 (1500..1510, 11 cases), TC-U T-008 (1555..1560, 6 cases) |
| FR-311 | TC-A-1501, TC-A-1530, TC-A-1531, TC-A-1532, TC-A-1539, TC-C-1524, TC-C-1525, TC-C-1526, TC-E-1507, TC-E-1508, TC-E-1521, TC-E-1530, TC-U T-001 (1500..1510, 11 cases), TC-U T-003 (1519..1524, 6 cases), TC-U T-005 (1536..1541, 6 cases), TC-U T-007 (1550..1554, 5 cases) |
| FR-312 | TC-C-1541, TC-E-1515, TC-E-1518, TC-U T-001 (1500..1510, 11 cases), TC-U T-008 (1555..1560, 6 cases) |
| FR-313 | TC-A-1533, TC-A-1535, TC-A-1537, TC-A-1541, TC-C-1527, TC-C-1530, TC-C-1532, TC-E-1508, TC-U T-002 (1511..1518, 8 cases), TC-U T-005 (1536..1541, 6 cases), TC-U T-007 (1550..1554, 5 cases) |
| FR-314 | TC-A-1533, TC-A-1534, TC-A-1536, TC-A-1538, TC-A-1540, TC-A-1542, TC-C-1528, TC-C-1529, TC-C-1531, TC-E-1508, TC-E-1509, TC-E-1510, TC-E-1511, TC-E-1517, TC-U T-002 (1511..1518, 8 cases), TC-U T-005 (1536..1541, 6 cases), TC-U T-007 (1550..1554, 5 cases) |
| FR-315 | TC-A-1543, TC-A-1544, TC-E-1527, TC-U T-001 (1500..1510, 11 cases), TC-U T-005 (1536..1541, 6 cases) |
| FR-316 | TC-C-1533, TC-C-1534, TC-C-1535, TC-E-1508, TC-E-1519, TC-E-1526, TC-E-1532, TC-U T-006 (1542..1549, 8 cases), TC-U T-007 (1550..1554, 5 cases), TC-U T-008 (1555..1560, 6 cases) |
| NFR-301 | TC-A-1546, TC-A-1547, TC-U T-004 (1525..1535, 11 cases), TC-U T-005 (1536..1541, 6 cases) |
| NFR-302 | TC-C-1537, TC-C-1542, TC-C-1544, TC-C-1545, TC-E-1514, TC-U T-008 (1555..1560, 6 cases) |
| NFR-303 | TC-A-1502, TC-A-1504, TC-A-1505, TC-A-1506, TC-A-1507, TC-A-1508, TC-A-1516, TC-A-1517, TC-A-1521, TC-A-1522, TC-A-1523, TC-A-1531, TC-A-1538, TC-A-1539, TC-A-1540, TC-A-1544, TC-A-1549, TC-E-1503, TC-E-1510, TC-E-1511, TC-U T-003 (1519..1524, 6 cases), TC-U T-004 (1525..1535, 11 cases), TC-U T-005 (1536..1541, 6 cases) |
| NFR-304 | TC-A-1500, TC-A-1501, TC-A-1502, TC-A-1503, TC-A-1504, TC-A-1542, TC-A-1548, TC-E-1523, TC-E-1529, TC-U T-003 (1519..1524, 6 cases), TC-U T-004 (1525..1535, 11 cases) |
| NFR-305 | TC-A-1545, TC-C-1535, TC-C-1536, TC-E-1524, TC-E-1525, TC-E-1532, TC-U T-004 (1525..1535, 11 cases) |
| NFR-306 | TC-C-1504, TC-C-1505, TC-C-1521, TC-C-1533, TC-C-1539, TC-E-1519, TC-E-1520, TC-E-1521, TC-E-1522, TC-U T-006 (1542..1549, 8 cases), TC-U T-007 (1550..1554, 5 cases), TC-U T-008 (1555..1560, 6 cases) |
| NFR-307 | TC-C-1543, TC-E-1516, TC-E-1517, TC-E-1518, TC-U T-006 (1542..1549, 8 cases), TC-U T-007 (1550..1554, 5 cases) |

## 8. Gaps, risks and proposed decisions

| # | Gap or risk | Handling |
|---|---|---|
| 1 | A name clash on a forced "new outside company" in the paste (TC-A-1536): the API reuses the existing company by name key rather than failing | **(proposed)** reuse, as `POST /relations` does; the preview shows "New outside company" only when no company has that key, so a clash arises only from a race or a forced choice |
| 2 | The entry-chunk bound after the relations code (TC-C-1544) | **(proposed)** keep the v1.1 bound plus 2 KB gzip for the switch and the address code; the arrows and list are in the lazy chunk and the page chunk |
| 3 | Real-browser timing (TC-E-1514) on a busy machine | measured as a median of five; the figure is logged; the bound is the NFR, not a tighter one |
| 4 | Server-side `relationCount` for the stock delete wording counts the relations loaded for the page (direct ones only) | matches the sentence of FR-309 ("its N relations"); outside companies swept are not counted (documented in TC-C-1523) |
| 5 | No contrast measurement for React Flow's attribution link in the new state | unchanged by this slice; covered by the v1.1 TC-E-1112 |
| 6 | The owner's original NVIDIA block is not in the repository | the fixture has the same counts and shapes; T-010 swaps in the real block when the owner supplies it |
| 7 | Cases not designed: relations in concentration, filters, CSV (out of scope), a page of all companies, third hops | out of scope in requirements.md; a regression case (TC-E-1531) proves the existing pages are unchanged |
