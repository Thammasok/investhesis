---
version: 2.0
status: draft
date: 2026-11-30
requires: requirements.md, design.md, ux-design.md, dev-plan.md
task: T-011
---

# Test Cases: Value Chains, managed chains and membership editing

Test design for [requirements.md](requirements.md), [design.md](design.md) and
[ux-design.md](ux-design.md). It keeps the 75 `TC-U-1300..1402` cases already written into tasks
T-001 to T-010 of [dev-plan.md](dev-plan.md) (same ids, none renumbered or redefined; section 3
indexes them) and adds three series in the 1300 range: `TC-A-1300..1352` (API, database, script,
contract and privacy), `TC-C-1300..1346` (web component, static and build) and `TC-E-1300..1339`
(end to end). `software-tester-automation` (T-012) turns every case into a test whose title starts
with its id. API cases go in `apps/api/src/modules/chains/chains.v2.*.test.ts` and
`scripts/chains-migration.test.ts`, component cases in `features/chains/chains-v2-cases-*.test.tsx`
and `features/stocks/value-chains-*.test.tsx`, E2E cases in `e2e/vcm-*.spec.ts`.

**ID scheme.** Value Chains v1.0 owns 900..944, v1.1 owns 1100..1146, i18n 10xx, and the Faster
Test Suite plan 1200. This slice uses 13xx: `TC-U-1300..1402` (in the tasks), and `TC-A`, `TC-C`, `TC-E` numbered from 1300 inside their own series, so no id collides
(a `TC-C-1300` and a `TC-U-1300` differ by level letter, as in every earlier slice).

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-201..FR-219, NFR-201..NFR-208, UC-201..UC-208, OQ-201..OQ-209 (all resolved 2026-11-30) |
| design.md | tables and constraints, the conversion SQL, API contracts, domain rules (`decideEdit`, `parseChainCell`, `groupChains`, lenses, `BackupV3`), the chain lock, ADR-201..214 |
| ux-design.md | exact copy, wireframes, tab order, focus targets, `data-*` hooks, contrast points left to E2E, responsive rules |
| dev-plan.md T-001..T-010 | the 75 `TC-U-13xx..14xx` cases (extended, not duplicated), and the compatibility steps that keep `main` green |
| v1.0 and v1.1 test-cases.md | house format, datasets VC-A, VC-C, VCG-F, fixtures (`vcA`, `apiOf`, `serverApi`, `StubApi`, `apiAs`, `trackPointer`, `contrast.ts`, `VC_STATES`, `switchInPlace`, `englishLeaks`) |

Levels: **Unit** (pure functions and database constraints, in the task contracts), **API**
(`app.inject` on the real database, or script level against local Supabase), **Component**
(Testing Library in jsdom), **Static** (source scan), **Build** (`vite build` into a temp folder),
**E2E** (Playwright, real web and API on local Supabase, admin-created users). Priority: P1 smoke,
P2 regression, P3 edge. Technique: EP, BVA, DT (decision table), ST (state transition), EG (error
guessing), UC (use case), 2U (two users), PBT (property based), RC (race). Where the three
documents are silent the expected value is marked **(proposed)** and listed in section 9.

**Case anatomy.** Level, Priority, Technique, covers, **Pre** (preconditions), **Input**,
**Expected** (expected output), **Mock needed**.

**Behaviour the cases rely on** (from the documents and the v1.0 and v1.1 code):

- A chain is a row of `app.chains` with a dense `sort_order` from 0; a membership is a row of
  `app.chain_stocks` with a position (`Upstream`, `Midstream`, `Downstream`, `Integrated`, or
  `null` = no position). Chain id is the address key: `chain=<id>`, `valueChain=<id>`,
  `valueChainPosition=<id>:<Position>`. Old addresses by `chainKey` or name still read while such a
  chain exists (FR-218, OQ-208); a bare position (`valueChainPosition=Upstream`) is a note.
- Every write of the slice is one transaction under the per-investor chain lock. A write that
  fails leaves nothing behind (NFR-203).
- A query change (scope, search, filter, view, chain) sends no request; an action sends its one
  write and then the loader re-reads (stocks, lists, settings, chains).
- Undo toasts last 5000 ms. After every action focus goes to the target of ux-design User flow,
  found by `data-chain-heading=<id>`, `data-chain-menu=<id>`, `data-area-heading=<id>:<area>`,
  `data-stock-entry=<chainId>:<stockId>`, `data-chain-add=<id>`, `data-area-add=<id>:<area>`.
- Limits: 200 chains per user, 20 chains per stock, 500 code points per description, 60 per name,
  200 stocks per add, 1,000 import rows. Lengths count code points.
- jsdom has no layout: component cases check DOM, props, request logs and spy arguments; E2E
  checks pixels, overflow, focus position and computed colours.

**Test data sets.**

| Set | Content |
|---|---|
| VCM-A | One user U, rate `36.500000`. Chains in order: "AI & Semis" (description of three lines: `Compute, memory and the equipment that makes them.` plus two more lines), "Oil & Gas", "Gaming", "EV Batteries" (empty, no description). Stocks: NVDA (held, 10 x 100 USD, so ฿36,500.00) in AI & Semis Upstream **and** Gaming Midstream; TSM (held, THB 200 x 100) AI & Semis Midstream; ASML AI & Semis Upstream (not held); MSFT (held, unvalued) AI & Semis Downstream; INTC AI & Semis Integrated; PTT (held, THB 100 x 400) Oil & Gas Midstream; PTTEP Oil & Gas Upstream; BCP Oil & Gas no position; GAME Gaming Downstream; AAPL and KO in no chain. Figures: AI & Semis 6 stocks, 4 held; Upstream 2 stocks (NVDA, ASML) 1 held; Gaming 2 stocks, 1 held; `stockCount` of every chain counts all memberships. |
| VCM-B | User V: chains "AI & Semis" (same name as U's) and "Banks", stocks with the same tickers as U's. Isolation counterpart of VCM-A. |
| VCM-C | One user: 200 chains, 500 stocks, 2,000 memberships (NFR-201); a variant with 250 stocks and one empty chain for the 200 per add boundary. |
| VCM-D | One user: 200 stocks in 20 chains of 10, 400 memberships (each stock in two chains) (NFR-202). |
| VCM-M | Migration dataset on the pre-migration schema (old columns only). Two users X and Y. X: "AI & Semis" (earliest-created spelling "ai semis"? no, "AI & Semis") on 4 stocks written as `AI & Semis`, `ai & semis`, ` AI & Semis ` (outer spaces) and `AI &  Semis` (two inner spaces, a distinct chain), positions Upstream, Midstream, `None`, null; "Oil & Gas" on 2 stocks; "Banks" on 6 stocks (the largest); a Thai name `น้ำมัน` on 2 stocks; the same Thai name in NFD form on 1 stock; a whitespace-only `value_chain`; a stock with no chain; 3 stocks sharing created_at to the microsecond (tie by id). Y: "AI & Semis" on 2 stocks and "Banks" on 1, so keys repeat across users. Held stocks with a USD and a THB holding and a saved rate. |
| VCM-F | Odd names for rendering and URL safety (as VCG-F): `<img src=x onerror=alert(1)>`, `A&B/C?d=e#f%20+g`, 60 x "😀", a 60-character word without spaces, "İstanbul Oil", "น้ำมัน" typed in NFC and in NFD, a description with `<b>x</b>`, CRLF and 500 code points, and a stock named `<b>bold</b>`. |
| VCM-P | The prototype's CSV: 35 US stocks, one `value_chain` and one `value_chain_position` each, committed fixture of the Stock Lists slice (`apps/api/test/fixtures/imports/`), with at least 4 distinct chain names, positions in mixed case and an empty position. |
| VCM-R | Round-trip dataset: 12 stocks, 5 chains in a non-alphabetical order, stocks in 1 to 4 chains each with every position and no position, a chain name containing `>` (`Gas > Power`), one with an en dash and one with `&`. |
| Users | U, V (two users, VCM-A and VCM-B) for isolation; every test file uses its own random user ids. |

## 1. SUT definition

**System under test.** Managed value chains end to end: the tables `app.chains` and
`app.chain_stocks` and their migrations; the domain rules (`ChainInput`, `ChainPatch`,
`ChainAddStocks`, `StockChainRef`, `decideEdit`, `parseChainCell`, `formatChainCell`, `groupChains`,
the two chain lenses, `BackupV3`); the chain routes; the stock, import and export routes as far
as they read or write chains; and the web: `/chains` (Lanes and Graph) with its dialogs and menus,
the stock form's Value chains section, the stock page's Value chains card, filters,
concentration, the import preview and the Thai/English text. The v1.0 grouping figures and the
v1.1 canvas are reused and must not move.

| Part | Inputs | Outputs | Boundaries and invariants |
|---|---|---|---|
| Conversion migration | old `value_chain`, `value_chain_position`, `created_at` | `chains`, `chain_stocks` | one chain per (user, `chainKey`), earliest-created spelling, order by size then title (code unit), `None` and null become no position, nothing orphaned, one transaction |
| Chain routes | `ChainInput`, `ChainPatch`, `ChainMove`, `ChainAddStocks`, `ChainRemoveStocks`, `MembershipPatch`, `ChainRestore` | `Chain`, `StockChain`, snapshots | name key unique per user, dense order, 200 chains, 20 per stock, 200 per add, 404 for another user's ids, all or nothing, lock per user |
| Stock routes | `chains: StockChainRef[]` | `Stock.chains` in chain order | id or name refs, names create chains at the end, no duplicate chain, 20 refs, legacy keys unknown |
| Import / export | `value_chain`, `value_chain_position`, `value_chains` | `newChains`, `chainsCreated`, CSV columns, `BackupV3` | last `>` splits, `;` separates, union with `value_chains` winning, update mode replaces the set, cell round trip |
| `/chains` page | chains, stocks, rate, scope, filters, view | Lanes cards, Graph, dialogs, menus, toasts | saved order, empty chains, hidden-chains note, figures per chain, no request for a query change, one re-read per action |
| Stock form and page | chains list, stock | rows, bodies, errors, card | one chain once per stock, Create option rules, `chains` sent only when changed, 20 rows |
| Lenses and filters | `stock.chains` | groups, options, addresses | multi-value by id, `Chain › Position` labels, chain order, old addresses read once |
| Text | catalogues `en`, `th` | every label | no English in Thai, chain names as typed, no markup from data |

## 2. Business flow map

- **Happy path (UC-201..UC-207).** Open `/chains` with saved chains; New chain "EV Batteries" with a
  description; Add stocks to Upstream; Move a stock to Midstream; Edit the name; Move the chain up;
  open the stock form and put NVDA in a second chain; see both on the stock page; delete a chain
  and Undo.
- **Alternative flows (UC-208).** Merge by renaming into an existing name; Add from the Graph
  header; create a chain from the stock form's Create option; import the prototype CSV, a file
  with `value_chains`, then update mode; export, then import into a clean account; open an old
  bookmark with a chain name or key.
- **Exception flows.** Name taken; chain limit; stock chain limit; chain gone in another tab;
  merge appeared after load (409); network failure and 5xx in each dialog; Undo after the name
  was taken; Undo after a stock was deleted; add racing a chain delete; two merges in opposite
  directions; invalid positions and cells in a file; 401 during an action.
- **Edge cases.** 0 / 1 / 199 / 200 / 201 chains; 0 / 1 / 200 / 201 stocks per add; 19 / 20 / 21
  chains per stock; names of 60 and 61 code points, emoji, Thai NFC and NFD, markup, `>`; empty
  chain, empty account, no stocks; one stock in several chains counted in each; both views;
  360 px; Thai; dark theme; keyboard only; reduced motion.

## 3. Existing coverage (TC-U-13xx and 14xx in dev-plan.md, kept as written)

| Task | Ids | What they cover |
|---|---|---|
| T-001 domain | TC-U-1300..1309 | `ChainInput`/`ChainPatch`/`ChainAddStocks`/`StockChains` schemas and limits, `parseChainCell`, `formatChainCell`, `decideEdit`, `BackupV3` |
| T-002 database | TC-U-1310..1317 | name key unique per user, composite keys, deferred order, checks, cascades, conversion grouping, order and SQL key sentinels |
| T-003 chains API | TC-U-1320..1331 | create, limit, PATCH, merge, move, delete and restore, add, 20 per stock, membership write, `resolveChains`, concurrent creates |
| T-004 stocks API | TC-U-1340..1346 | `Stock.chains`, create and PATCH with chains, legacy pair, adapter, import through memberships |
| T-005 import/export | TC-U-1350..1356 | `canonicaliseRow`, bad cell, `exportRow`, preview, update mode, 200 chain import, `BackupV3` route |
| T-006 web lenses | TC-U-1360..1365 | lenses, position lens, filter options, old addresses, links, Thai labels |
| T-007 manage chains | TC-U-1370..1377 | `groupChains` order and empty chains, New chain, Create taken, merge step, Move up and down, Delete with Undo, Graph selection |
| T-008 add, move, remove | TC-U-1380..1386 | candidates, `[+]` preset, Undo of add, 200 limit, Move to, Remove with Undo, limit error |
| T-009 stock form and page | TC-U-1390..1396 | create body, picker, edit sends changed only, row limit, row errors, stock page, import preview |
| T-010 switch-over | TC-U-1400..1402 | second migration, legacy fields unknown, response shape |

Also reused unchanged: every v1.0 and v1.1 chains test that does not name the removed Rename
dialog, `POST /chains/rename` or the old string keys must stay green or be updated by the task
that removes its subject (T-007 for the dialog, T-010 for the route). The cases below do not
repeat the unit cases. They add the proofs the unit level cannot give: figures equal across the
conversion, isolation of every route, races, atomicity under injected faults, limits at the real
boundary, the round trips, request counts, focus after every action, Thai, privacy, accessibility,
phones and timing.

## 4. API, database, contract and privacy cases (TC-A-13xx)

They use `buildTestApp`/`appFor` from `apps/api/test/db.ts`, `seedManagedChain`, `seedMembership`,
`snapshotOf` (T-012 helpers), with their own random user ids, or run as script-level checks in
`scripts/chains-migration.test.ts`. They need `pnpm db:start`.

### 4.1 Conversion and schema (script level)

### TC-A-1300
**Script** · **P1** · EP · covers FR-203, NFR-204, UC-201.
**Pre** a scratch database migrated to the version before `*_managed_chains.sql`; VCM-M inserted
through SQL; the figures of every user computed **before** with the v1.0 `groupChains` over the
old columns (chains, lanes, counts, held counts, THB values, shares) and with the Value chain
concentration lens (groups, counts, value at cost). **Input** apply `*_managed_chains.sql`; read
the stocks through the new `GET /stocks` and the chains through `GET /chains` as X and Y; compute
the same figures with the new `groupChains` and lens. **Expected** every chain, lane, count, held
count, value and share is equal to the figures before, for the same stocks, for X and for Y (only
the order of chains may differ from v1.0's order by stocks in view, and the new order is the v1.0
order for all stocks, so here the order is equal too); the Value chain lens groups are equal; no
stock changed (`updated_at`, other columns); Y's figures do not include X's rows. **Mock** none.

### TC-A-1301
**Script** · **P1** · DT · covers FR-203, NFR-204.
**Pre** VCM-M converted. **Input** read `app.chains` and `app.chain_stocks` by SQL. **Expected**
(a) one chain per (user, `chainKey`): X has "AI & Semis", "AI &  Semis" (two inner spaces, kept
distinct), "Oil & Gas", "Banks", "น้ำมัน" (NFC) and the NFD spelling as a second chain, Y has two;
(b) the name of each is the spelling of the earliest-created stock, with ties by id (the three
stocks with equal `created_at`), trimmed; (c) `sort_order` is 0..n-1 per user in the order size
descending, then title in code-unit order, so "Banks" is 0 for X; (d) every stock with a
non-blank `value_chain` has exactly one membership and the stocks with none or whitespace only
have none, so no stock keeps a chain name that is not a membership (the NFR-204 check, run as an
SQL anti-join); (e) positions `Upstream`..`Integrated` kept, `None` and null become null,
nothing else exists; (f) `description` is null for all; (g) the ids are distinct uuids; (h) no row
of X references Y's stock or chain. **Mock** none.

### TC-A-1302
**Script** · **P2** · EG · covers ADR-202, NFR-204, NFR-203.
**Pre** the sentinel set: ASCII mixed case, `Ünï Çodé` (Latin-1), `Straße`, Thai `น้ำมัน` and its
NFD, `İstanbul Oil`, Greek `ΟΔΟΣ` (final sigma), Turkish `I`/`ı`, a name with a non-breaking space,
`ǅ`. **Input** convert each name on its own stock; compare `name_key` with the domain `chainKey`
of the name. **Expected** equal for ASCII, Latin-1 and Thai (the cases the design promises); for
the rest the migration does not fail and does not create two chains for names that the domain
treats as one **within a user**; each difference found is printed in the test log and reported as
a finding by name (proposed, section 9, item 1), not silently tolerated. **Mock** none.

### TC-A-1303
**Script** · **P2** · EG · covers NFR-204, NFR-203.
**Pre** a scratch database at the previous version with VCM-M, plus a table `app.chains` created
by hand with an incompatible shape in a second run (so the migration fails halfway). **Input**
apply the migration. **Expected** the first run succeeds in one transaction (all or none visible,
checked by `xmin` equality of the new rows); the failing run leaves the old columns, the stocks
and every other table exactly as before and no `chain_stocks` row (rollback of the whole file),
and a clean re-run after the fix succeeds. **Mock** none.

### TC-A-1304
**Script** · **P1** · ST · covers FR-203, NFR-204, ADR-204.
**Pre** a database at the first migration, VCM-M converted, then (a) a stock inserted with the old
columns after the first migration naming an existing chain with other case, (b) one naming a new
chain, (c) a stock whose chain name was changed. **Input** apply `*_drop_stock_value_chain.sql`;
then apply it a second time by running its statements again in a scratch copy. **Expected** (a)
joins the existing chain (matched by `(user_id, name_key)`), (b) creates a chain appended to the
order (`sort_order` = old max + 1) with a membership, (c) its membership is made; chains created
earlier keep their ids; `stocks.value_chain` and `stocks.value_chain_position` no longer exist;
the `valueChain` and `valueChainPosition` keys are gone from every `lens_sources` and other keys
stay; the second run changes nothing (`on conflict do nothing`); both migrations together applied
in one `supabase db push` order leave the same state as applied one by one. **Mock** none.

### TC-A-1305
**Script** · **P1** · EP · covers NFR-205, FR-201, FR-202.
**Pre** local Supabase with every migration. **Input** read `information_schema`, `pg_policies`,
`pg_class.relrowsecurity` and the grants for `app.chains` and `app.chain_stocks`; call the Data
API (PostgREST) with the anon key and with a signed-in user's token for both tables (`select`,
`insert`, `delete`). **Expected** both tables are in schema `app`, RLS is on, there is no policy,
the Data API answers refusal (as TC-A-106 for the earlier tables), no role other than the owner
has a privilege; the columns, types, checks (`name` 1..60 and trimmed, `description` 1..500,
`sort_order >= 0`, position set), the unique `(user_id, name_key)`, the deferred unique
`(user_id, sort_order)`, the composite foreign keys with `on delete cascade` and the index
`chain_stocks_stock` match design.md; `schema.drift.test.ts` passes; TC-A-106's table list gains
the two tables. **Mock** none.

### 4.2 Chain routes

### TC-A-1306
**API** · **P1** · EP · covers FR-201, FR-205, UC-201, NFR-205.
**Pre** user U with 2 chains. **Input** `POST /chains { name: "  EV Batteries ", description:
" Cells\r\nand packs " }`; `POST /chains { name: "Solid State" }`. **Expected** 201 `Chain`:
`name` "EV Batteries", `description` "Cells\nand packs", `order` 2, `stockCount` 0, `createdAt` and
`updatedAt` equal; the second has `description` null and order 3; the orders of the other chains
are unchanged; `GET /chains` returns them in that order; the response carries no `userId` or
`nameKey`. **Mock** none.

### TC-A-1307
**API** · **P1** · BVA · covers FR-201, NFR-203.
**Pre** U. **Input** `POST /chains` with: name `""`, `"   "`, 1 and 60 code points, 61 (all `"𝔸"`),
`"a\u0000b"`, a name of 60 code points with a trailing space, description of 0, 500 and 501 code
points, description `"   "`, `"a\u0000"`, name as a number, `description: 5`, unknown key
`colour`, `merge: true`, empty body, array body. **Expected** `""`, `"   "`, 61, NUL, wrong types,
unknown key (path `colour`), empty and array bodies are 400 `validation_failed` with the path
(`name`, `description`); 1, 60, and 60 + trailing space (trimmed to 60) are 201; description 500
is 201, 501 is 400 on `description` with the `chainDescriptionLength` message, `"   "` is 201 with
`description: null`; `merge` on POST is an unknown key. Nothing is created by a 400 (count of
chains unchanged). **Mock** none.

### TC-A-1308
**API** · **P1** · DT · covers FR-201, FR-205, NFR-203.
**Pre** U has "AI & Semis" with 12 stocks; V has "AI & Semis". **Input** U creates `"ai & semis"`,
`" AI & SEMIS "`, `"AI &  Semis"`, `"AI & Semis."`; V creates `"AI & Semis"`. **Expected** the
first two are 409 `chain_exists` with `existingId`, `existingName` "AI & Semis" and the problem
body names the chain; the third (inner spaces) and fourth are 201 (distinct keys); V's create is
201 (names are unique per user, not across users); a 409 never merges and never changes the
existing chain (snapshot equal). **Mock** none.

### TC-A-1309
**API** · **P1** · BVA · covers FR-201 (200 chains), NFR-203.
**Pre** U with 198 chains. **Input** create the 199th, 200th and 201st; then delete one and create
again; then create a 201st **with a taken name**. **Expected** 199th and 200th are 201 with orders
198 and 199; the 201st is 409 `chain_limit` and writes nothing; after the delete a create is 201
with order 199 and no gap; a taken name at the limit answers `chain_exists` first (proposed,
section 9, item 4); V's count is independent (V can create). **Mock** none.

### TC-A-1310
**API** · **P1** · EP · covers FR-204, FR-201, NFR-205.
**Pre** VCM-A for U. **Input** `GET /chains`. **Expected** 200 `{ chains }` in saved order: AI &
Semis (order 0, `stockCount` 6, description of three lines kept with LF), Oil & Gas 3, Gaming 2,
EV Batteries 0 (an empty chain is listed); `stockCount` counts all memberships whatever the
caller's later filters; a user with no chains gets `{ chains: [] }`; V's `GET /chains` never
shows U's rows. **Mock** none.

### TC-A-1311
**API** · **P1** · DT · covers FR-206, FR-201, ADR-210.
**Pre** U: "AI & Semis" (description "x"), "Gaming". **Input** `PATCH /chains/{id}` with: (1)
`{ description: "New" }`; (2) `{ description: null }`; (3) `{ name: "ai & semis" }` (case-only);
(4) `{ name: "AI & Semis" }` (identical); (5) `{ name: "  Gaming  " }` (another chain's key, no
`merge`); (6) `{}`; (7) `{ merge: true }`; (8) `{ name: "" }`; (9) `{ colour: "red" }`; (10) a missing
id; (11) a malformed id. **Expected** (1) 200 `{ chain, merged: null }` with the new description
and `updatedAt` moved; (2) description null; (3) name stored as typed ("ai & semis"), same id,
order and memberships, `merged: null`; (4) 200 with nothing changed (and `updatedAt` not moved,
proposed, section 9, item 5); (5) 409 `chain_exists` with `existingId`, `existingName`,
`existingCount`, `overlap` and **nothing written**; (6) and (7) 400 (a name or description is
required); (8) 400 on `name`; (9) 400 path `colour`; (10) 404 `not_found`; (11) 400. **Mock** none.

### TC-A-1312
**API** · **P1** · DT · covers FR-206, UC-202, NFR-203.
**Pre** U: "AI semis" (A, 3 stocks: s1, s2, s3; description "from A"), "AI & Semis" (B, 12 stocks
including s3, s3 at Midstream in B and Upstream in A; B has no description in variant 2), chains
ordered C0, A, B, C3. **Input** `PATCH /chains/{A} { name: "AI & Semis", merge: true }`; then
variant 2 with B's description null; then variant 3 with `{ name, description: "typed", merge: true }`.
**Expected** 200 `{ chain: B, merged: { fromId: A, moved: 2, overlap: 1 } }` (moved counts the
memberships added to the target); B keeps its id, the typed name, its **position in the order**
(now shifted by the gap closed) and its description, except variant 2 where it takes A's
"from A", and variant 3 where the patch's description wins; s3 keeps **B's** position
(Midstream); s1 and s2 take their positions from A; A no longer exists (`GET` 404), order is dense
0..n-1 with C3 now at 2; `stockCount` of B is 14; other chains and stocks unchanged; the stocks'
`updated_at` unchanged (memberships only). **Mock** none.

### TC-A-1313
**API** · **P1** · BVA · covers FR-207, UC-203, NFR-203.
**Pre** U with 4 chains (orders 0..3). **Input** `POST /chains/{id}/move { direction }`: first
chain `up`, first `down`, second `up`, last `down`, last `up`, a missing id, a foreign id,
`{ direction: "left" }`, `{}`. **Expected** the ends answer 200 with the unchanged order (and
change nothing); a middle move swaps exactly the two neighbours and answers the new order; orders
stay dense and unique after every call; `GET /chains` shows the new order; 404 for a missing or
foreign id; 400 for a bad direction; memberships and timestamps of chains unchanged (a move does
not move `chains.updated_at`). **Mock** none.

### TC-A-1314
**API** · **P1** · UC · covers FR-208, UC-204, NFR-203.
**Pre** VCM-A. **Input** `DELETE /chains/{AI & Semis}`, then `POST /chains/restore` with exactly
the response body. **Expected** DELETE 200 `ChainRestore`: `chain { id, name, description, order
0, createdAt }` and `members` (6 entries with `stockId`, `position`, `addedAt`); the chain and its
memberships are gone, the stocks remain (all 11 stocks readable, NVDA still has its Gaming
membership), the other chains' orders close up to 0..2; restore answers 201 `{ chain, members: 6,
skipped: 0 }` with the **same id**, name, description, `createdAt`, order 0 (the rest shift to
1..3) and every membership with its position and `addedAt`; `GET /stocks` is equal to before the
delete (deep equal, ignoring `updatedAt`). A second DELETE of the same id is 404. **Mock** none.

### TC-A-1315
**API** · **P1** · DT · covers FR-208, NFR-203.
**Pre** a snapshot S from deleting "AI & Semis" (6 members). **Input** (1) after a create of
`"ai & semis"` restore S; (2) restore S twice; (3) after deleting one member stock restore S; (4)
restore S when 3 of its stocks are already in 20 chains; (5) at 200 chains restore S; (6) restore a
snapshot from V's chain by U (stock ids V's); (7) restore with `order` 99 and with `-1`; (8)
unknown key. **Expected** (1) 409 `chain_exists`, nothing changes (the toast of the web is
"another chain now has that name"); (2) the second is 409 `chain_restored`; (3) 201 with `skipped:
1`; (4) 201 with `skipped: 3` and `members: 3` (no stock passes 20 chains); (5) 409 `chain_limit`;
(6) stocks that are not U's are skipped or 404 (nothing of V is touched; proposed, section 9, item
6) and V's rows are unchanged; (7) 99 is clamped to the end, -1 is 400 (proposed); (8) 400 with the
key as the path. Every failure leaves the database as before (snapshot equal). **Mock** none.

### TC-A-1316
**API** · **P1** · EP · covers FR-209, UC-205, NFR-203.
**Pre** VCM-A; "EV Batteries" empty. **Input** `POST /chains/{EV}/stocks { stockIds: [AAPL, KO,
NVDA], position: "Upstream" }`; then again with `[AAPL, KO], position: null`; then `{ stockIds:
[ASML], position: "Integrated" }` into AI & Semis where ASML is already Upstream. **Expected** the
first is 200 `{ added: [3 ids], alreadyIn: [] }` with the three memberships at Upstream and
`added_at` equal; the second is 200 `{ added: [], alreadyIn: [AAPL, KO] }` and **keeps** Upstream
(no position change); the third `alreadyIn: [ASML]` and ASML stays Upstream; `stockCount` updated;
stocks' own `updated_at` is unchanged unless they were written by a stock route (memberships only
move `chain_stocks`). **Mock** none.

### TC-A-1317
**API** · **P1** · BVA · covers FR-209, FR-202, OQ-207, NFR-205.
**Pre** VCM-C variant (250 stocks, one empty chain), VCM-B. **Input** add 0, 1, 200 and 201 stocks;
a list with the same id twice; a stock id that does not exist; a stock id of V; a mixed list of
valid ids plus one of V's; `position: "Sideways"`; `position` missing; a chain id of V; a stock
that is in 19 chains (reaches 20, ok) and one in 20 chains (21, refused) in the same call. **Expected**
0 and 201 are 400 (path `stockIds`), 1 and 200 are 200; duplicates 400; unknown stock or V's stock
is 404 `not_found` and **nothing** is added (a 200 call with 199 valid ids plus one foreign id adds
none); V's chain id is 404; a bad position is 400; a missing `position` is 400 (the contract needs
`position: Position | null`); the stock reaching exactly 20 is added; the one at 20 answers 409
`stock_chain_limit` with `stockIds` naming it and nothing in that call is added (all or none).
**Mock** none.

### TC-A-1318
**API** · **P2** · EP · covers FR-209, FR-208 (Undo), NFR-203.
**Pre** a chain with TSM at Midstream and the add of TSM, ASML. **Input** `POST /chains/{id}/stocks/remove
{ stockIds: [TSM, ASML] }`; again; with one non-member; with 201 ids; with a foreign chain.
**Expected** the first 200 `{ removed: 2 }` and both memberships gone (stocks remain); the second
`{ removed: 0 }` (idempotent, proposed, section 9, item 7); a non-member among the ids is ignored;
201 ids 400; a foreign chain 404; V's memberships never removed even when V's stock ids are sent
(404 or ignored, proposed with item 6). **Mock** none.

### TC-A-1319
**API** · **P1** · EP · covers FR-210, UC-206.
**Pre** VCM-A. **Input** `PATCH /chains/{AI}/stocks/{TSM} { position: "Upstream" }`, then `{ position:
null }`, then `{ position: "Sideways" }`, then for a stock not in the chain, for a V stock, for a
missing chain; `DELETE /chains/{AI}/stocks/{TSM}`; `POST /chains/{AI}/stocks { stockIds: [TSM], position
}` with the DELETE's position. **Expected** PATCH answers the `StockChain` (`chainId`, `name`,
`order`, `position`); null clears to no position; a bad position is 400; non-member, foreign and
missing are 404; DELETE answers `{ chainId, stockId, position, addedAt }` and the Undo (POST add)
restores the membership with the same position; the stock's other chains are unchanged. **Mock**
none.

### TC-A-1320
**API** · **P2** · EP · covers FR-202, FR-206, FR-207.
**Pre** a chain, a stock, a membership; `updated_at` values read by SQL before and after, with a
clock step of 1 s between calls. **Input** each of: edit chain, move chain, add stocks, move
stock, remove stock, stock PATCH that changes `chains`, stock PATCH that does not. **Expected**
(design Timestamps) edit moves `chains.updated_at` only; move chain moves none; add, move stock and
remove move `chain_stocks.updated_at` only (and `stocks.updated_at` is unchanged); a stock write
that changed memberships moves `stocks.updated_at`, one that did not does not. **Mock** fake clock
(`AppDeps.now`).

### TC-A-1321
**API** · **P2** · PBT · covers NFR-203, FR-201, FR-207.
**Pre** U; a seeded random generator printed on failure; 300 steps of a random mix of create
(valid and taken names), edit (rename, case-only, merge true or false), move up or down, delete,
restore of the last snapshot, add stocks, remove stocks. **Input** apply the steps one at a time.
**Expected** after **every** step: orders are exactly 0..n-1 with no gap or duplicate; no two
chains share a `chainKey`; no stock is twice in a chain; no stock is in more than 20 chains; no
chain count above 200; no `chain_stocks` row points at a missing chain or stock; the model
(a plain in-memory list) and `GET /chains` agree. **Mock** none.

### 4.3 Stocks, imports, exports

### TC-A-1322
**API** · **P1** · EP · covers FR-212, FR-202, NFR-203, UC-207.
**Pre** U with "AI & Semis" (order 0) and "Gaming" (order 1). **Input** `POST /stocks` for NVDA
with `chains: [{ chainId: Gaming, position: "Midstream" }, { chainId: AI, position: "Upstream" }, {
name: "ai & SEMIS ", position: null }]`, then a new stock with `chains: [{ name: "Cloud" }, { name:
"Robotics", position: "Downstream" }, { chainId: Gaming, position: null }]`. **Expected** the first
is 400 `validation_failed` at `chains.2` (two refs to the same chain by id and by name, the
`chainDuplicateRef` message) and nothing is saved (no stock, no chain); the second is 201, the
stock has `chains` in the **investor's chain order** (AI & Semis none, Gaming, Cloud, Robotics) with
`order` 1, 2 for the two new chains created **at the end, in ref order**, descriptions null; a name
ref matching an existing key reuses it (no new chain); `GET /chains` shows `stockCount` updated;
PATCH with `chains: []` clears all memberships and keeps the chains; PATCH without `chains` keeps
them. **Mock** none.

### TC-A-1323
**API** · **P1** · BVA · covers FR-202, FR-201, OQ-207, NFR-203.
**Pre** U with 199 chains. **Input** `POST /stocks` with 19, 20, 21 refs; one with two new names at
199 chains (needs 2, only 1 free); one with one new name at 199 chains; PATCH `chains` replacing 3
with 21; refs with a name of 61 code points, `""`, NUL; an unknown `chainId` (a uuid that is not
U's), V's chain id. **Expected** 20 refs ok, 21 is 400 at `chains` (`stockChainLimit`); the two
new names at 199 give 409 `chain_limit` and **neither** chain nor the stock exists afterwards; one
new name is 201 (the 200th chain); a bad name 400 at `chains.<i>.name`; unknown or V's `chainId`
400 at `chains.<i>.chainId` (not 404, design) and V's chain is untouched. **Mock** none.

### TC-A-1324
**API** · **P1** · EG · covers FR-202, FR-217, ADR-204, ADR-205.
**Pre** U with VCM-A. **Input** `GET /stocks/{NVDA}`, `GET /stocks`; `POST /stocks` and `PATCH
/stocks/{id}` with `valueChain: "X"`, with `valueChainPosition`, with both and `chains`; read
`lens_sources` of every stock. **Expected** after T-010 the response has `chains` and **no**
`valueChain` or `valueChainPosition` keys; the lens sources have no `valueChain` or
`valueChainPosition` key; a request with either legacy key is 400 `validation_failed` with the key
as path (unknown key); `StockChain` has exactly `chainId`, `name`, `order`, `position`; position is
`null` (not absent) when none; two reads agree in order. **Mock** none.

### TC-A-1325
**API** · **P2** · EP · covers FR-204, NFR-201, NFR-202.
**Pre** VCM-C (500 stocks, 2,000 memberships). **Input** `GET /stocks`, `GET /stocks?listId=`, `GET
/stocks/{id}`; count the SQL statements per request (`pg` query hook). **Expected** each stock has
its `chains` in chain order (every one sorted by `order`, ties impossible); the statement count is
constant, not proportional to 500 stocks (one aggregated read, no N+1; the count is the same for
50 and 500 stocks); a list scoped read returns only members' memberships but **all** of each
stock's chains. **Mock** query counter.

### 4.4 Authentication and isolation

### TC-A-1326
**API** · **P1** · DT · covers NFR-205, FR-201.
**Pre** the app in `AUTH_MODE=supabase` with `signTestToken` keys (as `chains.supabase.test.ts`).
**Input** every route of the slice (`GET /chains`, `POST /chains`, `PATCH /chains/{id}`, `DELETE
/chains/{id}`, `POST /chains/{id}/move`, `POST /chains/restore`, `POST /chains/{id}/stocks`, `POST
/chains/{id}/stocks/remove`, `PATCH` and `DELETE /chains/{id}/stocks/{stockId}`, plus `POST` and
`PATCH /stocks`, `POST /imports`) with: no token, a malformed token, an expired token, a token
with the wrong audience or issuer, an anonymous-role token, and a valid token. **Expected** each
of the first five is 401 `unauthenticated` with `WWW-Authenticate: Bearer`, writes nothing and
reaches no repository (spy); the valid token passes; OpenAPI lists `bearerAuth` on every one of
these routes (TC-A-1352). **Mock** the JWKS set.

### TC-A-1327
**API** · **P1** · 2U · covers NFR-205, FR-201, FR-202, FR-209.
**Pre** U has VCM-A, V has VCM-B (same chain names, same tickers). Both users' ids and chain ids
recorded. **Input** as V call, with **U's** ids, every route that takes an id: `PATCH`, `DELETE`,
`move`, `stocks` (add), `stocks/remove`, `PATCH` and `DELETE` of a membership; `POST /chains/restore`
with U's snapshot; `POST /stocks` with `chains: [{ chainId: <U's> }]`; `POST /chains/{V's chain}/stocks`
with U's stock ids; `PATCH /stocks/{V's stock}` with U's chain id; `GET /chains` and `GET /stocks`.
**Expected** every id read or write answers 404 `not_found` (or 400 at `chains.<i>.chainId` for a stock
write, as TC-A-1323) with **the same body shape as a missing id** (no existence leak); U's rows
are byte-equal afterwards (`snapshotOf`); V's lists contain only V's rows; creating "AI & Semis"
as V is 201 and does not collide; a merge across users is impossible (a V chain named like U's is
a plain chain). **Mock** none.

### TC-A-1328
**Script** · **P1** · 2U · covers NFR-205, FR-202.
**Pre** local Supabase, U's stock and chain, V's stock and chain. **Input** by SQL as the owner
role insert into `app.chain_stocks` (chain of V, stock of U), (chain of U, stock of V), and a row
whose `user_id` is U but chain is V's; delete a user's stock while a membership exists. **Expected**
each cross-user insert fails with a foreign-key violation (23503) from the composite key
`(chain_id, user_id)` or `(stock_id, user_id)`, no row is written; a legal insert works; deleting
the stock deletes its memberships and leaves the chain (FR-202). **Mock** none.

### 4.5 Concurrency

### TC-A-1329
**API** · **P1** · RC · covers NFR-203, FR-201, TC-U-1331.
**Pre** U with 3 chains; 20 parallel connections. **Input** (a) 10 simultaneous `POST /chains` with
the **same** name differing only in case and spaces; (b) 10 simultaneous creates with **distinct**
names; (c) 5 creates at 198 chains. **Expected** (a) exactly one 201 and nine 409 `chain_exists`,
one chain in the table; (b) ten 201 and orders exactly 3..12, no duplicate and no gap; (c) two 201
and three 409 `chain_limit`, 200 chains in total. Repeat 20 times; no deadlock and no 500. **Mock**
none.

### TC-A-1330
**API** · **P1** · RC · covers NFR-203, FR-206, UC-202.
**Pre** U with chains A (4 stocks) and B (6 stocks, 2 shared). **Input** (a) `PATCH A {name: B, merge}`
and `PATCH B {name: A, merge}` at the same time; (b) a merge of A into B racing `DELETE B`; (c) the
same merge sent twice (a stale second tab); (d) a merge racing an add of stocks into A; (e) a
merge racing `move` of A. **Expected** one outcome wins and the loser is a clean 404 `not_found`
or 409 `chain_exists` (never a 500, never a deadlock; the per-user lock serialises them); the
final state is one of the valid outcomes: exactly one chain left under the two names, all
memberships of the loser either moved to the winner or deleted with it, no duplicate membership,
no gap in the order; (c) the second merge is 404 (A is gone) and nothing moves twice; (d) the
added stocks are in the merged chain or the add is 404, never in a missing chain. Run each pair 25
times with random start order. **Mock** none.

### TC-A-1331
**API** · **P1** · RC · covers NFR-203, FR-208, FR-209.
**Pre** U with chain A and 50 stocks. **Input** (a) `POST /chains/A/stocks` racing `DELETE /chains/A`;
(b) `DELETE /stocks/{s}` racing add of `s` to A; (c) `POST /chains/A/stocks` racing a restore of A's
snapshot (A deleted first); (d) two identical adds at once; (e) remove racing add of the same
stock. **Expected** the loser of (a) is 404 and no membership of A exists afterwards (no orphan, the
foreign key and lock together); (b) either the stock is gone with no membership, or the add is 404;
(c) at most one A exists and every membership points at it; (d) one request reports `added` and
the other `alreadyIn` for each stock (never both `added`), one row per pair; (e) the end state is
either with or without the membership, not an error 500. No test run leaves a membership without
a chain or a stock (SQL anti-join). **Mock** none.

### TC-A-1332
**API** · **P2** · RC · covers NFR-203, FR-207.
**Pre** U with 10 chains. **Input** 20 simultaneous `move` calls with random directions and ids,
mixed with 5 deletes and 5 creates. **Expected** all answer 200 or 404, none 500; after the run
`sort_order` is exactly 0..n-1 (deferred constraint never left a duplicate), and `GET /chains`
returns the same order twice. **Mock** none.

### TC-A-1333
**API** · **P1** · RC · covers NFR-203, FR-212, ADR-205.
**Pre** U with no chain "Cloud". **Input** 10 simultaneous `POST /stocks` for 10 different stocks,
each with `chains: [{ name: "Cloud" }, { name: "cloud " }]`-style refs (variant: one ref each,
spelled differently); and the same through `POST /imports` of 3 simultaneous files that all name
`Cloud`. **Expected** exactly one chain "Cloud" (the first creator's spelling), every stock
is its member, no 500 and no stock without its chain; the import runs create-or-reuse under the
same lock, so two imports never create two chains with one key. **Mock** none.

### 4.6 Atomicity (fault injection through `AppDeps.chainsRepo` and `importRepo`)

### TC-A-1334
**API** · **P1** · EG · covers NFR-203, FR-206.
**Pre** U with chains A (3 stocks) and B (5 stocks, 1 shared); the chains repository throws on
the 2nd call after moving the memberships (variants: after deleting A, after closing the order gap,
on the first call). **Input** `PATCH A {name: B, merge: true}`. **Expected** 500 problem body with
the request id; afterwards `snapshotOf(U)` equals the one before: A and B exist with their old
names, descriptions, orders and memberships, nothing moved, nothing deleted. **Mock**
`chainsRepo` fault seam.

### TC-A-1335
**API** · **P1** · EG · covers NFR-203, FR-208.
**Pre** U with VCM-A; fault after deleting the memberships but before deleting the chain (and
after the chain but before closing the gap). **Input** `DELETE /chains/{AI & Semis}`. **Expected**
500, and nothing changed: chain, its 6 memberships and the other orders are intact; a clean retry
succeeds and returns the snapshot. Also a fault in `POST /chains/restore` after the chain insert
leaves no chain and no membership. **Mock** `chainsRepo`.

### TC-A-1336
**API** · **P1** · EG · covers NFR-203, FR-212, ADR-205.
**Pre** U with chain "Gaming"; fault on the membership insert, and (variant) a unique violation
on the second new chain. **Input** `POST /stocks` with `chains: [{ name: "New A" }, { name: "New B"
}, { chainId: Gaming }]`, and `PATCH /stocks/{id}` with new chains replacing an existing set.
**Expected** 500 (or the domain error) and **no** stock, no "New A" and no "New B", no membership,
and for the PATCH the stock keeps its old memberships and its `updated_at`; no gap in the order of
chains. **Mock** `chainsRepo`, the stocks repository seam.

### TC-A-1337
**API** · **P1** · EG · covers NFR-203, FR-214.
**Pre** VCM-P-like file of 20 rows naming 5 new chains, a new list target; faults after chain
creation, after row 10 of the stocks, and after memberships. **Input** `POST /imports` (confirm).
**Expected** 500 each time and the database has **no** new chain, stock, membership or list (the
`snapshotOf` equals the before); a clean retry creates 5 chains at the end of the order in
file order and reports `chainsCreated: 5`; an import whose rows would push the user over 200
chains is refused in full (see TC-U-1355) with no stock written either. **Mock** `importRepo`,
`chainsRepo`.

### TC-A-1338
**API** · **P2** · EG · covers NFR-203, FR-209.
**Pre** U; fault after inserting half of the memberships of an add of 40 stocks. **Input** `POST
/chains/{id}/stocks`. **Expected** 500 and zero memberships added (all or none); the retry adds all
40 with the same result as without a fault. **Mock** `chainsRepo`.

### 4.7 Import and export

### TC-A-1339
**API** · **P1** · UC · covers FR-214, UC-208, constraint (prototype CSV).
**Pre** VCM-P, user U with no chains. **Input** `POST /imports/preview`, then `POST /imports`
(skip mode), with the file exactly as the prototype exported it (one `value_chain`, one
`value_chain_position`, no `value_chains` column). **Expected** preview: `newChains` lists the
distinct names (first-seen spelling, file order), no row error; confirm: one chain per distinct
name (by key), created at the end in file order, each stock has one membership with its position
(mixed case matched, empty = no position), `chainsCreated` equals the count; `GET /chains` and the
v1.0 expectations for the same data hold (lanes, counts); an identical second import in skip mode
creates nothing new. **Mock** none.

### TC-A-1340
**API** · **P1** · DT · covers FR-214, OQ-209, UC-208.
**Pre** U with "AI & Semis" saved; the template header with `value_chain`, `value_chain_position`,
`value_chains`. **Input** rows: (1) old pair only; (2) `value_chains` only `AI & Semis > Upstream;
Gaming > Midstream`; (3) both with the same chain and **different** positions; (4) both with the
same position; (5) old pair chain A and `value_chains` chain B (union); (6) `Gas > Power >
Upstream` (last `>`), (7) `Cloud` (no `>`), (8) `ai & semis > downstream` (case, existing chain),
(9) ` A ; ; B ` (empty pair), (10) `X > None`, (11) a trailing `;`. **Expected** (1) one membership;
(2) two; (3) one membership with the `value_chains` position and the row warning
`chainPositionConflict`; (4) one and no warning; (5) two; (6) chain `Gas > Power`, Upstream; (7)
chain `Cloud` with no position; (8) reuses "AI & Semis" at Downstream, no new chain; (9) chains A
and B (the empty pair ignored, proposed, section 9, item 8); (10) X with no position; (11) ignored.
The preview's `newChains` lists only the names that match no chain. **Mock** none.

### TC-A-1341
**API** · **P1** · BVA · covers FR-214, NFR-203.
**Pre** U. **Input** rows with: an unknown position `Sideways` (in the old column and inside
`value_chains`), a chain name of 60 and 61 code points, 20 and 21 chains on one row, a chain cell
with only `>` , `> Upstream`, NUL, a header duplicate `value_chains`, a formula `=1+1 > Upstream`.
**Expected** the bad rows are **error rows** with the row number and the reason (unknown position,
name too long, too many chains) and nothing from them is written; the good rows are previewed;
60 and 20 are accepted; `> Upstream` and `>` are errors (empty name); the duplicate header: first
wins with a warning (as other columns); the formula is stored as text (NFR-009). A file with errors
may still import its good rows as the earlier import slice defines. **Mock** none.

### TC-A-1342
**API** · **P1** · DT · covers FR-214, UC-208.
**Pre** U with stock S (chains AI & Semis Upstream and Gaming Midstream) and stock T (chain Oil & Gas).
**Input** `POST /imports` in update mode with rows for S and T: (1) S with `value_chains` =
`Cloud > Upstream`; (2) S with empty chain cells; (3) T with the old pair `Banks`/`Downstream`;
(4) S with an existing chain only (`value_chains` = `Gaming`); (5) a row for an unknown stock. **Expected**
(1) S's whole set is **replaced**: only Cloud (Upstream), Cloud created, AI & Semis and Gaming remain as
empty chains; (2) S unchanged (empty cells leave them alone); (3) T has only Banks Downstream;
(4) S in Gaming with no position; (5) a new stock created with its chains; unrelated columns
follow the earlier update rules; list membership untouched. **Mock** none.

### TC-A-1343
**API** · **P2** · EP · covers FR-214.
**Pre** U with 3 chains; a file naming 7 new chains with duplicates in other case. **Input**
`POST /imports/preview`. **Expected** `newChains` has each new chain once, first-seen spelling, in
file order (7 names), no existing chain, none twice for `ai & semis` / `AI & Semis`; the response
carries no description; a file with none gives `[]`; the response gains no other chain field.
**Mock** none.

### TC-A-1344
**API** · **P2** · EP · covers FR-214.
**Pre** U. **Input** `GET /imports/template.csv` and `.xlsx`. **Expected** the header lists
`value_chain`, `value_chain_position`, then `value_chains` (immediately after), the example rows
fill `value_chains` with at least one row of two pairs and one `Chain` without `>`; the XLSX has
the same header and cells as text; importing the downloaded template unchanged previews with no
error row and `newChains` of the example chains; an auth-less request is 401. **Mock** none.

### TC-A-1345
**API** · **P1** · EP · covers FR-216, NFR-203.
**Pre** VCM-R for U (chain order: Semis, Gas > Power, Banks, Gaming, Cloud). **Input** `GET
/exports/backup.csv`. **Expected** BOM, CRLF, the columns in order with `value_chain`,
`value_chain_position`, `value_chains`; a stock in three chains has `value_chains` written as
`Name > Position; Name > Position; Name` in the **investor's chain order** (not alphabetical, not
membership order), one with no chain an empty cell; `value_chain` and `value_chain_position` hold
the **first** chain in that order (and its position, empty for none); a stock in no chain has
empty cells; names with `>` or `&` are written as is; cells follow the one RFC 4180 rule (`"`
doubled, commas quoted); the file name uses the UTC date; read in one `repeatable read` snapshot
(as TC-A-508). **Mock** none.

### TC-A-1346
**API** · **P1** · EP · covers FR-216, ADR-212.
**Pre** VCM-A and a thesis log. **Input** `GET /exports/backup.json`. **Expected** parses with
`BackupV3` (`formatVersion: 3`); top-level `chains` in order with `id`, `name`, `description`,
`order`, `createdAt`, `updatedAt` (empty chains included); each stock has `chains: { chainId,
position, addedAt }[]` and **no** `valueChain` or `valueChainPosition` key; `chainId` values all
exist in `chains`; `lists`, `theses`, `settings` as before; no user id; a stock in no chain has
`chains: []`; the old `BackupV2` is not accepted by the V3 schema and a V3 file with an extra
stock key fails with the key as path. **Mock** none.

### TC-A-1347
**API** · **P1** · UC · covers FR-214, FR-216, UC-208, NFR-203.
**Pre** VCM-R for U; user W with no data. **Input** `GET /exports/backup.csv` as U; submit that exact
file to `POST /imports/preview` and `POST /imports` as W (skip mode); then `GET /exports/backup.csv`
as W; the same with the web's stock export (`value_chains` column through `csvOfRows`, parsed with
`parseChainCell`). **Expected** W has the same chains **names** (descriptions do not travel in a CSV;
section 9, item 9) in the **same order** (created in file order, which is U's order of first
appearance, equal to U's chain order only when each chain appears in some row in that order; the
test fixes the dataset so it does), each stock in the same chains with the same positions
(`Gas > Power` survives the last-`>` rule), same count of memberships; W's second export equals
U's first except ids, dates and lists; no row is an error row; `chainsCreated` equals 5. **Mock**
none.

### 4.8 Privacy, performance and contract

### TC-A-1348
**API** · **P1** · EG · covers NFR-206, FR-201.
**Pre** U; sentinel names and descriptions (`SENT-CHAIN-NAME-7f3`, `SENT-DESC-…`, also in a
stock's `chains` name ref and in an import file) and the quiet `logStream` capture; a repository
that throws to force an error log. **Input** every route of the slice and `POST /stocks`, `PATCH
/stocks`, `POST /imports` success and failure (400, 404, 409 with the problem body, 500, a pg
constraint violation on the name key). **Expected** the sentinels are in **no** log line (info,
warn, error; request and response serialisers, pg error `detail` and `where` dropped), they appear
in the 409/400 **problem body** only where the contract names them (`existingName`), never in
`WWW-Authenticate`, never in headers; `REDACT_PATHS` contains `description` and
`*.chains[*].name`; the chain module logs ids and counts only; shares and the rate keep their
redaction (TC-A-422..424 still pass). **Mock** quiet `logStream`.

### TC-A-1349
**API** · **P2** · EG · covers NFR-206.
**Pre** U with VCM-A; an HTTP spy on `http`, `https`, `fetch`, `undici` and `dns`. **Input** every
route of the slice. **Expected** no outbound request in any of them. **Mock** outbound HTTP spy.

### TC-A-1350
**API** · **P1** · PBT · covers NFR-201, NFR-205.
**Pre** VCM-C (200 chains, 500 stocks, 2,000 memberships) as one user, local Supabase, warm-up of
20 calls, 100 measured calls per operation. **Input** create a chain (at 199, then delete), PATCH
a name (rename), PATCH a description, move, delete (a chain with 20 members, then restore), add 200
stocks in one call, add 1, move one stock, remove one stock, `GET /chains`, `GET /stocks`.
**Expected** p95 of each operation below **500 ms** and the figure is logged (as `chains.latency`);
no operation is slower than 2 x its p95; the numbers use the full route and the real database. Run
serially (not in parallel with other suites). **Mock** none.

### TC-A-1351
**API** · **P2** · BVA · covers NFR-201, FR-206.
**Pre** two chains of 200 stocks each with 100 stocks in both (VCM-C). **Input** `PATCH A {name: B,
merge: true}`, 30 repetitions on freshly seeded pairs. **Expected** p95 below 500 ms; every run
moves exactly the 100 non-shared memberships and reports `overlap: 100`; the target keeps its
positions. **Mock** none.

### TC-A-1352
**Contract** · **P1** · EP · covers FR-201, FR-216, NFR-205, ADR-210.
**Pre** app with the OpenAPI plugin. **Input** `GET /openapi.json`. **Expected** the `/chains*`
paths are exactly the ones of the design (`/chains` get and post, `/chains/{id}` patch and delete,
`/chains/{id}/move`, `/chains/restore`, `/chains/{id}/stocks`, `/chains/{id}/stocks/remove`,
`/chains/{id}/stocks/{stockId}` patch and delete); `POST /chains/rename` is **gone** after T-010
(the route answers 404, not 405); every one has `bearerAuth` and the problem schema; the `Stock`
schema has `chains` and no legacy keys; the `409` responses name `chain_exists`, `chain_limit`,
`stock_chain_limit`, `chain_restored` and `thesis`-style problems are unchanged elsewhere;
`ChainRestore` and `BackupV3` are documented. **Mock** none.

## 5. Component, static and build cases (TC-C-13xx)

Vitest and Testing Library with `renderApp(path, stubApi)`, `StubApi`, `makeStock`, `makeList`,
`makeChain` (T-012 helper) and `cases-helpers.tsx` `vcmA` (VCM-A), `apiOf` and a `serverApi` that
answers the chain routes like the API (names, order, limits, 404, 409). Page cases that do not
need the canvas mock `./graph/chain-graph`. Timing cases are serial. Every action case asserts the
**request log** of the stub (the write and the re-read).

### 5.1 The `/chains` page, Lanes

### TC-C-1300
**Component** · **P1** · EP · covers FR-205, FR-215, FR-204, NFR-207.
**Pre** VCM-A, desktop width. **Input** render `/chains`. **Expected** `PageHeader` actions in
order: a `New chain` button then the `See concentration` link, inside a wrapping group; the
button has the `Plus` icon aria-hidden and is enabled; with 200 chains it is `aria-disabled` with
the tooltip "You have 200 chains, the most allowed." and pressing it opens nothing; the view switch,
scope, search and Filters keep their v1.1 places. **Mock** `StubApi`.

### TC-C-1301
**Component** · **P1** · EP · covers FR-204, FR-205..FR-210, NFR-207.
**Pre** VCM-A. **Input** read the first chain card and the empty one. **Expected** each chain is a
`section` named by its h2; the header holds, in tab order, `Add stocks`, `Stocks`, the menu button
named `Actions for AI & Semis` (`aria-haspopup="menu"`); the summary line is `6 stocks · 4 held ·
<value>`; areas are `section`s named by their h3; each area heading row holds a `[+]` named `Add
stocks to Upstream`; each entry has its link and then a menu button named `Actions for NVDA`
(separate focus stops, the menu button outside the link); "Also spelled" and "Set position" of v1.0
are **absent**; NVDA appears in AI & Semis Upstream **and** Gaming Midstream. **Mock** `StubApi`.

### TC-C-1302
**Component** · **P2** · BVA · covers FR-204, ux-design Annotations.
**Pre** a chain with a description of 1 line, 3 lines, 4 lines and 500 code points of one word;
`scrollHeight` / `clientHeight` stubbed to say clamped or not. **Input** render; press More and Less.
**Expected** the text uses `whitespace-pre-line` and `line-clamp-3`, shows the line breaks, is
`break-words`; the More button exists only when the text is clamped; it has `aria-expanded`
false, then true and `Less` after pressing (class `line-clamp-3` removed); focus stays on the
button; markup in the text (`<b>x</b>`) is shown as text; a chain without a description renders no
paragraph. The real overflow check is TC-E-1335. **Mock** layout stub.

### TC-C-1303
**Component** · **P1** · EP · covers FR-204, FR-207, UC-203.
**Pre** VCM-A with a saved order that differs from size and title (EV Batteries last, Gaming
third). **Input** read the Lanes card order, then press Graph and read the chain list, then change
scope to Held and back. **Expected** the Lanes cards, the Graph chain list and the filter sheet's
Value chain section follow the **saved order** (AI & Semis, Oil & Gas, Gaming, EV Batteries), not
size; changing the order through the stub and re-reading reorders all three; two chains of equal
size do not swap. **Mock** `StubApi`.

### TC-C-1304
**Component** · **P1** · DT · covers FR-204, FR-215, OQ-201.
**Pre** VCM-A (4 chains, one empty). **Input** (1) no narrowing; (2) search `nvda` (AI & Semis,
Gaming); (3) scope Held; (4) filter Market TH (Oil & Gas); (5) a filter that matches nothing;
(6) Clear all. **Expected** (1) all four cards, EV Batteries shows `No stocks yet` and three
`No stocks` areas with `Add stocks` and `[+]` enabled, no hidden note; (2) two cards and the
status note `2 chains have no stocks in this view.`; (3) the chains with a held stock and the note
with the right count; (4) one chain and `3 chains have no stocks in this view.`; singular
`1 chain has no stocks in this view.`; (5) no card, the result line with Clear all, no hidden
note (every chain is hidden and the "no results" state shows, as `/stocks`); (6) all four back.
The note has `role="status"`; the count equals `hiddenEmpty`; chains keep their order and
their place when hidden and shown again. No request after load. **Mock** `StubApi` request log.

### TC-C-1305
**Component** · **P1** · DT · covers FR-215, FR-204.
**Pre** states: (a) no chains, 42 stocks; (b) 3 chains, no stocks; (c) no chains, no stocks; (d)
chains with stocks of which none has a chain. **Input** render each. **Expected** (a) the `Empty`
state "No value chains yet" with the one-sentence explanation, `New chain` and the link `Show the 42
stocks with no chain` (to `/stocks?valueChain=` with the empty value); (b) the three chains, each
empty, `Add stocks` **disabled** (`aria-disabled` with the reason "Add stocks to your account
first.") and the links Add stock and Import; (c) the v1.0 no-stocks state plus `New chain` (creating
a chain needs no stock); (d) the chain cards and the v1.0 "stocks have no value chain" note with
Show them. Each state has one h1. **Mock** `StubApi`.

### TC-C-1306
**Component** · **P1** · EP · covers FR-204, FR-202, UC-207, NFR-205.
**Pre** VCM-A, rate saved, then not saved. **Input** read figures. **Expected** the lanes, counts,
held counts, values and shares equal the v1.0 rules computed per chain over the stocks in view:
AI & Semis `6 stocks · 4 held`, Upstream `2 · 1 held`, NVDA counted in AI & Semis **and** in Gaming
(Gaming `2 stocks · 1 held`), its value ฿36,500.00 in each (a stock in several chains counts in each,
so the page totals do not sum to one per stock, and the page does not claim they do); the
`needsRate` note for a USD holding without a rate; `Integrated` and `No position` areas only when
used; the order inside an area (held by value, held unvalued, the rest, by ticker). **Mock**
`StubApi`.

### 5.2 Dialogs

### TC-C-1307
**Component** · **P1** · BVA · covers FR-205, FR-201, OQ-207.
**Pre** VCM-A. **Input** open New chain; type 59, 60, 61 code points (including `"😀"` x 61),
paste a 70-character name; type a description of 499, 500, 501 code points; read the counter;
press Enter in the name and in the description. **Expected** the dialog is titled `New chain`,
fields `Name` and `Description (optional)` with accessible labels, focus starts in Name; the name is
**cut** at 60 code points on input (no `maxLength`, emoji count as one); the description is cut
at 500 and the counter `33 / 500` counts code points, `aria-live="polite"` only within 50 of the
limit; Enter in the name submits, Enter in the description inserts a line break; an empty or
spaces-only name shows the field error (the domain message, worded at render) and sends nothing;
`Cancel` closes and returns focus to `New chain`; Esc closes. **Mock** `StubApi`.

### TC-C-1308
**Component** · **P1** · DT · covers FR-205, FR-215, NFR-203.
**Pre** VCM-A. **Input** create with (1) `EV Charging`; (2) `ai & semis`; (3) a 409 `chain_limit`; (4)
a network error; (5) a 500; (6) a 400 from the server on the description. **Expected** (1) one POST
`/chains` with the trimmed name, the dialog closes, toast `Created EV Charging`, the page re-reads,
the new card is **last** and focus is on its **h2** (`data-chain-heading`); (2) the field message
names `AI & Semis` and the button `Open it`, the dialog stays with the typed text; **Open it**
closes the dialog, scrolls the existing chain into view and focuses its heading; (3) the alert `You
have 200 chains, the most allowed. Delete one to create another.`, dialog stays; (4) and (5) an
alert with the generic problem text from the problem catalogue (never the API `detail`), values
kept, the button enabled again; (6) the message on the description field; while saving the
buttons and fields are disabled and the spinner has `motion-reduce:animate-none`. Nothing is
half done (one request per attempt). **Mock** `StubApi` scripted.

### TC-C-1309
**Component** · **P1** · DT · covers FR-206, UC-202.
**Pre** VCM-A. **Input** open Edit from the menu of AI & Semis; then of EV Batteries (0 stocks);
change nothing and Save; change the description only; change the case only (`ai & semis`); change
the name to `Gaming`. **Expected** title `Edit chain`, the name text is selected, the hint `Renaming
changes it on 6 stocks, including any outside this view.` (omitted at 0), the description filled;
no change: toast `No changes to save` and the dialog closes with **no request**; description only:
one PATCH with only `description`; case only: one PATCH with `name`, a plain rename toast
`Saved ai & semis`, no merge step; the name of another chain moves to the merge step (TC-C-1310);
on success focus returns to the chain's `[⋯]` found after the re-read (`data-chain-menu`); Esc and
Cancel return focus to the opener. **Mock** `StubApi`.

### TC-C-1310
**Component** · **P1** · DT · covers FR-206, UC-202, OQ-202, OQ-203.
**Pre** "AI semis" (3 stocks, 1 shared) and "AI & Semis" (12 stocks); variants: target without a
description and edited chain with one; neither with one; zero overlap. **Input** edit AI semis to `ai &
semis`. **Expected** the dialog moves to the merge step, the title `Merge into "AI & Semis"?` takes
focus (`tabIndex=-1`), the text says `"AI semis" (3 stocks) and "AI & Semis" (12 stocks) will
become one chain named "AI & Semis". 1 stock is in both; it keeps its position in "AI & Semis".
This can't be split again automatically.`; the confirm button `Merge 14 stocks` (3 + 12 - 1; with no
overlap the overlap sentence is absent); the line `The description of "AI semis" is kept.` shows
only when the edited chain has a description and the target none; `Back` returns to the name step
with the typed values; **Merge** sends one `PATCH` with `merge: true` and the **target's name as
typed**, toast `Merged into AI & Semis · 14 stocks`, focus on the target's heading (not the removed
chain), the removed chain is gone from the page. Pressing Esc in the merge step closes everything
without a request. **Mock** `StubApi` with `PATCH` answering the merge.

### TC-C-1311
**Component** · **P1** · EG · covers FR-206, FR-215.
**Pre** VCM-A. **Input** edit with: a `409 chain_exists` after load (the merge appeared in another
tab, no `merge` flag sent); `404 not_found` (chain deleted elsewhere); a 500; a network failure; a
`409` on a merge confirm; a 400. **Expected** the 409 on the name step opens the merge step with
the counts from the response (`existingCount`, `overlap`) without losing the typed text (`needsMerge`);
404: the dialog shows `This chain no longer exists.` (or the problem catalogue's text), the
page re-reads, the card disappears, focus goes to the page h1; 500 and network: an alert in the
dialog and the typed values kept; the 409 after a merge confirm shows the alert and stays; the
saving state disables both steps; nothing is half saved. **Mock** `StubApi` scripted.

### TC-C-1312
**Component** · **P1** · DT · covers FR-207, UC-203, NFR-207.
**Pre** VCM-A, 4 chains. **Input** open the menus of the first, a middle and the last chain; choose
Move up / Move down. **Expected** the menu has `Edit chain`, `Move up`, `Move down`, a separator
and `Delete chain…` (the delete item is not the tinted destructive variant); `Move up` is
`aria-disabled` on the first chain and `Move down` on the last; choosing a move sends one `POST
/chains/{id}/move`, the card moves after the re-read, focus stays on **that chain's** menu button
in its new place, and the visually hidden `aria-live="polite"` region says `AI & Semis moved to 2
of 4`; a chain hidden by a filter keeps its place relative to the others (move past a hidden
neighbour swaps with the **next saved** neighbour, proposed, section 9, item 10); a failed move
raises `toast.error` and the page is unchanged. **Mock** `StubApi`.

### TC-C-1313
**Component** · **P1** · EP · covers FR-208, UC-204.
**Pre** VCM-A. **Input** Delete chain… on AI & Semis (6 stocks) and on EV Batteries (0); Cancel;
Esc; confirm. **Expected** an `AlertDialog` titled `Delete "AI & Semis"?`, `6 stocks will leave this
chain. They stay saved; only this chain is removed from them.` (empty: `This chain has no
stocks.`; singular for 1); the initial focus is **Cancel**; the confirm button `Delete chain` uses
`SOLID_DESTRUCTIVE_LIGHT` in light mode; Cancel and Esc send nothing and return focus to the
menu button; confirm sends one DELETE, closes, toasts `Deleted AI & Semis · 6 stocks left it` with
an `Undo` action lasting 5000 ms; the stocks are still on the page where they are in other chains.
**Mock** `StubApi`, fake timers.

### TC-C-1314
**Component** · **P1** · ST · covers FR-208, FR-215.
**Pre** VCM-A. **Input** (a) delete a middle chain and press Undo within 5 s; (b) delete the last
chain; (c) delete the only chain; (d) press Undo after 5000 ms; (e) Undo when the name was taken
(409); (f) Undo with `skipped: 1`; (g) Undo with a network error; (h) delete fails (500). **Expected** (a) Undo
submits one `restore-chain` with the snapshot the DELETE returned, the chain returns at its old
place with its positions; (b) focus goes to the **previous** chain's heading when no next exists
(proposed, section 9, item 11) else the next chain's heading; (c) focus goes to the page h1;
(a) after restore focus is on the restored chain's heading; (d) the toast is gone and Undo
cannot be pressed; (e) `toast.error` `Couldn't restore AI & Semis: another chain now has that
name.` and nothing changes; (f) toast `Restored AI & Semis · 1 stock no longer exists`; (g) the
toast says it failed and offers Retry once or leaves the delete (proposed with item 11); (h) the
dialog shows the alert and the chain stays. Each case checks the request log. **Mock** `StubApi`,
fake timers.

### 5.3 Add, move and remove stocks

### TC-C-1315
**Component** · **P1** · EP · covers FR-209, FR-210, NFR-207, NFR-208.
**Pre** VCM-A (all stocks saved), chain AI & Semis. **Input** open `Add stocks` on the card. **Expected**
`Dialog` titled `Add stocks to "AI & Semis"` with the `Position` select preset `No position`, a search
box (focus starts in it), a `listbox` (cmdk) with `aria-multiselectable="true"` holding **every saved
stock not in the chain**, whatever the page's scope or filters (also with the page filtered to
TH: AAPL, KO, PTT and the others still appear; OQ-204); each row shows ticker (`font-medium`), name
and market, a `Held` badge for held stocks, a decorative checkbox (`aria-hidden`) and
`aria-selected` that carries the state (one control per row); sorted Held first then by ticker;
the list is `max-h-[45dvh] sm:max-h-[50vh] overflow-y-auto`; the count line `0 selected` is
`aria-live="polite"`; `Add stocks` button disabled at 0; Tab order search, list, position, Cancel,
Add. **Mock** `StubApi`.

### TC-C-1316
**Component** · **P1** · DT · covers FR-209, UC-205.
**Pre** as above. **Input** search `pt` (must match ticker PTT and not "Microsoft Corporation" by
a fuzzy match), `nvda`, `semi`, `zzz`, ` ` (spaces), `PTT` in lower case, a Thai name; select two,
search another, clear the search; Space and click toggle; Enter in the search. **Expected** the
search is **substring** on ticker and name (`shouldFilter={false}`; "pt" does not match
Microsoft), case-insensitive, trimmed; no match shows `No stock matches "zzz".`; every stock
already in the chain is absent (a full chain shows `Every saved stock is already in this chain.`
with `Close`); selection **survives** a search change and a clear; the count says `2 selected` and the
button `Add 2 stocks` (singular `Add 1 stock`); Space or click toggles a row; Enter in the search does
nothing; the search text is data, never markup. **Mock** `StubApi`.

### TC-C-1317
**Component** · **P1** · BVA · covers FR-209, OQ-207.
**Pre** VCM-C variant (250 saved stocks, 0 in the chain). **Input** select 199, 200, 201 rows
(select-all is not offered, the test clicks rows or uses a scripted selection helper). **Expected**
at 200 the button reads `Add 200 stocks` and is enabled; at 201 it is **disabled** and the message
`Select up to 200 stocks.` shows (`role="status"`); unselecting one re-enables it; the request
for 200 carries 200 unique ids; at 0 the button is disabled. **Mock** `StubApi`.

### TC-C-1318
**Component** · **P1** · DT · covers FR-209, FR-215, NFR-203.
**Pre** VCM-A. **Input** add TSM and ASML with: success; `404 not_found` (chain gone); `409
stock_chain_limit` naming KCE; a network error; a 500; a slow response. **Expected** success: one POST
with `{ stockIds, position }`, the dialog shows a spinner and stays open until done, closes, toast
`Added 2 stocks to AI & Semis` (singular for 1), focus on the **area heading** the stocks went to
(`data-area-heading`); with `alreadyIn` non-empty the toast counts only the added; 404: the dialog
shows the "chain is gone" message and the page re-reads; 409: `KCE is already in 20 chains, the
most allowed. Unselect it to add the others.` with the **selection kept**, nothing added; network
and 500: an alert, selection kept, button enabled; double click on Add sends one request. **Mock**
`StubApi` scripted.

### TC-C-1319
**Component** · **P1** · ST · covers FR-209, FR-215, OQ-206.
**Pre** after TC-C-1318's success. **Input** press Undo within 5 s; after 5 s; with `alreadyIn`
stocks; when a stock was moved meanwhile; when the Undo request fails. **Expected** Undo submits
`undo-add` with **exactly the stocks added** (not `alreadyIn` ones) to `POST /chains/{id}/stocks/remove`,
the page re-reads and the stocks leave the area; stocks that were already members are not removed;
after 5 s the toast is gone; a failure raises `toast.error` and the stocks stay; the Undo toast
is announced (`role="status"`, in the live region). **Mock** `StubApi`, fake timers.

### TC-C-1320
**Component** · **P1** · EP · covers FR-210, UC-206, NFR-207.
**Pre** VCM-A. **Input** open the entry menu of TSM (Midstream), of NVDA in AI & Semis (Upstream), and of an
Integrated stock. **Expected** the menu has the label `Move to`, the **other four areas** as items in
fixed order (Upstream, Midstream, Downstream, Integrated, No position, without the stock's own),
a separator and `Remove from chain`; the trigger is named `Actions for TSM`; arrows move, Esc
closes and returns focus to the trigger; keyboard Enter and Space activate; the menu is
reachable by Tab after the entry's link; in the Gaming card NVDA's menu acts on **Gaming** only.
**Mock** `StubApi`.

### TC-C-1321
**Component** · **P1** · DT · covers FR-210, UC-206, FR-215.
**Pre** VCM-A. **Input** (a) Move to Downstream; (b) Move fails (500); (c) Move when the chain was
deleted (404); (d) Remove from chain, Undo within 5 s; (e) Remove, no Undo; (f) Remove when the
membership is already gone (404); (g) Undo with a network error. **Expected** (a) one PATCH
`{ position }`, the entry appears in Downstream and focus lands on **its link** there
(`data-stock-entry=<chainId>:<stockId>`), no toast (or a short one, per ux-design: none); (b)
`toast.error` `Couldn't move TSM. Try again.`, nothing changes on screen; (c) the page re-reads
and the chain is gone, the toast says so; (d) toast `Removed TSM from AI & Semis` with Undo, the
entry disappears, focus on the heading of the area it left, Undo posts it back with its position and
the entry returns, focus on it; (e) the toast closes after 5 s; (f) message and re-read; (g)
`toast.error` and the stock stays out. The other chains of the same stock are untouched. **Mock**
`StubApi`, fake timers.

### TC-C-1322
**Component** · **P2** · EP · covers FR-209, FR-210.
**Pre** VCM-A. **Input** press `[+]` on Upstream, Midstream, Downstream, Integrated and No position
areas; and `Add stocks` on the card. **Expected** the dialog opens with the position **preset to that
area** (`Add stocks` on the card presets `No position`); the area `[+]` is named `Add stocks to
Upstream` inside the chain's region; one POST on Add carries the preset position; changing the
select before Add changes it; `[+]` and `Add stocks` are disabled with no saved stock; the Integrated
and No position `[+]` exist only when those areas are drawn (used), and `Add stocks` reaches them
through the select (proposed, section 9, item 12). **Mock** `StubApi`.

### 5.4 Graph view

### TC-C-1323
**Component** · **P1** · EP · covers FR-211, FR-204, ADR-214.
**Pre** VCM-A in `view=graph` (canvas mocked by a stub that lists the stock links). **Input** read the
chain list and the header; read the canvas stub for an empty chain. **Expected** the chain list
follows the saved order and **includes** the empty chain (second line `No stocks`) when the view is
not narrowed and hides it when narrowed; the selected chain's header is the Lanes card header
(shared `ChainHeader`): `Add stocks`, `Stocks`, the chain menu (Edit, Move up, Move down, Delete),
the totals and the description; the header's buttons come **before** the canvas in tab order;
there is no per-node menu (nodes are links and the same count of focus stops as v1.1); an empty
chain draws three empty stages with `No stocks` and the arrows. **Mock** canvas stub.

### TC-C-1324
**Component** · **P1** · ST · covers FR-211, FR-218, NFR-203.
**Pre** VCM-A in `view=graph&chain=<Oil & Gas id>`. **Input** (a) Delete the selected chain; (b)
delete the last chain in the list; (c) merge the selected chain into another; (d) Move up; (e) Edit
(rename) the selected chain; (f) Add stocks; (g) delete a chain that is **not** selected; (h) the
page re-reads while a rename fetcher is busy. **Expected** (a) the **next** chain in the list is
selected and the address becomes `chain=<its id>` (the first chain is never written); (b) the
previous one; (c) the **merge target** is selected; (d) the list item moves and stays selected
(`aria-current`); (e) the chain stays selected by id (a rename never loses the selection, the old
key rule is gone) and the address is only written when no fetcher is busy (the v1.1
`pendingChain` rule with ids: the not-in-view note never flashes); (f) the canvas redraws from
the re-read; (g) the selection is unchanged; focus follows TC-C-1330. `view` and `scope` are kept
throughout. **Mock** `StubApi`, canvas stub.

### TC-C-1325
**Component** · **P2** · EP · covers FR-211, FR-215, NFR-208.
**Pre** VCM-A with `matchMedia` at 600 px and `view=graph`. **Input** render; open the chain menu
and Add stocks. **Expected** Lanes show with the note `The graph needs a wider screen. Showing
lanes.`, the chunk is not fetched, `view=graph` stays in the address, and every action of the slice
works in the Lanes cards; widening to 800 px draws the graph with the same selected chain.
**Mock** `StubApi`, chunk-load counter.

### 5.5 Requests, addresses, lenses, filters

### TC-C-1326
**Component** · **P1** · DT · covers NFR-202, FR-204, FR-211.
**Pre** VCM-A, request log of the stub, after the initial load. **Input** (a) change scope; (b)
search `nvda` (with the IME composition and a trailing space); (c) toggle a filter by chain; (d)
press Lanes and Graph; (e) pick another chain in the list; (f) use Back; (g) then one action each:
create chain, edit, move, delete, add stocks, move stock, remove stock, Undo of delete, add, remove,
merge. **Expected** (a) to (f) send **no** request and write the address with `replace`; (g) each
action sends **exactly one** write and **one** re-read of the loader's reads (`/stocks`, `/lists`,
`/settings`, `/chains`, plus `/me` on a form submit as in v1.1) and no duplicate; a failed write
sends no re-read except where the state changed (404); the number of history entries does not
grow with an action. **Mock** `StubApi` request log.

### TC-C-1327
**Component** · **P1** · DT · covers FR-218, OQ-208, UC-208.
**Pre** VCM-A (chain ids known), a chain whose key is `ai & semis`. **Input** open with (1)
`chain=<id>` in Graph; (2) `chain=ai%20%26%20semis` (old key); (3) `chain=AI%20%26%20Semis`; (4)
`chain=ghost`; (5) `valueChain=<id>`; (6) `valueChain=AI%20%26%20Semis` (an old name); (7)
`valueChain=ai%20%26%20semis` (an old key); (8) `valueChain=ghost`; (9) `valueChain=` (empty =
Not set); (10) `valueChainPosition=Upstream` (a bare position); (11) `valueChainPosition=<id>:Upstream`;
(12) `valueChainPosition=<id>:Sideways`; (13) `chain=<V's chain id>`. **Expected** (1) selects it, no note;
(2) and (3) select the chain whose key matches (folded the same way), no rewrite of the address;
(4) first chain plus the v1.1 note "The chosen chain is not in this view."; (5) filters by it; (6)
and (7) filter by the chain with that key, **no rewrite**, no note (or the one note of the design,
proposed, section 9, item 13); (8) a note for the unknown part and no filter; (9) the Not set
filter (stocks in no chain); (10) a note that a bare position cannot map to one chain and the pick
is dropped (ADR-207); (11) filters; (12) a note for the bad position; (13) as (4). Requests after
load: 0. **Mock** `StubApi`.

### TC-C-1328
**Component** · **P1** · EP · covers FR-217, FR-218, NFR-207.
**Pre** VCM-A. **Input** open the Filters sheet on `/stocks`. **Expected** the Value chain section lists the
chains in the investor's **saved order** with counts (`AI & Semis, 6 stocks`), "Not set" last and
italic, and chains with no stock listed with 0 (proposed, section 9, item 14); the Value chain position section lists
`AI & Semis › Upstream`, `AI & Semis › No position`, … in chain order then position order, with
"Not set" last; the value written to the address is the id (and `<id>:<Position>`); checking
two chains writes two `valueChain` params (OR within the filter); a renamed chain keeps its checked
state because the value is its id; a stock in two chains is counted in each option. **Mock**
`StubApi`.

### TC-C-1329
**Component** · **P1** · EP · covers FR-217, FR-204.
**Pre** VCM-A on `/concentration`. **Input** choose Group by `Value chain`, then `Value chain
position`; measure Count then Value; scope Held. **Expected** Value chain: one group per chain
titled with the chain's name, NVDA counted in AI & Semis **and** Gaming, the multi-value note
shown, AAPL and KO in `Not set`, groups in the chain order for equal sizes as the lens `order` says
(size first as in the other lenses, proposed, section 9, item 15); Value chain position: groups
`AI & Semis › Upstream`, `AI & Semis › No position`, … and `Not set`; the Over N% badge rule is the
same; a chain renamed shows the new name with no stale group; Thai shows `›` and the Thai position
words. No request on a regroup. **Mock** `StubApi`.

### 5.6 Focus

### TC-C-1330
**Component** · **P1** · DT · covers FR-205..FR-211, NFR-207.
**Pre** VCM-A, `userEvent` keyboard only. **Input** each action, then read `document.activeElement`
after the re-read (waiting for it): create chain; edit chain; edit with merge; move chain up and
down; delete a middle chain; delete the last; delete the only one; Undo of delete; add stocks (both
the card button and an area `[+]`); Undo of add; move a stock to another area; remove a stock; Undo
of remove; cancel each dialog; Esc each dialog; a failed action. **Expected** the focus table of the
ux-design: create the new chain's h2; edit the chain's `[⋯]`; merge the target's h2; move the
**moved** chain's `[⋯]` in its new place; delete the next chain's h2 (or the previous or the h1,
TC-C-1314); Undo the restored chain's h2; add the **area heading** the stocks went to; move the
entry's link in the new area; remove the heading of the area it left; Undo of remove the entry;
cancel and Esc the opener (Radix's own return overridden because the card remounts); a failed
action keeps focus in the dialog (or on the opener for a menu action); focus is **never** left on
`body`. **Mock** `StubApi`.

### 5.7 Stock form and stock page

### TC-C-1331
**Component** · **P1** · EP · covers FR-212, NFR-207, UC-207.
**Pre** `/stocks/new` and `/stocks/:id/edit` of NVDA with VCM-A chains. **Input** read the Value
chains card. **Expected** the old `Value chain` name and `Value chain position` fields are **gone**
from the Classification card; a `Value chains` card follows it with the description `The chains this stock
works in, and where.`; with no membership the line `Not in any chain.` and `Add chain`; each
membership is a `fieldset` with a hidden legend `Value chain 1`, a picker (a `combobox` named
`Chain, row 1`, showing the chain's name or `Choose a chain` in muted text), a `Select` named
`Position in AI & Semis` (default `No position`) and a button `Remove AI & Semis`; `Add chain` adds
an empty row and opens its picker; at 20 rows `Add chain` is disabled with `A stock can be in up to 20
chains.`; the column labels are `aria-hidden`; the edit form shows NVDA's two rows in the chain
order. **Mock** `StubApi`.

### TC-C-1332
**Component** · **P1** · DT · covers FR-212, OQ-207.
**Pre** the form with 4 chains, row 1 = AI & Semis. **Input** in row 2 open the picker and type: `gam`,
`GAMING`, ` gaming `, `ai`, `xyz`, 61 code points, spaces only, `😀`, with IME composition and
Enter during composition; then pick, then Remove. **Expected** the list shows the matching chains
**first**, hides the ones already used in another row (AI & Semis is not offered in row 2), and
offers `Create "xyz"` **only** when the trimmed text (1..60 code points) matches no chain name
ignoring case (`GAMING` and ` gaming ` match, so no Create); the typed text is cut at 60; spaces only
offers nothing; Enter during IME composition is ignored (as `TagInput`); choosing Create fills the
row with the name and a `New` badge (outline) until saved; picking an existing chain fills it; one
chain **cannot** be chosen twice (an existing duplicate shows `AI & Semis is already in this
list.` under the row, referenced by `aria-describedby`); Remove moves focus to the next row's
picker or to `Add chain`; the position select offers the five words from the `lenses` catalogue.
**Mock** `StubApi`.

### TC-C-1333
**Component** · **P1** · DT · covers FR-212, NFR-203.
**Pre** the form of a new stock and of NVDA's edit. **Input** save: (1) new stock with an existing chain, a created
chain and a position; (2) edit with no change; (3) edit that changes a position; (4) edit that
reorders the rows only; (5) edit that removes all rows; (6) edit that adds a created chain; (7) a
create with no row. **Expected** (1) one POST with `chains: [{ chainId, position }, { name,
position }]` and the stock in one request (stock and memberships together); (2) no request and the
toast `No changes to save`; (3) a PATCH with `chains` (the whole set) and **no other changed field**;
(4) no `chains` sent, since the set did not change (set compared by ids, new names and positions;
proposed, section 9, item 16); (5) `chains: []`; (6) a name ref; (7) no `chains` key on create (or
`[]`). A created chain is never sent as an id; a picked one is never sent as a name. **Mock**
`StubApi`.

### TC-C-1334
**Component** · **P1** · DT · covers FR-212, FR-215, NFR-203.
**Pre** the form. **Input** server answers: `400` at `chains.1.name`; `400` at `chains.0.chainId`
(chain deleted elsewhere); `400` at `chains` (21 refs); `409 chain_limit` when a created chain would be the
201st; `404`; 5xx; network. **Expected** a `chains.<i>.*` error lands under row i (`FieldMessage`,
`aria-invalid` on the picker, referenced by `aria-describedby`) and focus goes to the first invalid
row; `chain_limit` shows the form-level alert `You have 200 chains, the most allowed. Pick an
existing chain instead of creating "gam".`; every entered value (including the other fields) is
kept and the stock is not saved; the texts follow a language switch (kept as rule, worded at
render). **Mock** `StubApi`.

### TC-C-1335
**Component** · **P1** · EP · covers FR-213, UC-207.
**Pre** `/stocks/:id` for NVDA (two chains), for KO (none), for a stock with a chain of a 60-code-point
name and a name with markup. **Input** render. **Expected** a `Value chains` card with an `Edit` link
(to `/stocks/:id/edit`); one `li` per chain in the **investor's chain order**, each a **link** to
`/chains?view=graph&chain=<id>` with the name (`font-medium`, `break-words`), the position as text
(never colour only; `No position` for none) and a decorative arrow; KO shows `Not in any chain.`
and the Edit link; the long and markup names are text; after editing the chains the card shows
them (re-read). **Mock** `StubApi`.

### TC-C-1336
**Component** · **P1** · EP · covers FR-214, FR-215.
**Pre** the import wizard with a preview carrying `newChains` of 0, 1, 3, 5, 9 names and a row with
`chainPositionConflict`. **Input** reach the review step. **Expected** a `status` note `3 new chains
will be created: EV Batteries, Gaming, Cloud.` above the table beside `ignoredColumns` (singular for
1, none for 0); more than 5 names show the first five and `… and 4 more`; the conflict row shows `"AI
& Semis" is in value_chain and value_chains with different positions; value_chains is used
(Upstream).`; error rows of the new reasons (unknown position, name too long, too many chains) are
named; the confirm request sends the same options as before (no chain list is sent); names are
text. **Mock** `StubApi`.

### 5.8 Text, static and build

### TC-C-1337
**Component** · **P1** · EP · covers FR-219, NFR-207.
**Pre** `renderInThai`, VCM-A with names such as `น้ำมัน`. **Input** walk `/chains` (cards, menus open, each
dialog and step, the hidden-chains note, the empty states, every toast and error), the stock form
card, the stock page card, the filter and concentration labels, the import preview note. **Expected**
`englishLeaks` finds no `[A-Za-z]{3,}` word in text or `aria-*` text outside the allowlist (product
names, tickers, units, chain and stock names as typed, file column names `value_chains`);
plurals use `_other` only in Thai; `›` and the position words are the Thai catalogue's; chain names
and descriptions render as typed in both languages; the sentence word order differs from English
(a count placed by the catalogue, not concatenated). **Mock** `StubApi`.

### TC-C-1338
**Component** · **P2** · ST · covers FR-219.
**Pre** English UI, each of: the Edit dialog, the merge step, the Add stocks dialog with 2 selected, an open
entry menu, the Delete dialog, an Undo toast, a form row error. **Input** switch the language to Thai
and back with the surface open. **Expected** the text re-words in place, **no request**, no
change of address, the open dialog keeps its values, selection and step, the toast text follows
the new language where it is re-rendered, focus is kept; a count line in the live region updates.
**Mock** `StubApi`.

### TC-C-1339
**Static** · **P1** · EG · covers FR-219, NFR-207.
**Pre** the catalogues and the source of `features/chains`, `features/stocks`, `features/imports`,
`features/stock-filters`. **Input** `literal-scan.test.ts`, the typed-key test (`types.fixture.ts`)
and a catalogue diff. **Expected** no JSX text, `aria-label`, `placeholder`, `title`, `alt` or toast
literal outside `t()` in the new files; every new key exists in `en` and `th` with the same
interpolation names; the plural keys `_one`/`_other` in English and `_other` in Thai; the allowlist
ceiling (30) is not exceeded; the removed keys of the Rename dialog are gone (no dead keys). **Mock**
none.

### TC-C-1340
**Static** · **P1** · EG · covers NFR-206, FR-201, constraints.
**Pre** the sources and `package.json` of `apps/web`. **Input** scan the folders and diff the
dependencies. **Expected** no `dangerouslySetInnerHTML`, `innerHTML` or markdown library in the chain
code (names and descriptions are text; `thesis-static`-style scan); `@xyflow/*` is imported by
value only by the three canvas files (the v1.1 fence holds, TC-U-1102); the new components import
nothing from `@xyflow`; **no new dependency** in any `package.json`; no network call in the new
view helpers other than through the api client; no chain text is written to `localStorage`,
`sessionStorage` or `console`. **Mock** none.

### TC-C-1341
**Build** · **P2** · EG · covers NFR-202, constraints.
**Pre** `vite build` with `NODE_ENV=production` into a temp folder (as TC-C-1142 of v1.1). **Input**
read the chunk sizes. **Expected** React Flow is only in the `chain-graph-*` chunk; the entry chunk
is not larger than the pre-slice gzip size plus the allowed new text and menus budget (budget fixed
in T-012 from the measured figure and written into the test, proposed, section 9, item 17); no new
vendor chunk; both catalogues still in the entry chunk; no outside URL. **Mock** none.

### TC-C-1342
**Component** · **P2** · EG · covers NFR-207, NFR-208.
**Pre** every new surface rendered. **Input** scan the DOM for controls. **Expected** every button, menu
trigger, `[+]`, select and combobox has an accessible name that names its object (`Actions for
{name}`, `Add stocks to {area}`, `Position in {chain}`, `Remove {chain}`, `Chain, row n`), no two
visible controls of one card share a name unless they are in different regions; every spinner has
`motion-reduce:animate-none`; disabled menu items are `aria-disabled`; every icon is `aria-hidden`;
dialogs have a title and a description; `icon-sm` buttons are at least 24 x 24 CSS px (class check);
no positive `tabindex`; a position is always text. **Mock** none.

### TC-C-1343
**Component** · **P2** · EG · covers FR-219, NFR-206.
**Pre** VCM-F names and descriptions on chains and stocks. **Input** render each surface (cards, menus, dialogs,
toasts, form rows, stock card, filter sheet, concentration group titles, import note) and the
Graph header. **Expected** every value is text, never markup (no element is created from `<img
onerror>` or `<b>`), the 60-character word and the emoji names wrap (`break-words`) and the page
has no horizontal overflow class, an `&` or `#` in a name is URL-encoded only where an address is
built (`chain=<id>` never carries the name), and a name with `>` is shown whole. **Mock**
`StubApi`.

### TC-C-1344
**Component** · **P2** · BVA · covers NFR-202.
**Pre** VCM-D (200 stocks, 20 chains, 400 memberships), serial run. **Input** change scope, a filter and the
search (10 times each), in Lanes and in `/concentration`. **Expected** each regroup, from the
change to the new DOM, takes under **200 ms** (the figure is logged; jsdom is slower than a browser,
so the real bound is TC-E-1332), with **no request**; the numbers equal a direct `groupChains` call.
**Mock** `StubApi`.

### TC-C-1345
**Component** · **P1** · EP · covers FR-204, FR-203.
**Pre** VCM-A built as the v1.0 VC-A data (the same 9 stocks and 2 chains, only through memberships).
**Input** render `/chains` and `/concentration` with Value chain lens. **Expected** every figure of the v1.0
cases TC-C-901..TC-C-920 (Upstream `2 · 1 held · ฿62,050.00 · 35.4%` and so on) is **identical**; the
in-lane order, the left-out line, the `Over N%` badge and the no-rate note are unchanged; the only
visible differences are the new actions and the saved order. **Mock** `StubApi`.

### TC-C-1346
**Component** · **P2** · EG · covers FR-206, FR-208, FR-210, FR-215.
**Pre** VCM-A; the stub makes each action's write answer `404 not_found` (chain deleted in another tab).
**Input** Move up, Edit, Add stocks, Move stock to, Remove, Delete. **Expected** each answers with the
neutral text from the problem catalogue (the API answers `not_found` for chain and stock alike, as
thesis), the page re-reads once and the vanished chain disappears, no toast says "done", focus
is on the page h1 (the chain is gone), the dialog (if any) closes or shows the message and its
Close; a second tab's stale view never ends up with a membership on screen that the server does
not have. **Mock** `StubApi`.

## 6. End-to-end cases (TC-E-13xx)

Playwright on the real stack (web and API in supabase mode, local Supabase). Each test creates a
fresh user through the Admin API (`confirmedUser`) and seeds through `apiAs` (`seedManagedChain`,
`seedVcmA`, helpers added in T-012: `chains`, `createChain`, `patchChain`, `moveChain`,
`deleteChain`, `restoreChain`, `addStocks`, `removeStocks`, `patchMembership`). Context locale
`en-US` and language set explicitly; the export specs run in `Asia/Bangkok`. After a click, an
assertion on the table, the address or a checkbox waits (`expect.poll`, `toBeChecked`); a toast's
Undo is pressed inside its 5 s window with the clock as the test needs (never `waitForTimeout`).

### TC-E-1300
**E2E** · **P1** · UC · covers FR-205, UC-201, NFR-203.
**Pre** user with VCM-A (4 chains). **Input** `/chains`, New chain, name `EV Charging`, description
`Chargers and\nconnectors`, Create; reload; read back through the API. **Expected** toast `Created EV
Charging`, the new card is **last**, empty (`No stocks yet`), focus on its heading; after reload it is
still last with its description (two lines); `GET /chains` shows it at order 4; the other chains'
order is unchanged; the Graph chain list also lists it. **Mock** none.

### TC-E-1301
**E2E** · **P1** · DT · covers FR-205, FR-201, OQ-207.
**Pre** VCM-A; a second user with 199 chains. **Input** create `ai & semis`; click **Open it**; create
the 200th for the second user and then try a 201st; try a 61-character name pasted. **Expected**
the field message names "AI & Semis" and Open it focuses that chain's heading and scrolls it into view;
the dialog never closes on the error and keeps its text; the 201st shows the 200-chain alert and
`New chain` is `aria-disabled` after the 200th (tooltip text); the name is cut at 60; the server
still has exactly the chains expected. **Mock** none.

### TC-E-1302
**E2E** · **P1** · UC · covers FR-206, FR-211, UC-202.
**Pre** VCM-A. **Input** in Lanes edit AI & Semis' description to 4 lines and rename to `AI and Semis`; in
Graph edit Gaming's name; reload; use Edit with no change. **Expected** toasts `Saved ...`; the new
name and description show in Lanes, the Graph header and the chain list (same chain, same order,
same stocks); the Graph keeps the chain selected (`chain=<id>` unchanged, no not-in-view note);
filters on that chain still apply (the address holds the id); a no-change Save toasts `No changes
to save` with no PATCH (network log). **Mock** none.

### TC-E-1303
**E2E** · **P1** · UC · covers FR-206, OQ-202, OQ-203, NFR-203.
**Pre** chains "AI semis" (description "from A"; stocks s1, s2, s3) and "AI & Semis" (no description;
s3 at Midstream in the target, Upstream in the edited chain; 4 more stocks), order A, X, B. **Input**
edit A to `ai & semis`; read the merge text; Back; Merge; read the API. **Expected** the dialog names
both chains with counts (3 and 5), `1 stock is in both`, the kept-description line; `Merge 7 stocks`;
after Merge: toast `Merged into ai & semis · 7 stocks` with the target's name as typed (the
typed name replaces the old one, per design), focus on the target's heading; A is gone from Lanes,
Graph and the filter sheet; s3 keeps the target's Midstream; the target has the description
"from A"; the order has no gap (X, then B); the API read-back matches; the merge cannot be undone
(no Undo in the toast). **Mock** none.

### TC-E-1304
**E2E** · **P1** · UC · covers FR-207, FR-204, UC-203.
**Pre** VCM-A. **Input** Move down on AI & Semis, Move up on EV Batteries (twice), with a filter that hides
Gaming active for one of the moves; reload; open Graph; sign in again in a second browser
context. **Expected** the order is saved (`GET /chains`) and equal in Lanes, the Graph list and
the filter sheet after reload and in the other context; focus stays on the moved chain's `[⋯]`; the
live region says `... moved to 2 of 4`; Move up is disabled on the first and Move down on the last
(they remain operable by keyboard focus but inert); a hidden chain keeps its place when shown again.
**Mock** none.

### TC-E-1305
**E2E** · **P1** · UC · covers FR-208, UC-204, NFR-203.
**Pre** VCM-A. **Input** delete AI & Semis through its menu, confirm in the dialog; press Undo within
5 s; repeat and let the toast expire; read the API both times. **Expected** the dialog shows `6
stocks will leave this chain. They stay saved; only this chain is removed from them.`, Cancel is
focused first; after Delete the chain is gone, the 6 stocks remain on `/stocks` (each now without
AI & Semis; NVDA still in Gaming), toast with Undo; Undo restores the chain **at position 0** with
its description and **every position** (Upstream, Midstream, Downstream, Integrated, none) and focus on
its heading; `GET /stocks` equals the state before; after the toast expires the chain stays deleted
and the Undo button is gone. **Mock** none.

### TC-E-1306
**E2E** · **P2** · EG · covers FR-208, OQ-206.
**Pre** VCM-A. **Input** delete AI & Semis; in the API create a chain `AI & Semis` before Undo; press
Undo; separately delete a chain and delete one of its stocks through the API before Undo.
**Expected** the first Undo shows `Couldn't restore AI & Semis: another chain now has that name.` and
nothing changes (the new chain is untouched, no membership restored); the second restores the chain
and toasts `Restored ... · 1 stock no longer exists`; neither case leaves a membership without a stock.
**Mock** none.

### TC-E-1307
**E2E** · **P1** · UC · covers FR-209, FR-211, UC-205.
**Pre** VCM-A with 12 more saved stocks. **Input** in Lanes: `[+]` on Upstream of EV Batteries, search `nv`,
pick two stocks, Add; then `Add stocks` on the card with position Downstream, add one more with the
search cleared; then in Graph use the header's Add stocks. **Expected** the dialog offers every
saved stock not in the chain (also stocks the page's filter hides), Held ones marked; the stocks
land in the chosen area (Upstream for the first add, Downstream for the second); toast `Added 2 stocks
to EV Batteries`; focus on the area heading; the Graph canvas redraws with them and keeps the chain
selected; the API shows the memberships with those positions; a stock already in another chain
stays there; the stock page shows both chains. **Mock** none.

### TC-E-1308
**E2E** · **P2** · BVA · covers FR-209, OQ-207.
**Pre** a user with 250 saved stocks and an empty chain. **Input** select 200 rows (keyboard: Space down the
list) and Add; then try to select 201 into a second chain; then add into a chain with a stock at 20
chains. **Expected** 200 are added in one request and the toast says 200; the 201st selection
disables Add with `Select up to 200 stocks.`; the dialog scrolls inside itself and the footer stays
visible; the 20-chain stock gives `KCE is already in 20 chains, the most allowed. Unselect it to
add the others.` with the selection kept and nothing added; unselecting it and adding works. **Mock**
none.

### TC-E-1309
**E2E** · **P1** · UC · covers FR-210, UC-206, OQ-206.
**Pre** VCM-A. **Input** TSM entry menu in AI & Semis > Move to Downstream; Remove NVDA from Gaming; press Undo;
Remove ASML and wait 5 s; keyboard-only for one of them. **Expected** TSM moves to Downstream and focus
is on its link there; the other chains of TSM are unchanged; Remove shows `Removed NVDA from
Gaming`, the entry leaves and focus is on the area heading it left; Undo puts NVDA back at
Midstream and focus on it; after 5 s ASML stays removed (API read-back); NVDA still has AI & Semis.
**Mock** none.

### TC-E-1310
**E2E** · **P1** · RC · covers NFR-203, FR-208, FR-209.
**Pre** VCM-A open in two tabs of one user. **Input** tab 2 deletes "EV Batteries"; tab 1 (stale) opens
its Add stocks, picks two stocks and presses Add; then tab 1 tries Move up on a deleted chain and
Edit. **Expected** tab 1 shows the "chain is gone" message (not success), the page re-reads and the
card disappears, focus on the page heading, no membership exists for EV Batteries (SQL
anti-join through the API read-back), no 500; Move up and Edit give the same neutral message.
**Mock** none.

### TC-E-1311
**E2E** · **P1** · RC · covers NFR-203, FR-206.
**Pre** chains A and B; two tabs, both showing both. **Input** tab 1 merges A into B (name B typed); tab
2 (stale) then edits A to name B and presses Save, then tries to merge B into A. **Expected** tab 2's
edit is `404` (A is gone) with the gone message and a re-read; no duplicate chain, no
duplicate membership, no gap in the order; and in the variant where tab 2 renames **before** tab
1's merge but a chain of that name appeared after load, tab 2 sees the merge step with the real
counts (409 `needsMerge`), not a silent merge. **Mock** none.

### 6.2 Stock form, stock page, import and export

### TC-E-1312
**E2E** · **P1** · UC · covers FR-212, FR-213, UC-207, NFR-203.
**Pre** VCM-A. **Input** `/stocks/new`: ticker `NEWX`, market US, Add chain > pick Gaming (Downstream), Add
chain > type `Robotics` > Create, position Upstream (New badge), Save; then edit NEWX: change a
position, remove the Gaming row, Save; then Save with no change. **Expected** stock and chains are
saved together: the API shows NEWX with Gaming and the new chain Robotics (created at the **end**
of the order); the stock page lists the chains in the investor's order with links to
`/chains?view=graph&chain=<id>` and the positions as text; the edit changed only what changed
(network log: one PATCH with `chains`); the last Save toasts `No changes to save` with no request;
a created chain that the save failed to make does not exist (route-intercepted 500: no stock, no
chain, the rows still in the form).
**Mock** none (`page.route` only for the failure variant).

### TC-E-1313
**E2E** · **P1** · BVA · covers FR-212, FR-202, OQ-207, NFR-203.
**Pre** a user with 20 chains; a second with 200 chains. **Input** form of a stock: add 20 rows (Add chain
then disabled with the hint); remove one and add; for the 200-chain user type `Brand new` in the picker and
Save; type an existing name in other case. **Expected** at 20 rows `Add chain` is disabled with `A
stock can be in up to 20 chains.`; the 201st chain is refused with the form alert naming the new
name and **no stock is created**; an existing name in another case is **not** offered as Create
and picks the existing chain; one chain cannot be picked twice (row error); every entered value is
kept after an error. **Mock** none.

### TC-E-1314
**E2E** · **P2** · EP · covers FR-202, FR-213, UC-207.
**Pre** VCM-A. **Input** delete NVDA on its page (confirm); read `/chains`; delete the chain Gaming and read
the stock page of GAME; sign out and in. **Expected** deleting the stock removes its
memberships and leaves both chains (counts drop by one, `Gaming` stays with GAME); deleting the chain
leaves GAME saved and its page says `Not in any chain.` with the Edit link; nothing of this
shows another user's data. **Mock** none.

### TC-E-1315
**E2E** · **P1** · UC · covers FR-214, UC-208, constraint (prototype CSV).
**Pre** VCM-P, a clean user. **Input** `/import-export`, upload the prototype CSV unchanged, read the
preview, confirm; open `/chains` and `/concentration`. **Expected** the preview says `N new chains will
be created: ...` (names in file order) and has no error row; after the import `/chains` shows
those chains **at the end in file order** with every stock in its lane (mixed-case positions
matched, empty = no position, no "Also spelled"); the lane counts and the concentration Value
chain groups equal the figures computed from the file; importing it again creates no chain.
**Mock** none.

### TC-E-1316
**E2E** · **P1** · DT · covers FR-214, OQ-209, UC-208.
**Pre** a user with "AI & Semis"; a file with `value_chains` cells (pairs, `Gas > Power > Upstream`,
a pair without `>`, a conflict with the old pair, an unknown position, a 61-character name, 21 chains in a
row) and a second file in update mode. **Input** preview, read notes and error rows, confirm, then update
mode. **Expected** the preview names the chains to create (first-seen spelling) and the row warning
for the conflict; the bad rows are error rows with the reason and the downloadable error-rows CSV
holds them; confirm creates the chains and memberships (`Gas > Power` as one chain); update mode
replaces the **whole set** for a row with chain cells and leaves rows with empty cells alone; the
template downloaded from the page has `value_chains` after `value_chain_position`.
**Mock** none.

### TC-E-1317
**E2E** · **P1** · UC · covers FR-216, UC-208, NFR-203.
**Pre** user U with VCM-R, user W clean (timezone Asia/Bangkok). **Input** as U: Export CSV from `/stocks`
(rows on screen), the backup CSV and the backup JSON from `/import-export`; as W import the backup
CSV; compare. **Expected** `value_chains` cells are in U's chain order with `Name > Position` pairs,
`value_chain` holds the first chain; the JSON is `formatVersion: 3` with `chains` and per-stock
memberships and no old keys; W ends with the same chains (names and order) and the same
memberships including `Gas > Power`; W's own export equals U's (ids and dates aside); no error row;
a file saved by the previous version (old columns only) still imports. **Mock** none.

### 6.3 Addresses, requests, figures

### TC-E-1318
**E2E** · **P1** · DT · covers FR-218, OQ-208, UC-208.
**Pre** VCM-A (ids read through the API). **Input** open in the browser: `/chains?view=graph&chain=<id>`,
`?view=graph&chain=ai%20%26%20semis`, `?valueChain=<id>` on `/stocks`, `?valueChain=AI%20%26%20Semis`,
`?valueChain=ai%20%26%20semis`, `?valueChainPosition=Upstream`, `?valueChainPosition=<id>:Upstream`,
`/chains?view=graph&chain=<V's id>`; reload each; rename the chain, then reload the old-key address.
**Expected** the behaviours of TC-C-1327 in a real browser: ids select and filter; old keys and names
select or filter while such a chain exists, with no address rewrite; a bare position gives the
note and no filter; another user's id gives the not-in-view note and shows nothing of V; after a rename the old key
address no longer matches (note) and the new id address does; Back leaves `/chains` (no history
growth from view or chain picks). **Mock** none.

### TC-E-1319
**E2E** · **P1** · DT · covers NFR-202, FR-204, FR-211.
**Pre** VCM-A; `page.on('request')` after load. **Input** change scope, type in the search, toggle filters by
chain, switch Lanes and Graph, pick chains in the list; then run create, edit, move, delete, add,
move stock, remove, Undo. **Expected** zero requests to `/api` for the first group; for each
action exactly one write and one re-read set (no second read, no request to `/me` outside a form
submit); no request to any other host; the requests carry the bearer token and no chain name in
the URL (only ids). **Mock** none.

### TC-E-1320
**E2E** · **P1** · EP · covers FR-204, FR-217, FR-203, NFR-204.
**Pre** VCM-A. **Input** read the numbers of `/chains` (Lanes), the Graph header and stages, `/concentration`
(Value chain and Value chain position lenses, count and value), `/stocks?valueChain=<id>` counts and
the filter sheet counts. **Expected** every surface agrees for the same chain (`6 stocks · 4 held`,
Upstream 2, the value, the share); NVDA is counted in AI & Semis and Gaming on every surface;
`/stocks` filtered by AI & Semis lists 6 rows; the figures equal those computed from the seed
data; after a Move to and an Add they all agree again. **Mock** none.

### TC-E-1321
**E2E** · **P1** · EP · covers FR-217, UC-207.
**Pre** VCM-A. **Input** `/concentration`: Group by Value chain; Value chain position; measure Count and
Value; click a group's See stocks link; rename a chain and reload; add a stock to a chain.
**Expected** multi-value note; titles are chain names, `AI & Semis › Upstream` / `› No position`;
Not set holds AAPL and KO; the See stocks link opens `/stocks` filtered by id and shows the same
count; the rename shows in the lens at once after the re-read (no stale name); the new membership
changes the counts; the page stays no-request on regroup. **Mock** none.

### 6.4 Focus, keyboard, accessibility, responsive

### TC-E-1322
**E2E** · **P1** · DT · covers FR-205..FR-211, NFR-207.
**Pre** VCM-A, `trackPointer` (no pointer events). **Input** run every action by keyboard and read the active
element: create, edit, merge, move chain, delete, Undo of delete, add (card and area), Undo of add,
move stock, remove, Undo of remove, cancel, Esc, a failed action (route-failed). **Expected** the
focus table of TC-C-1330 **in a real browser** with real re-reads and remounts; the active element
is never `body` after an action; the visible focus ring is on it; no pointer event was needed.
**Mock** `page.route` for the failure.

### TC-E-1323
**E2E** · **P1** · UC · covers NFR-207, FR-205..FR-212.
**Pre** VCM-A; keyboard only. **Input** Tab through `/chains`: New chain, create `EV Test` with Enter; Tab to
its Add stocks; open, Space on two rows, Tab to Add, Enter; Tab to an entry menu, ArrowDown, Enter on
Move to; Tab to the chain menu, Enter on Move up; Delete, Tab to Cancel and Delete chain; Tab to the
toast's Undo and press Enter; then the stock form: Add chain, type, ArrowDown, Enter, change the
position with the keyboard, Save. **Expected** every step works with Tab, Shift+Tab, Enter, Space,
arrows and Esc only; the tab order per chain is Add stocks, Stocks, chain menu, (More), then per
area `[+]` and each entry's link then its menu; menus open with Enter, Space or ArrowDown and close with
Esc returning to the trigger; the Undo toast is reachable and announced. **Mock** none.

### TC-E-1324
**E2E** · **P1** · UC · covers NFR-207, FR-219.
**Pre** VCM-A, then a state per surface (`VCM_STATES` in `e2e/lib/states.ts`): Lanes with menus open (chain
and entry), New chain, Edit, merge step, Delete dialog, Add stocks dialog with a selected and a
highlighted row, empty chain, hidden-chains note, no-chains empty state, Graph header with menu,
stock form with rows (picker open, New badge, row errors), stock page card, import preview note, the
filter sheet with chain options. **Input** run axe (`wcag2a`, `wcag2aa`, `wcag21aa`) on each state
in **light and dark**, **English and Thai** (`switchInPlace`). **Expected** zero violations and
zero incompletes except the documented stage-text exclusions of the v1.1 walker; every dialog traps
focus and has a name; every control is named; no state depends on colour alone (position text,
Held text). A finding is reported by state, theme and language. **Mock** none.

### TC-E-1325
**E2E** · **P1** · EP · covers NFR-207, ux-design Accessibility Audit.
**Pre** VCM-A, `applyTheme` (waits for transitions), `contrast.ts` (composites tints over the real parent).
**Input** measure computed contrast in light and dark, English and Thai, for: the menu items (default,
highlighted, disabled), the Delete item's text and icon, the `[⋯]` and `[+]` icon buttons
(hover and focus ring), the add list (default, highlighted, selected rows, the Held badge, the
selected count, the disabled Add button), the `New` badge, the clamped description, the
More/Less link, the position text on the stock page, the Undo toast action. **Expected** text at
least 4.5:1, large text and icons at least 3:1, focus ring at least 3:1 against both its
surroundings; disabled controls are excluded as WCAG allows and are still distinguishable; a
failure is reported with the pair and returned to the owning web task (not pinned without the
owner's yes). **Mock** none.

### TC-E-1326
**E2E** · **P1** · EP · covers NFR-208, FR-205..FR-212.
**Pre** VCM-A at 360 x 740, then 320 and 768; touch emulation. **Input** run every action of the slice: New chain,
Edit, merge, Delete, Move, Add stocks (with 40 stocks), entry menu, the form's rows (picker, position,
remove, Add chain), stock page card, import preview note. **Expected** no horizontal scrolling on
`documentElement` or in any dialog; dialogs fit the screen (footer buttons visible, the list
scrolls inside the Add dialog with its max height `45dvh`); the card header keeps the title and
`[⋯]` on the first line with Add stocks and Stocks wrapping; form rows stack as in the wireframe
(picker full width, position and remove on the second line); every action target is at least 24 x 24
CSS px; text is not clipped in Thai; the Graph shows the lanes note at 360 and the actions still work.
**Mock** none.

### TC-E-1327
**E2E** · **P1** · EP · covers FR-219, NFR-207.
**Pre** VCM-A and VCM-F (Thai names, NFC and NFD chains), language Thai, then switched in place. **Input**
walk the screens, open the dialogs, `switchInPlace('th')` and back with a dialog and the Add list open;
read `englishLeaks`; look at the tone marks on menu items, badges and buttons. **Expected** no English
text leaks except the allowlist (names as typed, tickers, the product word); the open dialog keeps
selection and step; count lines and toasts are worded in Thai; tone marks are not clipped
(the `Badge` `:lang(th)` rule, menu items and buttons grow to content); NFC and NFD `น้ำมัน` are
**two chains** shown as typed (no normalisation); plurals follow the `_other` rule; no request on a
switch except the one `PATCH /settings` of i18n.
**Mock** none.

### TC-E-1328
**E2E** · **P1** · EG · covers NFR-206, NFR-205, FR-201.
**Pre** sentinel chain names and descriptions (`E2E-SENT-…`), the logs of both servers (`dev-server.log`
without the `[vite]` lines, the API log), `page.on('request')`, and storage. **Input** create, edit,
merge, add, move, delete, import with chain names and export; read the address bar, the requests,
the logs, `localStorage` and `sessionStorage`. **Expected** a chain's **name and description appear in no
log line**; the address holds ids only (never a name, except a name the user typed into the search box
as `q`, as before); no request goes to a third-party host; no chain text is stored in browser storage;
the Referer sent to the API does not put a name in the log. **Mock** none.

### TC-E-1329
**E2E** · **P2** · EG · covers FR-219, NFR-206, NFR-207.
**Pre** VCM-F chains, descriptions and a stock named `<b>bold</b>`. **Input** open `/chains`, Graph, the stock
form and page, `/concentration`, the filter sheet, the add list, every dialog and toast. **Expected** each
value is text (no element is created, no `alert(1)` ran, `window.__xss` is undefined), the 60-char word
and emoji wrap without horizontal scroll, `A&B/C?d=e#f%20+g` survives create, rename, merge,
the add list, the address (by id) and the export (`value_chains` cell); `İstanbul Oil` and `ISTANBUL
OIL` are the same chain only when the domain key says so (the proposed items in section 9). **Mock** none.

### TC-E-1330
**E2E** · **P1** · 2U · covers NFR-205, FR-201.
**Pre** users U (VCM-A) and V (VCM-B with a chain of the same name). Two browser contexts. **Input** as V open
`/chains?view=graph&chain=<U's chain id>`, `/stocks?valueChain=<U's id>`, `/chains` and the add list;
call the chain routes with V's token and U's ids through `apiAs`; as V create "AI & Semis"; as U read
`/chains`. **Expected** V never sees U's chains, stocks, counts or descriptions anywhere (not-in-view note for
the foreign id, empty results for the filter, none in the add list or the filter sheet); the
direct calls are 404 with the same body as a missing id; V's create works and U's data is
unchanged; after U's chain is deleted V's page is the same. **Mock** none.

### TC-E-1331
**E2E** · **P2** · EG · covers FR-215, NFR-203.
**Pre** VCM-A. **Input** (a) go offline (`context.setOffline`) and try Create, Add and Move; come back; (b) delete the
token's session (401) in the middle of an add; (c) `page.route` 500 on each write; (d) cut the connection
during a merge. **Expected** (a) dialogs stay open with the entered text and an alert, menu actions
raise a toast, nothing changes, and a retry after reconnecting works with one request; (b) the
api client refreshes once and retries (the add still succeeds once), or signs out and goes to
sign-in as v1.0 does, never a double add; (c) no half state on screen and the server state is as
before (API read-back); (d) the read-back shows either the whole merge or none of it.
**Mock** `page.route`, offline mode.

### TC-E-1332
**E2E** · **P1** · BVA · covers NFR-202, FR-204.
**Pre** VCM-D (200 stocks, 20 chains, 400 memberships), a real browser, 30 repetitions. **Input** change scope,
a filter and the search on `/chains` (Lanes and Graph) and `/concentration`, measuring from the
input to the changed DOM (`performance.now` in the page, as `vc-perf`); count requests. **Expected** the p95
of each is below **200 ms** and the figures are logged; **zero** requests; one action (add stocks) re-reads
once; the Graph redraws within the v1.1 NFR-101 bound for the selected chain. A wall-clock measurement
like `vc-perf.spec.ts`; run serially. **Mock** none.

### TC-E-1333
**E2E** · **P1** · BVA · covers NFR-201, NFR-202.
**Pre** VCM-C seeded by `apiAs` (200 chains, 500 stocks, 2,000 memberships), real stack. **Input** through the UI:
create a chain (at 199), edit, move, delete, add 200 stocks, move a stock, remove a stock, merge two
chains of 200 each, 10 repetitions each, timing from click to the toast. **Expected** each completes
within **500 ms plus the re-read** budget measured in the browser, with the figures logged (the API
p95 below 500 ms is TC-A-1350; this case proves the user-visible path with 200 chains on the page and
that the page stays responsive: the long task count stays within the v1.1 figure). **Mock** none.

### TC-E-1334
**E2E** · **P2** · UC · covers FR-211, FR-213, FR-215.
**Pre** VCM-A, desktop and 700 px. **Input** open Graph, use the header's Add stocks, Edit, Move up, Move down,
Delete (with Undo); follow the stock page's chain link at 1024 and at 700 px; read the canvas after
each change. **Expected** the canvas redraws from the re-read, the chain stays selected by id, or
the merge target or the next chain is selected as in TC-C-1324; nodes remain links (Enter opens the
stock page, Back returns with the chain kept); the stock page's link opens the Graph for that chain
and falls back to Lanes **below 768 px** with the note, `chain` kept in the address; no per-node
menu exists; the React Flow chunk is loaded once. **Mock** none.

### TC-E-1335
**E2E** · **P2** · EP · covers FR-204, NFR-207.
**Pre** a chain with a 3-line and a 10-line description (and 500 code points). **Input** read the card at 1024
and 360; press More and Less. **Expected** the 3-line text shows no toggle; the long one is clamped to 3
lines (`scrollHeight` > `clientHeight`) and More expands to the full text, Less collapses and focus
stays on the toggle; `aria-expanded` is correct; line breaks are kept; the contrast of the text
(muted on card) meets 4.5:1 in light and dark. **Mock** none.

### TC-E-1336
**E2E** · **P2** · EP · covers FR-215.
**Pre** (a) a user with stocks and no chains; (b) chains and no stocks; (c) filters hiding all; (d) a
brand-new account. **Input** open `/chains` in each state; use the empty state's actions. **Expected** the
states of FR-215 as in TC-C-1305 in a real browser; `New chain` in (a) opens the dialog and, after
creating, the card appears and the empty state is replaced; the link `Show the N stocks with no
chain` opens `/stocks` filtered by Not set; in (b) `Add stocks` is disabled and the Add stock and
Import links work; in (c) Clear all restores the chains. **Mock** none.

### TC-E-1337
**E2E** · **P2** · ST · covers FR-204, FR-211, NFR-202.
**Pre** VCM-A. **Input** run create, move and add in Lanes, then Back, Forward and reload at each step; use
the browser's Back after a filter change. **Expected** actions add **no** history entry; query changes
use `replace`, so Back leaves `/chains`; reload shows the same saved state; the stale address
`chain=<id of a deleted chain>` gives the not-in-view note and the first chain; the page after
Undo shows the chain again at its place with the same id. **Mock** none.

### TC-E-1338
**E2E** · **P3** · EP · covers NFR-207, NFR-208.
**Pre** VCM-A, `prefers-reduced-motion: reduce`, dark and light. **Input** open every dialog and menu, press an
action with a spinner, move a chain, switch to Graph. **Expected** no animation runs (spinners static,
canvas animations 0 ms, dialogs and toasts without transitions per the shared rule); layout and
focus are identical; the live status announces a move once per action; the screenshot of the dark
theme of each state has no unreadable text (axe in TC-E-1324 carries the measurement).
**Mock** none.

### TC-E-1339
**E2E** · **P1** · UC · covers FR-203, FR-204, NFR-204, UC-201.
**Pre** a user whose data was created **before** the upgrade: the E2E database is migrated to the version
before `*_managed_chains.sql`, a user with a seeded `value_chain` set (VCM-M's X shape) and the app
screenshots/figures recorded through the old build's API (`GET /stocks`), then the two migrations
are applied by `supabase db push` in the same run. **Input** sign in and open `/chains`, `/concentration`
and a stock page. **Expected** the chains, lanes, counts, values and shares the investor saw **before**
are unchanged (compared with the recorded figures); the chains appear in the v1.0 order; no stock lost
its chain; every converted chain can be edited, moved and deleted; the stock form shows the old chain
and position as one row. If the harness cannot migrate in place, the case is run as the script TC-A-1300 plus
a seeded E2E equivalent and the gap is reported (section 9, item 18). **Mock** none.

## 7. Traceability

TC-U ids come from the task contracts in [dev-plan.md](dev-plan.md).

| Requirement | Cases |
|---|---|
| FR-201 chains: name, description, order, unique key, limit 200 | TC-U-1300..1303, 1310, 1313, 1320, 1321; TC-A-1305..1311, 1321, 1326..1329, 1348, 1352; TC-C-1300, 1307; TC-E-1300, 1301 |
| FR-202 memberships, position, 20 per stock, cascade | TC-U-1304, 1311, 1314, 1328, 1329, 1341; TC-A-1305, 1317, 1320..1323, 1328, 1331; TC-C-1306, 1331; TC-E-1312..1314 |
| FR-203 one-time conversion | TC-U-1315..1317, 1400; TC-A-1300..1304; TC-C-1345; TC-E-1320, 1339 |
| FR-204 saved order, empty chains, hidden-chains note, figures per chain | TC-U-1370, 1371; TC-A-1310, 1325; TC-C-1301..1306, 1323, 1326, 1329, 1344, 1345; TC-E-1304, 1320, 1332, 1335..1337 |
| FR-205 create a chain | TC-U-1372, 1373; TC-A-1306..1309; TC-C-1300, 1305, 1307, 1308, 1330; TC-E-1300, 1301, 1322, 1323, 1336 |
| FR-206 edit, rename, merge | TC-U-1308, 1322, 1323, 1374; TC-A-1311, 1312, 1330, 1334, 1351; TC-C-1309..1311, 1324, 1346; TC-E-1302, 1303, 1311 |
| FR-207 order chains | TC-U-1312, 1324, 1375; TC-A-1313, 1332; TC-C-1303, 1312, 1330; TC-E-1304 |
| FR-208 delete chain with Undo | TC-U-1314, 1325, 1326, 1376; TC-A-1314, 1315, 1331, 1335; TC-C-1313, 1314, 1330, 1346; TC-E-1305, 1306, 1310 |
| FR-209 add stocks | TC-U-1303, 1327, 1328, 1380..1383, 1386; TC-A-1316..1318, 1338; TC-C-1315..1319, 1322, 1330; TC-E-1307, 1308, 1310 |
| FR-210 move or remove a stock | TC-U-1329, 1384, 1385; TC-A-1319, 1320; TC-C-1320..1322, 1330, 1346; TC-E-1309, 1322, 1323 |
| FR-211 Graph actions and selection by id | TC-U-1377; TC-C-1323..1325, 1330; TC-E-1302, 1307, 1319, 1334, 1337 |
| FR-212 stock form Value chains section | TC-U-1304, 1330, 1341, 1342, 1390..1394; TC-A-1322, 1323, 1333, 1336; TC-C-1331..1334; TC-E-1312, 1313, 1323 |
| FR-213 stock page card | TC-U-1395; TC-C-1335; TC-E-1312, 1314, 1334 |
| FR-214 import | TC-U-1305..1307, 1346, 1350..1355, 1396; TC-A-1337, 1339..1344, 1347; TC-C-1336; TC-E-1315..1317 |
| FR-215 states and failures | TC-U-1373, 1386, 1394; TC-A-1334..1338; TC-C-1304, 1305, 1308, 1311, 1314, 1318, 1319, 1321, 1334, 1336, 1346; TC-E-1306, 1310, 1331, 1336 |
| FR-216 export, BackupV3 | TC-U-1309, 1352, 1356, 1402; TC-A-1345..1347, 1352; TC-E-1317 |
| FR-217 lenses and filters by chain | TC-U-1360..1362, 1364, 1365; TC-C-1328, 1329; TC-E-1318, 1320, 1321 |
| FR-218 addresses by id, old addresses | TC-U-1363, 1377; TC-C-1324, 1327, 1328; TC-E-1318, 1334, 1337 |
| FR-219 English and Thai | TC-U-1365; TC-C-1337..1339, 1343; TC-E-1324, 1327, 1329 |
| NFR-201 performance of chain operations | TC-A-1350, 1351; TC-E-1333 |
| NFR-202 no request, regroup under 200 ms | TC-C-1326, 1344; TC-E-1319, 1332, 1337 |
| NFR-203 integrity, atomicity, concurrency | TC-U-1312, 1331; TC-A-1303, 1308, 1309, 1321, 1329..1338, 1347; TC-C-1308, 1324, 1334; TC-E-1300, 1303, 1310, 1311, 1313, 1331 |
| NFR-204 migration | TC-U-1315..1317, 1400; TC-A-1300..1304; TC-E-1339 |
| NFR-205 security, isolation | TC-U-1311, 1314; TC-A-1305, 1306, 1310, 1317, 1326..1328, 1352; TC-E-1328, 1330 |
| NFR-206 privacy | TC-A-1348, 1349; TC-C-1340, 1343; TC-E-1328, 1329 |
| NFR-207 accessibility, focus, keyboard | TC-C-1300, 1301, 1312, 1315, 1330, 1331, 1342; TC-E-1322..1325, 1327, 1335, 1338 |
| NFR-208 usability on 360 px | TC-C-1315, 1317, 1325, 1342; TC-E-1308, 1326, 1338 |

## 8. Coverage matrix

| Concern | Technique | Where |
|---|---|---|
| Conversion on populated data (titles, order, positions, figures, no orphan) | EP, DT, EG | TC-A-1300..1304, TC-E-1339 |
| Isolation of every route and composite keys | 2U | TC-A-1326..1328, TC-E-1330, TC-U-1311 |
| Limits 200 / 20 / 500 / 200 per add, at the boundary | BVA | TC-A-1309, 1317, 1323, 1341; TC-C-1307, 1317; TC-E-1301, 1308, 1313 |
| Races (parallel creates, stale merge, add vs delete) | RC | TC-A-1329..1333, TC-E-1310, 1311 |
| Atomicity (merge, delete, stock save, import, add) | EG with fault seams | TC-A-1334..1338 |
| Undo (delete, add, remove) and its failures | ST, DT | TC-C-1314, 1319, 1321; TC-E-1305, 1306, 1309 |
| Prototype CSV and the round trip | UC | TC-A-1339, 1347; TC-E-1315..1317 |
| Old addresses | DT | TC-C-1327; TC-E-1318 |
| No-request rule | DT | TC-C-1326; TC-E-1319 |
| Focus after every action | DT | TC-C-1330; TC-E-1322, 1323 |
| Thai and English, no leaks | EP | TC-C-1337..1339; TC-E-1327 |
| Log privacy | EG | TC-A-1348, 1349; TC-E-1328 |
| axe and contrast, light and dark | EP | TC-E-1324, 1325 |
| 360 px and keyboard only | EP | TC-E-1323, 1326 |
| Performance NFR-201 and NFR-202 | BVA | TC-A-1350, 1351; TC-C-1344; TC-E-1332, 1333 |
| Regression of v1.0 and v1.1 figures | EP | TC-C-1345; the reused v1.0 and v1.1 suites |

Counts of this document: `TC-A` 53, `TC-C` 47, `TC-E` 40, plus the 75 `TC-U` of the tasks (215
cases in all).

## 9. Gaps, ambiguities and decisions for the owner

Items marked **(proposed)** above rest on the following guesses. T-012 automates the proposed value
and reports back if the implementation differs; none changes a requirement.

1. **SQL `lower()` against `toLocaleLowerCase('en')`** for names outside ASCII, Latin-1 and Thai
   (Greek final sigma, dotted `İ`, `ǅ`). The design promises equal keys only for the first three.
   TC-A-1302 reports each difference as a finding; a difference could let a converted chain and
   a new chain of the "same" name coexist. The owner may accept it or ask for a key fix-up in the
   second migration.
2. The `view` parameter rules of v1.1 (`view=lanes`, repeated values) are unchanged; only the `chain` and filter values are new.
3. Whether a **case-only or identical** PATCH moves `updated_at` (TC-A-1311, item 5): proposed that an
   identical request changes nothing.
4. At 200 chains, which error wins for a **taken name**: proposed `chain_exists` before `chain_limit`.
5. An **identical** `PATCH` answers 200 without writing.
6. A **restore snapshot or remove list with another user's stock ids**: proposed that unknown stocks
   are skipped on restore (counted in `skipped`) and ignored on remove, and that nothing of the
   other user is ever touched; an add with a foreign stock is 404.
7. **Remove of non-members** is idempotent (`removed` counts the real removals).
8. **Empty pairs** in a `value_chains` cell (`A;;B`) are ignored, not an error.
9. A **CSV does not carry chain descriptions or ids**, so a round trip restores names, order of first
   appearance and memberships, not descriptions (the JSON backup has them; restore is out of
   scope).
10. **Move up or down past a hidden chain** swaps with the next saved neighbour, hidden or not.
11. Focus after **deleting the last chain**: previous chain's heading (the design says "next chain,
    or the page heading when none is left"); the Undo failure for a **network error** is a
    `toast.error` that the investor can retry from the page (no second Undo).
12. The Integrated and No position `[+]` buttons exist only where those areas are drawn; reaching
    them through the **position select** of Add stocks is the way when they are not.
13. An **old name or key** in `valueChain=` is read with no note and no rewrite; only an unknown
    or bare-position value gets a note (design ADR-207, OQ-208).
14. The filter sheet **lists chains with no stock** with a count of 0 (the investor's chain list is
    the source of options).
15. Value chain lens **group order** is size first like the other lenses, the saved chain order breaks
    ties; the lens `order` only orders the filter options.
16. Reordering rows in the stock form **does not change the set**, so it sends no `chains`.
17. The entry chunk **budget** is the pre-slice gzip size plus a margin that T-012 sets from the
    measured figure; the owner may tighten it.
18. TC-E-1339 needs an in-place migration inside the E2E run; if the harness cannot do it, TC-A-1300
    carries the proof and the E2E variant is dropped with a note in the test report.
19. **Findings carried**: the known v1.0 and v1.1 findings (F-1, F-2, F-5, F-9 of v1.1; F-4 tinted
    destructive in light mode of Stock Lists) apply here; the Delete menu item is designed to avoid
    F-4 and TC-E-1325 measures it. No new finding is pinned without the owner's agreement.
