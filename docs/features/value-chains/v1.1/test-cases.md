---
version: 1.1
status: draft
date: 2026-11-29
requires: requirements.md, design.md, ux-design.md, dev-plan.md
task: T-006
---

# Test Cases: Value Chains, Graph view

Test design for [requirements.md](requirements.md), [design.md](design.md) and
[ux-design.md](ux-design.md). It keeps the 43 `TC-U-1100..1142` cases already written into tasks
T-001 to T-005 of [dev-plan.md](dev-plan.md) (same ids, none renumbered or redefined; section 3
indexes them) and adds three series in the 1100 range: `TC-A-1100..1104` (API, contract and
privacy), `TC-C-1100..1146` (web component, static and build) and `TC-E-1100..1130` (end to end).
`software-tester-automation` (T-007) turns every case into a test whose title starts with its id.
Component cases go in `features/chains/chains-graph-cases-*.test.tsx`, E2E cases in
`e2e/vcg-*.spec.ts`.

**ID scheme.** Value Chains v1.0 owns 900..944 (`TC-U`, `TC-A`, `TC-C`, `TC-E`), i18n owns 10xx.
This slice uses 11xx: `TC-U-1100..1142` (in the tasks), and the new `TC-A`, `TC-C`, `TC-E`
numbered from 1100 inside their own series, so no id collides.

## 0. Inputs, assumptions and conventions

| Source | Used for |
|---|---|
| requirements.md | FR-101..FR-113, NFR-101..NFR-105, UC-101..UC-103, OQ-101..OQ-105 (all resolved) |
| design.md | `readChainsView`, `selectChain`, `chainGraphSearch`, `buildChainGraph` and its constants, ADR-101..109, testing approach |
| ux-design.md | exact copy, wireframes, Tab order, focus rules, contrast points left to E2E, responsive rules |
| dev-plan.md T-001..T-005 | the 43 `TC-U-11xx` cases (extended, not duplicated) |
| v1.0 test-cases.md | house format, datasets VC-A and VC-C, fixtures (`vcA`, `apiOf`, `serverApi`, `StubApi`, `apiAs`, `trackPointer`, `contrast.ts`, `VC_STATES`) |

Levels: **Unit** (pure functions, in the task contracts), **API** (`app.inject` or script level),
**Component** (Testing Library in jsdom with the React Flow shims of T-001), **Static** (source
scan), **Build** (`vite build` into a temporary folder), **E2E** (Playwright, real web and API on
local Supabase, admin-created users). Priority: P1 smoke, P2 regression, P3 edge. Technique: EP,
BVA, DT (decision table), ST (state transition), EG (error guessing), UC (use case), 2U (two
users). Where the three documents are silent the expected value is marked **(proposed)** and
listed in section 9.

**Case anatomy.** Level, Priority, Technique, covers, **Pre** (preconditions), **Input**,
**Expected** (expected output), **Mock needed**.

**Behaviour the cases rely on** (from the three documents and the v1.0 code):

- Address: `view` is `graph` or absent; `chain` is a `chainKey`, URL-encoded. All writes use
  `replace`, so Back leaves `/chains` rather than stepping through picks. Bad parts are noted and
  the address is not rewritten. A query-only change sends no request.
- The first chain in the list is the default, nothing is written for it, and a pick of the first
  chain removes `chain` (`chainGraphSearch`).
- `groupChains` is the only source of counts, values and shares. Lane order inside a stage is the
  order `ChainAreaGroup.stocks` already has (held by value, held unvalued, rest, each by ticker).
- Stage group size: width 256, gap 96, height `12 + 88 + n x 64 + (n - 1) x 8 + 12` (an empty stage
  is 176). One stage is 960 px wide for all three plus two gaps. `minZoom 0.2`, `maxZoom 1.5`,
  `fitView` padding 0.15.
- Stock nodes are `Link`s (`/stocks/:id`); React Flow's own node focus, selection and drag are off.
- jsdom has no layout, so component cases check DOM, classes, props and spy arguments; E2E checks
  pixels, transforms and focus position.

**Test data sets.**

| Set | Content |
|---|---|
| VC-A | As in v1.0 section 0 (rate `36.500000`; chains "AI & Semis" 6 stocks, 4 held, ฿175,200.00, and "Oil & Gas" 3 stocks, 2 held, ฿100,000.00 with a left-out line; AAPL, KO, JNJ with no chain). Key figures: Upstream 2 · 1 held · ฿62,050.00 · 35.4%; Midstream 2 · 2 held · ฿58,400.00 · 33.3%; Downstream 1 · 1 held · ฿54,750.00 · 31.3%; Integrated INTC none held; Oil & Gas Upstream PTTEP ฿100,000.00 · 100.0%, Midstream PTT held unvalued, Downstream empty, No position BCP. Chain order AI & Semis then Oil & Gas. |
| VC-C | As in v1.0: 200 stocks in 20 chains of 10 ("Chain 01".."Chain 20"), 100 held. |
| VCG-D | Layout edges, one user: chain "Wide" with Upstream W1, Midstream none, Downstream none, Integrated I1..I7 (I1 held 500.00 THB, I2 held 900.00 THB, I3 held unvalued, I4..I7 not held), No position N1 (held, 80000.00 THB), N2; chain "Unplaced" with two stocks at position `None` and no staged stock; chain "Solo" with one Downstream stock; chain "Gone" used only in an address. |
| VCG-E | Chain "Big Chain" with 60 stocks in Midstream (B01..B60, B01..B20 held THB), one stock in Upstream and none in Downstream; 12 more small chains so the list scrolls (can be VC-C). |
| VCG-F | Names and URL safety: chains "น้ำมัน" (Thai), "น้ำมัน" typed in NFD (a second chain), `<img src=x onerror=alert(1)>`, `A&B/C?d=e#f%20+g`, 60 x "😀", one 60-character word without spaces, "İstanbul Oil"; stock "Wide Name" with name "The Very Long Company Name Public Company Limited (Thailand)"; a stock whose name is `<b>bold</b>`. |
| VCG-G | Rate boundary data of v1.0 TC-C-903: THB held 3 x 0.1 (`0.30`); THB held 9007199254740993 x 1; USD held 1 x 0.01 at rate `36.123456` (`0.36`); two lanes at 1/16 and 15/16 (6.25 and 93.75, shown 6.3 and 93.8); and the same chain set with no rate saved. |
| Users | U, V (two users, v1.0 VC-B names "Banks", "Oil", "Finance") for isolation. |

## 1. SUT definition

**System under test.** The Graph view of `/chains`: the address parameters `view` and `chain`
(`readChainsView`, `selectChain`, `chainGraphSearch`), the pure layout `buildChainGraph`, the lazy
`ChainGraph` canvas (`@xyflow/react` 12.12.1, stage and stock nodes, controls, attribution, theme
CSS), the chain list, the chain header with Stocks and Rename, the view switch, and the fallbacks
(phone, load failure, not in view, empty). The v1.0 data, API and domain are reused unchanged.

| Part | Inputs | Outputs | Boundaries and invariants |
|---|---|---|---|
| `readChainsView` / `selectChain` / `chainGraphSearch` | address, chains in view | `view`, selected chain, notes, next address | `graph` only value written; absent chain is the first; unknown chain is the first plus a note and the address stays; first chain's key is never written; keys URL-encoded |
| View switch | click, keys | address (`replace`) | single toggle never empty; keeps scope, `q`, filters, `chain`; no request |
| Chain list | chains in view, selected key | links (`replace`), current marker | same chains, titles, order as Lanes; counts in view; current marked by shape and `aria-current` |
| `buildChainGraph` | one `Chain`, `stocksById` | nodes, edges, bounds | three stages always, equal heights, Integrated and No position only when used, three columns, two edges, no re-sort, no recompute of figures |
| `ChainGraph` | chain, stocks, title | canvas | read-only; `fitView` on mount and chain change; pan-on-focus; reduced motion; themed; attribution kept; no network request |
| Chain header | selected chain | title, Stocks, Rename, totals, left-out | same pieces as a Lanes card; rename keeps the chain selected |
| Fallbacks | width, import result, data | notes, alert, empty cards | below 768 px Lanes plus note, `view=graph` kept; import failure local; empty states keep the switch |
| Page-level parts | scope, `q`, filters | toolbar, notes, links | same as v1.0 in the Graph view |

## 2. Business flow map

- **Happy path (UC-101, UC-102, UC-103).** Open `/chains`, press Graph, the first chain is drawn
  fitted; pick another chain in the list; Tab to a stock and press Enter to open its page; Back.
- **Alternative flows.** Open a bookmarked `?view=graph&chain=...`; change scope, search and
  filters with a chain drawn; rename or merge the chain from the graph header; press Lanes and
  back to Graph; zoom, pan and fit; follow Stocks, See concentration, Show them and Set position.
- **Exception flows.** Bad `view`; unknown `chain`; chain hidden by a filter; chain renamed in
  another tab; rename 404, 409 and 5xx; graph chunk fails to load; phone width with `view=graph`;
  no stocks, no chain names, filters that match nothing; no rate saved; held stock with unknown
  amounts; another user's chain name in the address.
- **Edge cases.** Chains with only No position stocks; a stage with 60 stocks; Integrated with 7
  stocks (three columns); 200 stocks in 20 chains; names with markup, `&`, `#`, `%`, Thai,
  emoji; reduced motion; dark theme; resize across 767/768 px; keyboard only; long stock names.

## 3. Existing coverage (TC-U-11xx in dev-plan.md, kept as written)

| Task | Ids | What they cover |
|---|---|---|
| T-001 foundation | TC-U-1100..1103 | React Flow draws in jsdom, Radix poppers still work, the import fence, no network call in the graph folder |
| T-002 address | TC-U-1104..1111 | `readChainsView` view and chain, `selectChain` (first, keyed, not in view, none), `chainGraphSearch` |
| T-003 model | TC-U-1112..1121 | stage placement and heights, empty stage, child nodes, parent-first order, Integrated and No position, three columns, two edges, node data, missing stock, 200-stock speed |
| T-004 canvas | TC-U-1122..1130 | headings and links, label and description, read-only, navigation, Set position, controls, refit on a new chain, reduced motion, Held and exact value |
| T-005 page | TC-U-1131..1142 | switch without a request, chain list, not-in-view note, bad view, filter keeps chain, phone, load failure and recovery, rename and merge, empty states |

Also reused unchanged: every v1.0 `/chains` test (`TC-U-9xx`, `TC-C-9xx`, `TC-E-9xx`) must stay
green, since the Lanes view is only given a switch (TC-C-1145).

The cases below do not repeat those. They add address and history matrices, figure equality
between views, ordering, keyboard and focus, theming, motion, the lazy chunk, privacy, timing and
real-browser checks.

## 4. API, contract and privacy cases (TC-A-11xx)

The slice has no API change, so these prove nothing moved. They use `buildTestApp`/`appFor` from
`apps/api/test/db.ts` with their own random user ids, or run as script-level checks.

### TC-A-1100
**API** · **P1** · EP · covers Constraints (no API change), NFR-104.
**Pre** app built with the OpenAPI plugin. **Input** `GET /openapi.json`; list files under
`apps/api/src/modules/chains/` and `src/db/schema/`. **Expected** the path set equals the v1.0 set
(`/chains/rename` is the only `/chains*` path, `post` only, `bearerAuth`); its request body is
still strict `from`, `to`, optional `merge`; no path mentions graph, view or chain list; no new
module file. **Mock** none.

### TC-A-1101
**API** · **P1** · EP · covers NFR-104, FR-104, FR-106.
**Pre** VC-A seeded for user U. **Input** `GET /stocks`, `GET /lists`, `GET /settings`. **Expected**
the stock payload already carries every field the graph reads: `id`, `ticker`, `name`, `market`,
`valueChain`, `valueChainPosition`, `holding` (`shares`, `averageCost`, `costCurrency` as decimal
strings), `createdAt`; settings carry `usdThbRate`; no field was added and no request other than
these three is needed to draw a chain (cross-checked with TC-E-1104). **Mock** none.

### TC-A-1102
**API** · **P1** · EG · covers FR-110, NFR-105.
**Pre** VC-A. **Input** `POST /chains/rename` with the exact body the graph header sends
`{ from: "ai & semis", to: "AI & Semis" }`; then with `intent: "rename-chain"` added; then with
`total` added. **Expected** the first is 200 `{ name, changed, merged }` as in v1.0 (TC-A-902); the
other two are 400 `validation_failed` with the extra key as the path, so the web must not forward
`intent` or `total` (the component case TC-C-1132 asserts the body keys). **Mock** none.

### TC-A-1103
**Script/Static** · **P2** · EG · covers Constraints, ADR-101.
**Pre** the slice's commits on `main`. **Input** `git diff --stat <commit before T-001>..HEAD --
apps/api packages/domain supabase`; the schema drift test; list `supabase/migrations/*`.
**Expected** no file changed under those paths; the newest migration is still the i18n language
one (`*_user_language.sql`); the drift test passes unchanged. **Mock** none.

### TC-A-1104
**API** · **P3** · EG · covers NFR-105 (privacy), UC-102.
**Pre** VC-A; the API logger as built (`lib/logger.ts` serialises request headers, redacting only
`authorization` and `cookie`). **Input** `GET /stocks` with the header `Referer:
http://localhost:5173/chains?view=graph&chain=ai%20%26%20semis&q=nvda` (the browser sends the full
page address on same-origin `/api` calls); read the log line. **Expected** the address of the page
is not written to the log, or the finding is recorded: today the `referer` header is logged in
full, so the chain name, search text and filters in the address reach the log (proposed finding,
section 9, item 10). Pinned with `it.fails` and a finding id if confirmed. **Mock** quiet
`logStream` capture.

## 5. Component, static and build cases (TC-C-11xx)

Vitest and Testing Library with `renderApp(path, stubApi)`, `StubApi`, `makeStock`, `makeList`,
the v1.0 `cases-helpers.tsx` (`vcA`, `apiOf`, `serverApi`) and the T-001 React Flow shims. Page
cases that do not need the canvas mock `./graph/chain-graph` with a stub that lists the stock
links (as the T-005 notes say); cases that name the canvas render the real component. Timing cases
are serial.

### Address and history

### TC-C-1100
**Component** · **P1** · EP · covers FR-101.
**Pre** VC-A, desktop width (matchMedia says 1024). **Input** render `/chains`. **Expected** a
group named "View" (labelled by the "View" text) with two buttons `Lanes` and `Graph`, each with an
`aria-hidden` icon and its text; Lanes has `aria-pressed="true"`; the page is the v1.0 Lanes view;
arrow keys move focus between the two items (one Tab stop); pressing Graph writes only `view=graph`
and keeps focus on the Graph item; pressing Lanes removes `view`. **Mock** `StubApi`.

### TC-C-1101
**Component** · **P1** · DT · covers FR-101, OQ-101.
**Pre** VC-A. **Input** open `/chains` with each address: (1) none; (2) `view=graph`; (3) `view=GRAPH`;
(4) `view=graph%20` (trailing space); (5) `view=tree`; (6) `view=`; (7) `view=lanes`; (8)
`view=graph&view=lanes`; (9) `view=graph&view=tree`; (10) `view=%00`. **Expected** (1) Lanes, no
note; (2) Graph, no note; (3) to (6) Lanes with exactly one note `Unknown view "<value>", showing
lanes.` and the address untouched; (7) Lanes with no note and the address untouched (proposed,
section 9, item 2); (8) and (9) follow the first value (proposed, item 2) with a note only for a
bad first value; (10) Lanes with a note whose text shows the value as text, never as markup. The
value inside the note never contains markup. **Mock** `StubApi`.

### TC-C-1102
**Component** · **P1** · DT · covers FR-103, OQ-101.
**Pre** VC-A in `view=graph`. **Input** open with each `chain`: (1) absent; (2) `chain=ai%20%26%20semis`;
(3) `chain=oil%20%26%20gas`; (4) `chain=AI%20%26%20SEMIS`; (5) `chain=%20oil%20%26%20gas%20`; (6) `chain=AI%20%26%20Semis`
(the title, not the key); (7) `chain=`; (8) `chain=gone`; (9) `chain=oil%20%26%20gas&chain=ev`; (10)
`chain=ai%20%26%20semis` where the string is the encoded `ai &  semis` (two inner spaces).
**Expected** (1) first chain, no note; (2) first chain, no note, address untouched; (3) Oil & Gas;
(4), (5) and (6) select the chain whose `chainKey` equals `chainKey(value)` (the key is folded the
same way before it is compared, proposed, item 3); (7) first chain with no note (an empty key never
matches, proposed); (8) first chain plus the status note "The chosen chain is not in this view.
Showing AI & Semis." and the address untouched; (9) the first value is used; (10) not in view
(inner spaces are kept by `chainKey`), so the note shows. The selection never throws. **Mock**
`StubApi`.

### TC-C-1103
**Component** · **P1** · ST · covers FR-103, FR-101, OQ-101.
**Pre** VC-A, `/chains?view=graph&chain=gone`. **Input** (a) read the note; (b) click "Oil & Gas";
(c) click "AI & Semis" (the first chain); (d) reopen `?view=graph&chain=gone` and click "AI &
Semis" directly. **Expected** (a) the note shows and the address is unchanged; (b) the address is
`view=graph&chain=oil%20%26%20gas` and the note is gone; (c) `chain` is removed (first chain, so
nothing is written), the address is `view=graph`; (d) the same, and the note disappears because
the address no longer names a missing chain. The state machine never leaves a note with a
matching `chain`. **Mock** `StubApi`.

### TC-C-1104
**Component** · **P1** · ST · covers FR-103, FR-111.
**Pre** VC-A, `/chains?view=graph&chain=oil%20%26%20gas&scope=all`. **Input** (1) filter Market TH
(Oil & Gas stays); (2) set scope to "Core" (PTTEP is in Core, so Oil & Gas stays, ASML and TSM
too); (3) search "nvda" (Oil & Gas leaves view); (4) clear the search; (5) filter Market US (Oil &
Gas leaves); (6) Clear all. **Expected** (1) and (2) `view`, `chain`, `scope`, `market` all kept,
Oil & Gas current, canvas "Graph of Oil & Gas"; (3) the first remaining chain is drawn with the
status note naming it, and the address still holds `chain=oil%20%26%20gas`; (4) Oil & Gas is drawn
again with no pick and no note (the address never lost it); (5) as (3); (6) as (4). Requests after
load: 0. **Mock** `StubApi` request log.

### TC-C-1105
**Component** · **P2** · EP · covers FR-101, FR-103.
**Pre** VC-A. **Input** open `/chains?chain=oil%20%26%20gas` (no `view`); press Graph; press Lanes;
press Graph. **Expected** Lanes ignores `chain` and keeps it in the address; Graph shows Oil & Gas
(the kept `chain`); Lanes removes `view` and keeps `chain`; Graph again shows Oil & Gas. **Mock**
`StubApi`.

### TC-C-1106
**Component** · **P1** · ST · covers FR-101, FR-103, UC-102.
**Pre** `createMemoryRouter` with entries `/stocks` then `/chains` (a push). **Input** press Graph,
click "Oil & Gas", click "AI & Semis", press Lanes, press Graph; then `router.navigate(-1)`, then
`router.navigate(1)`. **Expected** every write replaced the entry (`history.length` unchanged by
the writes); after Back the location is `/stocks`; after Forward it is `/chains?view=graph` (the
last replaced address, not an earlier pick). No pick or switch added a history entry. **Mock**
`createMemoryRouter`.

### TC-C-1107
**Component** · **P2** · EG · covers FR-103.
**Pre** VCG-F chains. **Input** click each chain in the list; then reload the router at the written
address. **Expected** for `A&B/C?d=e#f%20+g` the address carries the key fully encoded (`%26`, `%2F`,
`%3F`, `%3D`, `%23`, `%25`, `%2B`) and not split into other parameters; Thai and 60 x emoji
round-trip; reading the address back selects the same chain; the NFD "น้ำมัน" and the NFC one are
two list entries and two keys (as `chainKey` keeps them distinct); no other parameter appears.
**Mock** `StubApi`.

### Chain list

### TC-C-1108
**Component** · **P1** · EP · covers FR-102.
**Pre** VC-A in `view=graph`. **Input** read nav "Chains". **Expected** two links in the order AI &
Semis then Oil & Gas; the first reads "AI & Semis" and "6 stocks · 4 held", the second "Oil & Gas"
and "3 stocks · 2 held"; each link has an `href` of the `/chains` address with `view=graph` and the
`chain` of that entry (the first has none); no value in THB is shown (OQ-105); a one-stock chain
reads "1 stock · none held". **Mock** none.

### TC-C-1109
**Component** · **P1** · EP · covers FR-102, NFR-103.
**Pre** VC-A. **Input** read `aria-current` and the marker on each link, then pick the other.
**Expected** exactly one link has `aria-current="true"` and it also has the chevron icon
(`aria-hidden`) and the `border-foreground` left bar class and `bg-accent`; the other has none of
these; the marker moves on a pick; the count line of the current item uses `text-foreground`;
colour is never the only difference (the chevron and `aria-current` are asserted). **Mock** none.

### TC-C-1110
**Component** · **P1** · EP · covers FR-102, FR-007 (reuse).
**Pre** VC-A. **Input** apply scope Held, filter Market TH, search "pt". **Expected** the list
shows only the chains with stocks in view and the counts are the stocks in view and held in view
(Held stocks (18 of VC-A) gives AI & Semis "4 stocks · 4 held" and Oil & Gas "2 stocks · 2 held";
Market TH gives Oil & Gas "3 stocks · 2 held" only); a chain with no stock in view is not listed.
**Mock** none.

### TC-C-1111
**Component** · **P1** · EP · covers FR-102 (order equals Lanes), NFR-104.
**Pre** a data set with chains of sizes 10, 10, 10, 4, 4, 1 named "b", "B", "a", "Z", "ก", "Chain" (ties
to be ordered by the v1.0 rule). **Input** read the Lanes headings and the Graph list titles.
**Expected** the two orders and titles are identical (same title spelling per chain, including
"also spelled"); sizes descending first, then the v1.0 name rule. **Mock** none.

### TC-C-1112
**Component** · **P2** · EP · covers FR-102, FR-103, UC-102.
**Pre** VC-C (20 chains) in `view=graph&chain=chain%2017`. **Input** render; click a chain;
spy `Element.prototype.scrollIntoView`. **Expected** on mount `scrollIntoView` is called on the
current item with `{ block: 'nearest' }` and no `behavior: 'smooth'`; on a pick it is called for the
new current item; focus stays on the link the investor picked (not moved to the canvas or heading);
each link is a real `<a>` (Ctrl-click and middle click are not intercepted: the click handler
ignores modified clicks, proposed). **Mock** `scrollIntoView` spy.

### Figures, nodes and stages

### TC-C-1113
**Component** · **P1** · EP · covers NFR-104, FR-104, FR-106.
**Pre** VC-A, real `ChainGraph`. **Input** for each chain read every stage header and stock node
text in Graph; read the same figures from the Lanes cards. **Expected** for both chains and every
stage (Upstream, Midstream, Downstream, Integrated, No position) the counts line is identical to
Lanes ("2 stocks · 1 held · ฿62,050.00 · 35.4%", "2 stocks · 2 held · ฿58,400.00 · 33.3%", "1
stock · 1 held · ฿54,750.00 · 31.3%", "1 stock · none held"), every stock's value text is
identical (ASML ฿62,050.00, TSM ฿36,500.00, NVDA ฿21,900.00, MSFT ฿54,750.00, PTTEP ฿100,000.00),
and the chain totals line equals "6 stocks · 4 held · ฿175,200.00" and "3 stocks · 2 held ·
฿100,000.00". A helper compares the two renderings field by field. **Mock** none.

### TC-C-1114
**Component** · **P1** · BVA · covers NFR-104.
**Pre** VCG-G with a saved rate, then the same stocks with no rate. **Input** render Graph and Lanes.
**Expected** ฿0.30 (never 0.30000000000000004), ฿9,007,199,254,740,993.00, ฿0.36, shares "6.3" and
"93.8"; no `NaN`, `e+` or `Infinity` in any node or header; both views agree. With no rate the USD
holding is left out of the figures and named in the left-out line, the missing-rate note
(FR-111) shows, USD nodes show "Held" with no value, and both views agree. **Mock** none.

### TC-C-1115
**Component** · **P1** · EP · covers FR-104.
**Pre** VC-A. **Input** read the stage headers of Oil & Gas in Graph. **Expected** Upstream
"1 stock · 1 held · ฿100,000.00 · 100.0%", Midstream "1 stock · 1 held" and no value (PTT is held
with unknown amounts), Downstream shows "No stocks" and no counts line, No position shows "1 stock
· none held"; no group has a share line when it has no value; the empty stage still renders its
box and `h3`. A chain whose only stocks are at position `None` (VCG-D "Unplaced") shows the three
stages all "No stocks" and one No position group. **Mock** none.

### TC-C-1116
**Component** · **P1** · DT · covers FR-104, OQ-102.
**Pre** VC-A and VCG-D. **Input** read the stage groups for AI & Semis, Oil & Gas, Wide, Unplaced,
Solo. **Expected** AI & Semis has Upstream, Midstream, Downstream and Integrated, no No position;
Oil & Gas has the three stages and No position, no Integrated; Wide has the three stages,
Integrated and No position; Unplaced and Solo have the three stages plus Unplaced's No position;
the headings are exactly "Upstream", "Midstream", "Downstream", "Integrated", "No position" as h3;
Integrated and No position are only present when they hold a stock. **Mock** none.

### TC-C-1117
**Component** · **P1** · EP · covers FR-105.
**Pre** every chain of VC-A, VCG-D. **Input** query the edges. **Expected** exactly two edges per
chain (`.react-flow__edge`), the first from the Upstream stage to Midstream and the second from
Midstream to Downstream, each with an arrow marker, `aria-hidden`, and no `tabindex`; they exist
when a stage is empty (Oil & Gas Downstream, Unplaced); Integrated and No position have none; no
edge is created between stock nodes. **Mock** none.

### TC-C-1118
**Component** · **P1** · EP · covers FR-106, NFR-103.
**Pre** VC-A. **Input** read each stock node of AI & Semis and Oil & Gas. **Expected** the node of
ASML has ticker, name "ASML Holding", market "US", the text "Held" and "฿62,050.00" and the
accessible name "ASML Held ASML Holding US ฿62,050.00, Upstream" (the order and the sr-only stage
suffix of ux-design Copy); AMAT has no "Held" and no value; PTT has "Held" and no value; NVDA
"฿21,900.00"; "Held" is text in a `Badge`, not an icon; the market is shown for TH stocks as "TH".
**Mock** none.

### TC-C-1119
**Component** · **P1** · EP · covers FR-106, v1.0 FR-003.
**Pre** a Midstream stage with H1 held ฿500.00, H2 held ฿900.00, Hu held unvalued, N2, N1 not held
(created in a scrambled order). **Input** read the DOM order of stock links in the stage and in the
Lanes lane. **Expected** H2, H1, Hu, N1, N2 in both views (value descending, then held unvalued,
then the rest by ticker); the AI & Semis orders of v1.0 TC-C-905 hold in Graph (ASML before AMAT,
TSM before NVDA). **Mock** none.

### TC-C-1120
**Component** · **P2** · EG · covers FR-106, NFR-007 (v1.0), NFR-105.
**Pre** VCG-F. **Input** render "Wide Name" and the markup names. **Expected** the name element has
`truncate` and a `title` equal to the full name; the node accessible name holds the full name; no
node text wraps outside its box (class check); `<img src=x onerror=alert(1)>` as a chain title and
`<b>bold</b>` as a stock name render as text everywhere (list, header, region label, node, `title`);
no `img` or `b` element is created and no `alert` runs; the region label reads `Graph of <img
src=x onerror=alert(1)>` as text. **Mock** `window.alert` spy.

### TC-C-1121
**Component** · **P1** · EP · covers FR-109, NFR-103.
**Pre** VC-A. **Input** click a node link, Ctrl-click it, press Enter and Space on a focused link,
press Enter on the canvas pane. **Expected** the click and Enter go to `/stocks/<id>` through the
router (no full reload); Ctrl-click does not hijack the browser (the anchor keeps its `href`);
Space on a link does nothing (a link, not a button) and Enter on the pane does nothing; the node
wrapper itself is not clickable (no handler on the wrapper). **Mock** `createMemoryRouter`.

### TC-C-1122
**Component** · **P1** · EP · covers FR-108.
**Pre** VC-A. **Input** inspect nodes, edges and handles; fire pointer drags on a stock node, a
stage node and an edge; press `Delete`, `Backspace`, `Tab`, arrows, Ctrl+A and Shift+drag on the
pane. **Expected** no node or edge changes its transform, no `.selected`, `.dragging` or
`.selectable` class appears, no connection line appears from a handle, handles are not
connectable, the node and edge counts never change, no `aria-describedby` hint about deleting, and
no element other than the links, controls and attribution is in the Tab order. **Mock** none.

### TC-C-1123
**Component** · **P1** · BVA · covers FR-108, NFR-103.
**Pre** a rendered graph with `getViewport` spied. **Input** press Zoom in until it stops; press
Zoom out until it stops; press Fit to view; wheel past both limits. **Expected** the zoom is
clamped between 0.2 and 1.5; Zoom in is disabled at 1.5 and Zoom out at 0.2 (a disabled control
keeps its accessible name); the three buttons are named "Zoom in", "Zoom out" and "Fit to view"
inside the group "Graph controls"; no interactivity toggle; every control is reachable by Tab and
works with Enter and Space. **Mock** React Flow instance spy.

### TC-C-1124
**Component** · **P1** · EP · covers NFR-103.
**Pre** VC-A. **Input** inspect the accessibility tree around the canvas. **Expected** the box is a
region named "Graph of AI & Semis" and `aria-describedby` points to the sr-only text "Stages from
upstream to downstream. Each stock is a link to its page. The Lanes view shows the same stocks as
a list."; headings run h1, h2 (chain), h3 (stage) without a gap; the reading order is Upstream
heading, its counts, its stocks, then Midstream, and so on; the React Flow pane carries no role
or `aria-roledescription` that axe would flag (asserted on the attributes the library sets); the
sr-only text exists when the canvas is empty of stocks too (Unplaced). **Mock** none.

### TC-C-1125
**Component** · **P1** · EP · covers NFR-103, FR-109.
**Pre** VCG-D chain "Wide" (Upstream W1, Integrated I1..I7, No position N1 and N2) with the page
around it. **Input** `userEvent.tab()` through the page and record the focused element. **Expected**
order: view switch, chain list links in list order, Stocks, Rename, W1, I1, I2, I3, I4, I5, I6, I7
(row by row, as DOM order is the stock order, proposed, section 9 item 12), N1, "Set position of
N1", N2, "Set position of N2", Zoom in, Zoom out, Fit to view, the attribution link; no
`tabindex` above 0; the canvas pane and the stage nodes are never stops; Shift+Tab walks the
reverse. **Mock** none.

### TC-C-1126
**Component** · **P1** · BVA · covers NFR-103, ADR-105.
**Pre** a graph whose viewport size is set through the shims (800 x 400) and the instance spied.
**Input** focus a link whose node is (a) fully inside the viewport; (b) half outside; (c) fully
outside; (d) a link already focused again. **Expected** (a) no `setCenter`; (b) and (c) one
`setCenter(centreX, centreY, { zoom: currentZoom, duration: 200 })`; (d) no call; with reduced
motion the duration is 0; the zoom argument is the current zoom (never reset to 1). **Mock**
React Flow instance spy.

### TC-C-1127
**Component** · **P1** · ST · covers FR-107.
**Pre** VC-A in Graph. **Input** pick Oil & Gas; apply a filter that keeps AI & Semis but removes
three of its stocks; press Lanes and Graph; resize the container. **Expected** `fitView` is called
on first draw and on the chain change; it is not called on a filter change that keeps the chain,
nor on a rerender with identical data; the nodes are recomputed from the new group (the removed
stocks' nodes are gone, the stage heights shrink, ids stay stable for the nodes that remain, so
focus on a remaining link is kept). Whether a refit after a big shrink is wanted is a proposal
(section 9, item 6). **Mock** `fitView` spy.

### TC-C-1128
**Component** · **P2** · EP · covers NFR-103 (motion).
**Pre** `matchMedia('(prefers-reduced-motion: reduce)')` matches. **Input** draw a chain, pick
another, focus an off-screen link, press Fit to view; then repeat with motion allowed. **Expected**
with reduce: every `fitView` and `setCenter` call has `duration: 0`, no edge has `animated`, no
CSS `transition` or `animation` is set on the viewport, the edges or the nodes; with motion
allowed the duration is 200 and still no edge is animated. **Mock** `matchMedia`, instance spy.

### TC-C-1129
**Component** · **P1** · EP · covers FR-110, FR-111, UC-101.
**Pre** VC-A, scope `Core` and filter Market US. **Input** read the card header and the page around
the canvas. **Expected** the h2 is the chain title; Stocks → has the `chainStocksHref(scope,
filters, chain)` address (`/lists/<Core id>?valueChain=AI%20%26%20Semis&market=US`, the chain pick
replaces any `valueChain` pick); Rename carries `data-chain-rename=<key>`; the totals line equals
Lanes; "Also spelled: ai & semis" shows for AI & Semis; the left-out line "1 held stock has no
shares or cost and is left out" shows for Oil & Gas; See concentration points to
`/concentration?...&lens=valueChain`; neither link carries `view` or `chain`. **Mock** none.

### TC-C-1130
**Component** · **P1** · EP · covers FR-111.
**Pre** VC-A with the rate missing and VC-A with AAPL, KO, JNJ unnamed. **Input** open
`/chains?view=graph`. **Expected** the scope select, search box and Filters button are present and
work (with no request); the note "3 stocks in view have no value chain" and its Show them link
(`/stocks?valueChain=`, or `/lists/:id` for a list scope) show; the missing-rate note shows; the
advice line "Classifications are your own judgment, not investment advice." shows; the active
filter chips and result line show; all of these are the v1.0 elements, not copies (same
`data-slot`s). **Mock** `StubApi`.

### Rename from the graph

### TC-C-1131
**Component** · **P1** · ST · covers FR-110, ADR-109.
**Pre** VC-A in `view=graph&chain=oil%20%26%20gas`. **Input** (a) rename "Oil & Gas" to "Energy";
(b) rename "AI & Semis" to "ai & semis" (case-only); (c) merge "Oil & Gas" into "AI & Semis".
**Expected** (a) the address becomes `chain=energy` and the chain stays selected, heading "Energy",
focus on the Rename button found by `data-chain-rename="energy"`; (b) the key does not change, the
address is unchanged, the heading shows the (earliest-created) title, focus returns to Rename;
(c) the 409 asks for the merge, after confirm the address is `chain=ai%20%26%20semis` (or none,
because it is now the first chain, proposed, item 5), the heading holds focus. The canvas redraws
with the new figures in every case. **Mock** `serverApi`.

### TC-C-1132
**Component** · **P1** · EG · covers FR-110, NFR-105.
**Pre** VC-A with holdings; request log on `StubApi`; toast spy. **Input** the rename, the merge and
each failure path from the graph header. **Expected** the POST body keys are exactly `from`, `to`,
`merge` (no `intent`, no `total`); no request body, toast, dialog or alert text contains shares,
average cost or the rate; no request goes to another origin; after a success exactly one POST is
followed by the three reads (and `GET /me`, as in v1.0), and a pick or a switch sends none. **Mock**
`StubApi` request log.

### TC-C-1133
**Component** · **P2** · ST · covers FR-110, FR-103 (v1.0 TC-C-939 reused).
**Pre** VC-A in `view=graph&chain=ai%20%26%20semis&valueChain=AI%20%26%20Semis`. **Input** rename
"AI & Semis" to "AI and Semis" while the filter on the old name is active. **Expected** the filter
stays in the address (not rewritten) and hides the renamed chain; `chain` is written with the new
key; the view falls back to the first chain left in view with the not-in-view note; focus goes to
the page h1 (v1.0 rule), never to `body`. **Mock** `serverApi`.

### TC-C-1134
**Component** · **P2** · EG · covers FR-110, v1.0 FR-011.
**Pre** VC-A in Graph. **Input** the rename answers 409 stale, 404 `chain_not_found`, 500 and a
network failure from the graph header. **Expected** the dialog, toasts and wording are the v1.0
ones; for 404 the dialog offers only Close, closing re-reads and the vanished chain leaves the
list, and the first chain is drawn (with the not-in-view note while the address still names the
old key, proposed, item 5); 500 and network keep the typed name and the buttons enabled; the
canvas is not blanked during any of these. **Mock** `serverApi`.

### Fallbacks and states

### TC-C-1135
**Component** · **P1** · DT · covers FR-112.
**Pre** `emptyApi()`; stocks with no chain names; filters that match nothing; a list with no
stocks. **Input** open `/chains?view=graph` for each. **Expected** the v1.0 empty card replaces the
whole two-column body (no nav "Chains", no canvas, no skeleton, no `ChainGraph` import); the View
switch stays and shows Graph pressed; pressing Lanes writes the address and shows the same card;
the filter result line and Clear all show where v1.0 shows them. **Mock** `StubApi`.

### TC-C-1136
**Component** · **P1** · BVA · covers FR-113, ADR-108.
**Pre** VC-A, `/chains?view=graph&chain=oil%20%26%20gas`, a controllable `matchMedia`. **Input**
width 767 px, 768 px, then 767 px again; press Lanes at 767; press Graph. **Expected** at 767 the
Lanes view and the status note "The graph needs a wider screen. Showing lanes.", the Graph item
pressed, the address unchanged, `./graph/chain-graph` not imported; at 768 the Graph view with
Oil & Gas (the kept `chain`), no note, no API request; back at 767 the Lanes and the note again;
Lanes at 767 removes `view` and the note; Graph at 767 writes `view=graph` and shows the note.
**Mock** `matchMedia`, module spy.

### TC-C-1137
**Component** · **P1** · ST · covers FR-113 (state), NFR-103.
**Pre** the same phone setup. **Input** read the switch state and the Lanes below the note.
**Expected** the "Graph pressed while Lanes shows" state is announced by the note (a `role="status"`
text, as the switch alone would mislead); the note is not duplicated on repeated renders; the Lanes
view at phone width is byte-for-byte the v1.0 phone layout classes. **Mock** none.

### TC-C-1138
**Component** · **P1** · ST · covers UX states, NFR-102.
**Pre** a deferred, then rejected, then resolved dynamic import of `./graph/chain-graph`. **Input**
open `/chains?view=graph`; read while pending; let it reject; press Try again with it still
rejecting; let it resolve and press Try again; press Show lanes in another run; pick another chain
during pending. **Expected** while pending the chain list and the header render at once and the
canvas box shows a `Skeleton` with the canvas box classes (`h-[min(70vh,720px)] min-h-[420px]`);
after the rejection the alert "The graph could not load. Check your connection and try again, or
use the Lanes view." with Try again and Show lanes shows in the canvas box (`RouteError` never
renders, the list and header stay); each Try again calls `import()` again; success shows the
canvas; Show lanes removes `view`; a pick during the wait or the failure writes the address and the
next draw is of the picked chain. **Mock** module factory with a controllable promise.

### Static, theme and build

### TC-C-1139
**Static** · **P1** · EP · covers NFR-102, NFR-105, ADR-102, ADR-104.
**Pre** the web sources. **Input** scan `src/`. **Expected** `@xyflow/react` is imported (value
import) only from `features/chains/graph/chain-graph.tsx`, `stage-group-node.tsx` and
`stock-node.tsx`; `chain-graph-model.ts` and the chain list use `import type` or nothing; no
import of `@xyflow/react/dist/style.css` (only `base.css`, in `chain-graph.css`); no import of
`@xyflow/system`; in `chain-graph.tsx` the read-only props of ADR-104 are all present
(`nodesDraggable`, `nodesConnectable`, `elementsSelectable`, `nodesFocusable`, `edgesFocusable`
false, `deleteKeyCode={null}`, `selectionKeyCode={null}`, `minZoom={0.2}`, `maxZoom={1.5}`), there
is no `onlyRenderVisibleElements`, no `proOptions` and no `hideAttribution`, no `animated`; the
`package.json` entry is the exact `12.12.1`. **Mock** none.

### TC-C-1140
**Static** · **P1** · EP · covers NFR-105, NFR-103.
**Pre** the files of `features/chains/graph/` and `chain-list.tsx`. **Input** scan them. **Expected**
no `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `new Image`, `import(`
of a URL, `api.get` or `api.post`; no `dangerouslySetInnerHTML`, `innerHTML` or markdown library;
no `http` URL literal other than the attribution's own `https://reactflow.dev` (and that one is
in the library, not in our files); no `localStorage` or `sessionStorage` write of the chain or the
view; no text literal that bypasses the catalogue if the i18n slice has landed (the i18n literal
scan passes). **Mock** none.

### TC-C-1141
**Static** · **P1** · EP · covers NFR-103, ADR-106.
**Pre** `features/chains/graph/chain-graph.css`. **Input** parse the file. **Expected** every
`--xy-*` value under `.react-flow.chain-graph` is a `var(--token)` of `src/index.css` (no hex,
`rgb`, `hsl`, `oklch` or named colour literal), the tokens used are `--card`, `--foreground`,
`--muted-foreground`, `--border`, `--accent`, `--background`, `--ring` only; the dark theme needs
no second block (the tokens switch under `.dark`); `base.css` is the only library CSS imported;
the arrow stroke width is 2; the dots background colour is `var(--border)`; the focus outline rule
is `outline-foreground`, `outline-2`, `outline-offset-2`; the CSS file is imported by
`chain-graph.tsx` only, so it ships with the lazy chunk. **Mock** none.

### TC-C-1142
**Build** · **P1** · EP · covers NFR-102.
**Pre** a clean build into a temporary folder (as the i18n `build-cases`). **Input** `vite build`,
read the manifest and the emitted chunks. **Expected** exactly the chunk(s) of `chain-graph` contain
the markers `react-flow__pane` and `xyflow`; the entry chunk, the `views/chains` chunk, every other
route chunk and the shared vendor chunks do not; the entry chunk's size is not larger than the
size recorded before T-001 (the baseline, committed in the test as a constant with the commit sha,
proposed, item 8) and the combined size of the entry plus chunks loaded by the Lanes route is not
larger either; the emitted CSS of the graph is a separate file loaded with the chunk. **Mock** none.

### TC-C-1143
**Component** · **P2** · EG · covers NFR-105, NFR-101.
**Pre** VC-A; spies on `fetch`, `XMLHttpRequest`, `navigator.sendBeacon`, `Image` and `WebSocket`
before render. **Input** the complete journey: open Graph, pick chains, switch views, zoom and fit,
focus nodes, filter, rename, merge. **Expected** the only network calls are the loader's three
reads, the rename POST and the re-reads after it (through the API client); `sendBeacon`, `Image`
and `WebSocket` are never called; no call goes to an origin other than the API client's; zero
`console.error` and zero React Flow warnings (for example about `nodeTypes`, parent order, missing
container size). **Mock** global spies.

### TC-C-1144
**Component** · **P2** · EG · covers NFR-105, v1.0 NFR-004.
**Pre** VC-A with holdings carrying sentinel amounts (shares `7777.1234`, average cost `1234.5678`,
rate `36.123456`). **Input** render the Graph, read every text node, `title`, `aria-label` and
data attribute in the container; rename and merge. **Expected** the sentinels never appear
(only the THB value at cost appears, and only in node text and the stock link name); the rename
toast and dialog show none; the `title` attributes hold names only. **Mock** `StubApi`, toast spy.

### TC-C-1145
**Component** · **P1** · EP · covers FR-101 ("Changes to the Lanes view" out of scope), v1.0.
**Pre** VC-A. **Input** render `/chains` with no `view`; remove the View switch wrapper from the
DOM; compare with the v1.0 render of the same data (the saved snapshot of the T-005 v1.0 page).
**Expected** identical markup apart from the switch; the v1.0 `/chains` suites run unchanged and
pass; the Lanes view never imports `./graph/chain-graph`. **Mock** none.

### TC-C-1146
**Component** · **P2** · EP · covers NFR-101 (jsdom part).
**Pre** VC-C in `StubApi`, the real canvas, serial run, request log. **Input** time (`performance.now`
around the action and `findByRole('region', { name: /Graph of/ })` updated) for: switch to Graph;
pick another chain; change scope; tick a filter; type a search; press Lanes. **Expected** zero
requests after the initial load; each redraw is at most 300 ms in jsdom as a soft bound, the median
of five logged (jsdom is slower than a browser, so the faithful figure is TC-E-1117); the stage and
node counts equal the domain result of the same input. **Mock** `StubApi` request log.

## 6. End-to-end cases (TC-E-11xx)

Specs `e2e/vcg-*.spec.ts` (T-007), a fresh admin-created user per test (`e2e/lib/sl.ts`), real
web and API on local Supabase, `seedChainsDataset` (VC-A and VC-C) and `seedBigChains` in
`e2e/lib/vc.ts` (VCG-D, VCG-E, VCG-F, VCG-G seed through `apiAs`), `trackPointer` for keyboard-only
runs, `VCG_STATES` added to `e2e/lib/states.ts`. Viewport 1280 x 800, time zone `Asia/Bangkok`,
locale `en-US`, language English, unless a case says otherwise.

### TC-E-1100
**E2E** · **P1** · UC · covers FR-101, FR-102, FR-104..FR-106, UC-101.
**Pre** VC-A seeded through the API. **Input** sign in, open **Value chains**, press **Graph**.
**Expected** the address is `/chains?view=graph`; the list shows "AI & Semis" current ("6 stocks ·
4 held") and "Oil & Gas"; the region "Graph of AI & Semis" shows three stage groups side by side
(Upstream left of Midstream left of Downstream by bounding box), Integrated below them spanning
their width, six stock nodes, two arrows; every figure of VC-A shows (฿175,200.00, 35.4%, 33.3%,
31.3%); four "Held" labels in the chain (ASML, TSM, NVDA, MSFT); no console error; the graph is
drawn and fitted in under 2 s.

### TC-E-1101
**E2E** · **P1** · EP · covers NFR-104, FR-104.
**Pre** VC-A. **Input** read the chain totals, each stage's counts line and each stock's value from
Lanes (v1.0 page), then from Graph, for both chains; repeat with scope Held and Market TH.
**Expected** every figure is identical in the two views, character for character, in all three
conditions; after a rename in the Graph view the Lanes view shows the same new figures.

### TC-E-1102
**E2E** · **P1** · UC · covers FR-103, UC-102, FR-101.
**Pre** VC-A. **Input** press Graph; click "Oil & Gas"; reload; open the same address in a second
context as the same user; click "AI & Semis"; press the browser Back and Forward. **Expected** the
address after the pick is `view=graph&chain=oil%20%26%20gas`; reload and the second context show
Oil & Gas drawn; picking the first chain removes `chain`; Back leaves `/chains` (every write used
`replace`) and Forward returns to the last address; the list's current marker follows each step.

### TC-E-1103
**E2E** · **P2** · EG · covers FR-101, FR-103, OQ-101.
**Pre** VC-A. **Input** open `/chains?view=tree&scope=held`; `/chains?view=graph&chain=ev`;
`/chains?view=graph&chain=AI%20%26%20SEMIS&utm_source=mail`; `/chains?view=graph&scope=does-not-exist&chain=ev`.
**Expected** the first shows Lanes, scope Held and one note about "tree", the address unchanged; the
second draws AI & Semis with the status note naming it and the address unchanged; the third draws
AI & Semis through the folded key with no note and no note for `utm_source`; the fourth shows the
list note, the chain note and the chain list, each once; picking a chain clears the chain note.

### TC-E-1104
**E2E** · **P1** · UC · covers FR-103, FR-111, NFR-101, UC-102.
**Pre** VC-A; a request listener on the page after the first load. **Input** with Oil & Gas drawn:
choose scope Held stocks, then Core; filter Market TH; search "ptt"; Clear all; pick the other
chain; press Lanes and Graph. **Expected** zero API requests after the first load; `chain` is kept
while Oil & Gas is in view; when a filter removes it the first remaining chain is drawn with the
note and the address still names Oil & Gas; clearing brings Oil & Gas back; the scope, search and
filters of the address are the same in Lanes and Graph.

### TC-E-1105
**E2E** · **P1** · EP · covers FR-104, FR-105, FR-107, OQ-102.
**Pre** VCG-D and VC-A. **Input** draw "Wide", "Unplaced", "Solo", "Oil & Gas" and "AI & Semis"; read
bounding boxes and `.react-flow__edge` elements. **Expected** the three stages share a top and a
height, in the order Upstream, Midstream, Downstream with equal gaps; Integrated starts below the
stages with the width of the three plus gaps (within one pixel after scaling), and No position
starts below Integrated (below the stages when there is no Integrated) with the same width; Wide's
seven Integrated stocks sit in three columns and three rows; Oil & Gas shows "No stocks" in
Downstream and still has both arrows; Unplaced has three empty stages, two arrows and one No
position group; each arrow joins the right edge of one stage to the left edge of the next; no
Integrated or No position arrow exists.

### TC-E-1106
**E2E** · **P1** · UC · covers FR-109, UC-103.
**Pre** VC-A. **Input** click the ASML node; go Back; Tab to TSM and press Enter; Back; click "Set
position of BCP" in Oil & Gas; change the position to Downstream; save; return to the graph.
**Expected** the stock page of ASML opens, Back returns to `/chains?view=graph&chain=...` with the
same chain drawn; Enter opens TSM; the BCP edit form opens at `/stocks/<id>/edit`; after saving
and returning BCP is in Oil & Gas Downstream, No position group is gone and the Downstream group
shows "1 stock".

### TC-E-1107
**E2E** · **P1** · UC · covers NFR-103, FR-109, FR-108.
**Pre** VCG-E (a 60-stock Midstream), `trackPointer` proving no pointer events. **Input** keyboard
only: focus the view switch, Tab to the list, to a chain, to Stocks, Rename, then through every
stock link; press Enter on one; Back. **Expected** Tab order is the order of ux-design (view switch,
list links, Stocks, Rename, stock links by stage then by DOM order, Set position after its stock,
controls, attribution); after each focus the focused link's bounding box is entirely inside the
canvas box (the canvas panned to it, not hidden under the controls or the attribution); the focus
ring is visible at 2 px (outline width and offset read); Enter opens the stock page; Back restores
the chain; no pointer event was recorded; the browser scroll position of the page does not move
during the walk.

### TC-E-1108
**E2E** · **P1** · BVA · covers FR-108.
**Pre** VC-A in Graph. **Input** read the viewport scale from the transform; wheel to the extremes;
press Zoom in 12 times and Zoom out 20 times; drag the pane; drag a node; press Delete,
Backspace and arrows with a node focused; press Fit to view. **Expected** the scale stays within
0.2 and 1.5 and the controls become disabled at the ends; dragging the pane pans; dragging on a
node (a link marked `nodrag nopan`) moves neither the node nor the pane and does not follow the
link by accident (a drag is not a click); no node, edge or handle changes; the node count stays;
Fit to view returns the whole chain inside the box (every stage bounding box within the canvas
box).

### TC-E-1109
**E2E** · **P1** · BVA · covers FR-107.
**Pre** VC-A and VCG-E. **Input** draw AI & Semis; zoom in and pan away; pick Oil & Gas; pick a
chain from VCG-E ("Big Chain", 60 in Midstream); press Fit to view. **Expected** after each draw
or pick the three stage groups of the chain are inside the canvas box with the 0.15 padding (small
chains: scale above 0.2); after the pick the zoom and pan are reset by the refit, not kept from
the previous chain; for "Big Chain" the scale is exactly 0.2 (the floor) and the content is taller
than the box, so the viewport shows the top of the stages and the rest is reached by pan (finding:
FR-107 says "fit the chain into view", section 9 item 6; the case asserts the floor behaviour and
logs the visible share). The canvas box height is `min(70vh, 720px)` and never below 420 px.

### TC-E-1110
**E2E** · **P1** · UC · covers FR-110, ADR-109, v1.0 FR-009..FR-011.
**Pre** VC-A; two contexts for the same user. **Input** from the Graph header rename "AI & Semis" to
"AI and Semis" with the keyboard; then rename "Oil & Gas" to "AI and Semis" and confirm the merge;
case-only rename "AI and Semis" to "ai and semis"; in context 2 rename the chain the first page
shows, then submit in the first page (409 stale); delete the chain's stocks through the API and
submit (404); read the network log. **Expected** toast "Renamed to AI and Semis · 6 stocks changed";
the address moves to the new key and the same chain stays selected and redrawn with the same
figures; the merge selects the merged chain and focuses its heading; the case-only rename keeps
the key and returns focus to Rename; 409 and 404 show the v1.0 messages and the graph recovers on
close; `apiAs.stocks` shows the new names and untouched positions and holdings; the log is one POST
and then the v1.0 re-reads, no request from picks or switches.

### TC-E-1111
**E2E** · **P1** · EP · covers NFR-103.
**Pre** VC-A, VCG-D, VCG-F. **Input** run axe (WCAG 2.1 AA) in light and in dark (theme switched
through the app's own control, not forced by a media query) on the `VCG_STATES`: Graph with
AI & Semis; Graph with Wide (Integrated and No position); Graph with Unplaced; the chain-not-in-view
note; the bad-view note on Lanes; the phone note at 360 px; the load failure alert (chunk request
aborted); the empty states with the switch; the rename dialog and its merge confirm over the graph;
each with the account menu left out (finding F-5 of the stock-lists report). **Expected** zero
violations in every state and theme. Axe findings on React Flow's pane role, roledescription or
`aria-hidden` focusable content are fixed with the documented props, never by hiding the canvas.

### TC-E-1112
**E2E** · **P1** · EP · covers NFR-103 (contrast), ux-design Accessibility.
**Pre** VC-A, then VCG-D; contrast helper `e2e/lib/contrast.ts` with composited backgrounds.
**Input** in light and in dark measure: the stage group border against `card` and against the
canvas (`muted/30` over `card`); a stock node border against its stage; the arrow stroke against
the canvas; the focus ring (outline) of a stock link, of a control button and of a chain list link
against the surface behind it; control icons on the button background (enabled), including at hover;
the current list item's count text on `accent`; the attribution text on its background; "No
stocks", counts, names and market text on `card`; the Held badge text. **Expected** text is at
least 4.5:1; group border, node border, arrow, every focus indicator and the control icons are at
least 3:1. Expected-risk: ux-design gives the chain list link `focus-visible:ring-2 ring-ring`
while the same document records that the `ring` token measured faint (Thesis Log F-6); if the list
link's ring is under 3:1 it is pinned with `test.fail` and a finding id and the fix is the graph
focus outline on the list too (section 9, item 9). Disabled controls (at the zoom limits) are
exempt and checked only for name.

### TC-E-1113
**E2E** · **P2** · EP · covers ADR-106, NFR-103.
**Pre** VC-A in Graph, light theme. **Input** read the computed `--xy-*` variables and the
computed border, background and arrow colours; toggle to dark with the graph open; read again;
toggle back. **Expected** the values change with the theme without a reload and without redrawing
the chain (same nodes, same address); no computed colour is one of React Flow's default palette
(`#b1b1b7`, `#fff`, `#f4f4f5`); the dots background uses the `border` token in both themes.

### TC-E-1114
**E2E** · **P2** · EP · covers NFR-103 (motion).
**Pre** VC-A and VCG-E; Chromium `reducedMotion: 'reduce'`, then `'no-preference'`. **Input** pick a
chain; press Fit to view; Tab to an off-screen node. **Expected** with reduce, the viewport
transform reaches its final value in the same frame (a sample 30 ms later equals the final value
and `getAnimations()` on the viewport is empty), with no-preference the change takes about 200 ms
(some intermediate transform is observed); in both cases no edge has an animation and the focus pan
leaves the node inside the box.

### TC-E-1115
**E2E** · **P1** · EP · covers NFR-102, ADR-102.
**Pre** VC-A; a network listener that records every script, style and module request and its URL
and size, with the chunk of React Flow identified by the URL of `@xyflow` or `chain-graph` (dev
server) and, in the build run of TC-C-1142, by the content marker. **Input** visit, signed in:
`/chains` (Lanes), `/stocks`, `/concentration`, `/lists`, `/import-export`, a stock page, the
sign-in page signed out, and `/chains?view=graph` at 360 px; then `/chains` and press Graph; pick
two more chains; press Lanes and Graph again. **Expected** none of the first eight visits requests
the React Flow chunk or its CSS; pressing Graph requests it once; picks and switches request it no
more (cached module); the Lanes view after Graph loads nothing new; the entry request set on
`/chains` is the same before and after the slice (as recorded in TC-C-1142).

### TC-E-1116
**E2E** · **P1** · EP · covers NFR-105, NFR-004 (v1.0).
**Pre** VC-A; all requests recorded with their origin; a route that aborts every origin other than
the web server, the API and the local Supabase Auth. **Input** the full journey (draw, picks,
zoom and fit, focus walk, rename, merge, dark theme, reload) without clicking the attribution.
**Expected** no request to `reactflow.dev`, `xyflow.com`, a font or script CDN, an analytics or
pingback host; no aborted request; no console error; the attribution is an `a` with `href` to
`https://reactflow.dev`, `rel` including `noopener`, visible, readable (TC-E-1112), and no
request is made for it while the page loads; localStorage and sessionStorage hold no chain name,
shares or cost.

### TC-E-1117
**E2E** · **P2** · UC · covers NFR-101.
**Pre** VC-C seeded in one batch, plus VCG-E; `performance.now` and a `longtask` observer in the
page; a request listener. **Input** (a) press Graph; (b) pick another chain; (c) change scope; (d)
tick a filter; (e) type a search; each timed from the action to the canvas showing the new nodes;
(f) with "Big Chain" drawn, script three seconds of wheel zoom and pan drags and record long tasks.
**Expected** (a) to (e) each at most 300 ms (the figures logged, as in `vc-perf.spec.ts`), zero
requests; (a) includes the first chunk load, so it is measured twice (cold and warm) and the
warm figure is the one asserted (proposed, item 7); (f) no long task over 100 ms and every task
over 50 ms listed in the report (proposed, item 7: the 50 ms of NFR-101 is a CI-noise risk). Run
serially after the other specs.

### TC-E-1118
**E2E** · **P1** · BVA · covers FR-113, ADR-108.
**Pre** VC-A; request listener for scripts. **Input** open `/chains?view=graph&chain=oil%20%26%20gas`
at 360 x 800, at 767 x 800, at 768 x 800; then resize 360 to 1024 and back without a reload; press
Lanes at 360. **Expected** at 360 and 767 the Lanes view with the note "The graph needs a wider
screen. Showing lanes.", Graph pressed, the address untouched, no horizontal page scroll, no
React Flow chunk requested; at 768 the Graph view with Oil & Gas; the resize shows the graph with
no navigation, no API request and the same chain, and the lazy chunk is fetched only then; back at
360 the Lanes return; Lanes at 360 removes `view` and the note.

### TC-E-1119
**E2E** · **P2** · EP · covers ux-design Layout, FR-102, FR-107.
**Pre** VCG-E and VC-A. **Input** at 768, 1024 and 1440 px read the grid columns and the canvas box;
draw "Solo" and then "Big Chain"; read `document.scrollingElement.scrollHeight` for both. **Expected**
the list column is 13rem at 768 and 15rem from 1024 (`lg`); the canvas box height is
`min(70vh, 720px)` and at least 420 px; no horizontal page overflow at any width; the page height
is the same for a 1-stock chain and the 60-stock chain (the page does not grow with the chain);
the list scrolls on its own when longer than the card and the canvas box does not shrink to zero.

### TC-E-1120
**E2E** · **P2** · EP · covers FR-102, UC-102.
**Pre** VC-C (20 chains). **Input** open `/chains?view=graph&chain=chain%2017` directly; Tab and
arrow through the list; click "Chain 03"; read the list's scroll position and the page scroll.
**Expected** the current item "Chain 17" is visible inside the list box after load (scrolled into
view, not smooth); the page itself did not scroll; picking a chain keeps focus on the clicked link;
Chain 03 is drawn, fitted and marked current; the list keeps its own scroll position between
picks; each link opens the right chain in a new tab (middle click).

### TC-E-1121
**E2E** · **P2** · ST · covers FR-101.
**Pre** VC-A. **Input** press Graph; click Stocks → of the chain; return with Back; click the sidebar
**Value chains**; reload. **Expected** Stocks → opens `/stocks?valueChain=...` without `view` or
`chain`; Back returns to `/chains?view=graph...`; the sidebar item opens `/chains` which is Lanes
(the view lives in the address, not in storage); no key is written to `localStorage` for the
view; the See concentration link also carries neither parameter.

### TC-E-1122
**E2E** · **P1** · EG · covers UX states, NFR-102.
**Pre** VC-A; the graph chunk request routed to abort, then let through. **Input** open
`/chains?view=graph`; read; press Try again with the abort on; remove the abort and press Try
again; reload with the abort on and press Show lanes. **Expected** the chain list and header render
while the chunk is blocked; the alert text of ux-design shows inside the canvas box, never the
route error page; Try again retries the request; with the chunk available the canvas draws and
nothing else on the page changed; Show lanes removes `view` and shows Lanes; no uncaught page
error.

### TC-E-1123
**E2E** · **P1** · 2U · covers NFR-104, v1.0 NFR-003.
**Pre** VC-B: user U has "Banks" and "Oil", user V has "Banks", "Finance", "Oil" with more stocks.
**Input** as U open Graph; open `?view=graph&chain=finance` (a chain only V has); open V's chain
via `?chain=banks` and compare counts; as V do the same. **Expected** U's list and canvas hold
only U's stocks and counts; `chain=finance` is "not in view" with the note and no hint that the
chain exists elsewhere; the counts of "Banks" are U's (1), V's are V's (5); a rename by V never
changes U's graph after U reloads.

### TC-E-1124
**E2E** · **P2** · EG · covers NFR-105, FR-106, FR-102.
**Pre** VCG-F. **Input** open Graph and pick each chain; reload at the address written for each;
click the markup-named stock node; read overflow. **Expected** the list, header, region label and
nodes show the strings as text (no element created from `<img ...>`, no dialog fired); each key
survives the address round trip including `A&B/C?d=e#f%20+g` (reload draws the same chain and no
stray parameter appears); the Thai, NFD Thai and 60 x emoji names wrap or truncate inside their
boxes with no text outside any node or the list; "Wide Name" is truncated with its full name in
the `title`; Thai marks are not clipped in the nodes or list.

### TC-E-1125
**E2E** · **P2** · EP · covers FR-112.
**Pre** (a) a new user with no stocks; (b) a user whose stocks have no chain names; (c) VC-A with
filters matching nothing; (d) scope to a list with no stocks. **Input** open `/chains?view=graph` in
each and press Lanes, Graph. **Expected** the v1.0 empty card replaces the two-column body in each
(no list, no canvas, no chunk request), the View switch is visible with Graph pressed, Clear all
and the filter result line show where v1.0 shows them, pressing Lanes shows the same card, the
page has no console error and passes axe (state in TC-E-1111).

### TC-E-1126
**E2E** · **P2** · EG · covers FR-104, FR-106, NFR-104.
**Pre** VC-A with the rate unset through the API, then set on `/concentration`. **Input** open
Graph and read the figures; set the rate on `/concentration` and return with Back. **Expected** with
no rate USD holdings show "Held" and no value, the left-out line and the missing-rate note name
them, and the percentages use only the valued stocks (as Lanes); after setting the rate the Graph
view shows the values and the figures equal Lanes again with no manual reload.

### TC-E-1127
**E2E** · **P1** · EG · covers NFR-103, NFR-105.
**Pre** VC-A, VCG-D, VCG-E. **Input** capture `console` and `pageerror` for the whole graph journey
(draw, pick, filter, zoom, rename, theme, resize across 768). **Expected** no error and no
warning, in particular none of React Flow's "nodeTypes or edgeTypes object was recreated", "parent
node must be rendered before child", "container needs a width and a height", React key or `act`
warnings, and no hydration or focus-trap warning from the rename dialog opened over the canvas.

### TC-E-1128
**E2E** · **P2** · ST · covers FR-103, FR-110.
**Pre** VC-A; two contexts for one user. **Input** in context 1 draw Oil & Gas; in context 2 delete
all Oil & Gas stocks through the API; in context 1 press Rename, submit; close the dialog; reload;
then in context 2 recreate the chain and in context 1 pick it from the list after a reload.
**Expected** context 1 sees the v1.0 404 message, after close the chain leaves the list and the
first remaining chain is drawn with the not-in-view note (the address still names the old key,
proposed); the reload keeps the note until a pick; after the chain is recreated and the page
reloaded the old address draws it again.

### TC-E-1129
**E2E** · **P3** · EG · covers FR-106, FR-104, NFR-103.
**Pre** VCG-D, VCG-F. **Input** zoom to 1.5 and to 0.2 on "Wide" and "Big Chain"; read node text
sizes; use the browser zoom at 200 % and 400 % (viewport 1280 x 800 and 320 x 256 equivalent).
**Expected** no node's text overflows its box at scale 1 or 1.5; at 200 % browser zoom the
canvas, list and controls stay inside the page with no clipped control (WCAG 1.4.10 reflow: at
400 % the viewport is below `md`, so Lanes shows with the note); controls and attribution never
overlap the focused node after a pan-on-focus (the node is centred, not under the corner).

### TC-E-1130
**E2E** · **P3** · EG · covers NFR-105, ADR-109.
**Pre** VC-A; the API's request log (`dev-server.log` without the `[vite]` lines, as TC-E-516) and
the page's own request listener. **Input** open `/chains?view=graph&chain=ai%20%26%20semis&q=nvda`,
pick a chain, rename it, then read every request URL and the API log. **Expected** no request URL
to the API contains `view`, `chain` or the chain name as a query (the address is client state);
the finding of TC-A-1104 (the `Referer` header is logged in full) is checked here with the real
browser header and is pinned with `test.fail` and a finding id when the API log shows the page
address; shares, cost and the rate never appear in the log (as v1.0).

## 7. Traceability

TC-U ids come from the task contracts in [dev-plan.md](dev-plan.md).

| Requirement | Cases |
|---|---|
| FR-101 view switch and `view` | TC-U-1104, 1105, 1111, 1131, 1132, 1135; TC-C-1100, 1101, 1105, 1106, 1145; TC-E-1100, 1102, 1103, 1121 |
| FR-102 chain list | TC-U-1133; TC-C-1108, 1109, 1110, 1111, 1112; TC-E-1100, 1119, 1120, 1124 |
| FR-103 `chain`, first chain, kept, not in view | TC-U-1106..1111, 1134, 1136; TC-C-1102, 1103, 1104, 1105, 1106, 1107, 1133; TC-E-1102, 1103, 1104, 1128 |
| FR-104 groups and headers | TC-U-1112, 1113, 1115, 1116, 1122; TC-C-1113, 1114, 1115, 1116; TC-E-1100, 1101, 1105, 1126 |
| FR-105 arrows | TC-U-1118; TC-C-1117; TC-E-1100, 1105 |
| FR-106 nodes and order | TC-U-1114, 1119, 1130; TC-C-1118, 1119, 1120; TC-E-1100, 1124, 1126, 1129 |
| FR-107 layout and fit | TC-U-1112..1121, 1128; TC-C-1127; TC-E-1105, 1109, 1119 |
| FR-108 pan, zoom, fit, read-only | TC-U-1124, 1127; TC-C-1122, 1123; TC-E-1107, 1108 |
| FR-109 node opens the stock | TC-U-1125, 1126; TC-C-1121, 1125; TC-E-1106, 1107 |
| FR-110 header, Stocks, Rename | TC-U-1140, 1141; TC-C-1129, 1131, 1132, 1133, 1134; TC-E-1110, 1128 |
| FR-111 page-level parts | TC-U-1131, 1136; TC-C-1104, 1129, 1130; TC-E-1104, 1126 |
| FR-112 empty states | TC-U-1142; TC-C-1135; TC-E-1111, 1125 |
| FR-113 phone fallback | TC-U-1137; TC-C-1136, 1137; TC-E-1118, 1129 |
| NFR-101 performance, no request | TC-U-1121, 1131, 1133; TC-C-1104, 1143, 1146; TC-E-1104, 1117 |
| NFR-102 lazy chunk, entry size | TC-U-1102, 1137, 1138; TC-C-1138, 1139, 1142; TC-E-1115, 1118, 1122 |
| NFR-103 accessibility | TC-U-1122..1124, 1127, 1129; TC-C-1109, 1121, 1123, 1124, 1125, 1126, 1128, 1137, 1141; TC-E-1107, 1111, 1112, 1113, 1114, 1127, 1129 |
| NFR-104 accuracy, same as Lanes | TC-U-1119, 1130; TC-C-1111, 1113, 1114; TC-E-1101, 1123, 1126; TC-A-1100, 1101 |
| NFR-105 privacy, no third party | TC-U-1103; TC-C-1120, 1132, 1139, 1140, 1143, 1144; TC-E-1116, 1124, 1130; TC-A-1102, 1104 |
| Constraints (no API, schema or domain change) | TC-A-1100, 1101, 1103; TC-C-1145 |
| UC-101 see a chain as a flow | TC-E-1100, 1105; TC-C-1129 |
| UC-102 move between chains | TC-E-1102, 1104, 1120; TC-C-1106, 1112 |
| UC-103 node to stock | TC-E-1106, 1107; TC-C-1121 |
| OQ-101 unknown chain | TC-U-1109, 1134; TC-C-1102, 1103; TC-E-1103 |
| OQ-102 Integrated and No position | TC-U-1116, 1117; TC-C-1116; TC-E-1105 |
| OQ-103 phone | TC-U-1137; TC-C-1136; TC-E-1118 |
| OQ-104 attribution kept | TC-C-1139; TC-E-1112, 1116 |
| OQ-105 list shows title, stocks, held only | TC-C-1108 |

## 8. Coverage matrix

| Area | Unit | API/Static/Build | Component | E2E | Covered |
|---|---|---|---|---|---|
| Happy path (draw, pick, open stock) | yes | - | yes | yes | yes |
| Address rules (bad view, unknown chain, kept, history) | yes | - | yes | yes | yes |
| Layout and boundaries (empty stage, 3 columns, 60 stocks) | yes | - | yes (DOM) | yes (pixels) | yes |
| Figures equal between views, exact decimals | yes | yes (contract) | yes | yes | yes |
| Ordering of lists and nodes | yes | - | yes | yes | yes |
| Read-only canvas | yes | static | yes | yes | yes |
| Keyboard, focus, pan-on-focus | yes | - | yes | yes | yes |
| Accessibility (axe, structure) | no | no | structure | axe light and dark | yes |
| Contrast (outline, arrows, ring, controls, attribution) | no | static (tokens) | no | measured both themes | yes |
| Reduced motion | yes | - | yes | yes | yes |
| Lazy chunk and entry size | yes | build | yes | network log | yes |
| Privacy, no third party, no new data out | yes | static | yes | network and log | yes |
| Rename and merge from the graph | yes | contract | yes | yes | yes |
| Phone fallback, resize 767/768 | yes | - | yes | yes | yes |
| Failure states (chunk fails, 404, 409, 5xx) | yes | - | yes | yes | yes |
| Empty states | yes | - | yes | yes | yes |
| Performance (NFR-101) | yes (model) | - | jsdom soft | real browser | yes |
| Two-user isolation | no | no | no | yes | yes |
| Security (markup, URL-special names) | no | static | yes | yes | yes |
| Console cleanliness | no | no | yes | yes | yes |
| Themes (dark) | no | static | no | yes | yes |
| Thai and English UI | no | no | no | no | not in scope: copy is English until the i18n slice lands; re-run with the catalogue when it does |

Counts: existing `TC-U-1100..1142` 43; new `TC-A` 5 (`1100..1104`); new `TC-C` 47
(`1100..1146`); new `TC-E` 31 (`1100..1130`). Total new 83.

## 9. Gaps, ambiguities and decisions for the owner

1. **FR-107 against `minZoom 0.2` on a large chain.** "The canvas SHALL fit the chain into view"
   cannot hold for a long stage. One stage of n stocks is `112 + 72n - 8` px tall (60 stocks:
   4,424 px, as the design's own estimate). At the floor of 0.2 that is about 885 px, which is
   taller than the 720 px canvas box, so the whole chain is not in view from about 48 stocks in a
   stage (720 / 0.2 = 3,600 px = 49 nodes). Either lower `minZoom`, widen the stage into columns
   for large stages, or word FR-107 as "as much as fits at the minimum zoom". TC-E-1109 pins the
   floor behaviour and logs the share in view.
2. **Explicit `view=lanes` and repeated parameters.** FR-101 says Lanes is never written and a bad
   value gets a note, but does not say whether `view=lanes` is bad. TC-C-1101 proposes accept
   silently and use the first value of a repeated parameter.
3. **Does `chain=` fold case before it is compared?** `readChainsView` reads it raw and
   `selectChain` "finds the keyed chain", but a hand-typed `chain=AI%20%26%20Semis` is a title,
   not a key. TC-C-1102 proposes comparing `chainKey(value)` so any spelling that folds to the
   chain works; the alternative is a not-in-view note for non-canonical keys.
4. **Empty `chain=`.** Not specified. Proposed: same as absent, no note.
5. **Contradiction on writing `chain` for the first chain.** FR-103 says picking a chain "writes
   `chain`"; design.md Address and T-002 remove `chain` when the pick is the first chain (and FR-103
   says nothing is written for the default). Also, FR-110 and TC-U-1140/1141 write
   `chain = chainKey(result.name)` after a rename: when the renamed chain is now the first chain
   the same removal rule should apply. After a 404 close or a rename hidden by a filter the stale
   address then shows the not-in-view note straight after the investor's own action
   (TC-C-1133, 1134, TC-E-1128 pin the proposal that the note shows). Bookmarks of the first chain
   are also unstable: a bookmark without `chain` follows whichever chain is first later.
6. **Refit after a filter shrinks the chain.** FR-107 refits only on a chain change (TC-U-1128
   pins that a same-key redraw does not refit), but a filter can take a stage from 60 stocks to 3
   and leave the canvas zoomed out to 0.2. TC-C-1127 pins the stated rule. Decide whether a change
   of bounds past some size should refit.
7. **NFR-101 measurements.** The 300 ms redraw does not say whether the cold first load of the
   lazy chunk counts. TC-E-1117 asserts the warm figure and logs the cold one. "No long task over
   50 ms while panning" is a CI-noise risk in a headless browser; the case asserts 100 ms and
   lists the rest. jsdom timings (TC-C-1146) are soft.
8. **No stored baseline for "the initial chunk SHALL not grow" (NFR-102).** The test needs the
   entry size before T-001. TC-C-1142 proposes recording it as a constant with the commit sha. The
   chains route chunk will grow (switch, list, header); only the entry and the Lanes load set are
   bounded.
9. **Focus ring on the chain list.** ux-design specifies `focus-visible:ring-2 focus-visible:ring-ring`
   for list links while the same document says the `ring` token was found faint (Thesis Log F-6)
   and uses a foreground outline for everything inside the canvas. TC-E-1112 measures it and
   expects a possible finding.
10. **API log keeps the `Referer` header.** `lib/logger.ts` serialises request headers and redacts
    only `authorization` and `cookie`. Same-origin API calls carry the full page address as
    `Referer`, so with this slice the chain name in `chain=` (and search text and filters, as
    already today) reach the API log. NFR-105 says no new data leaves the browser, which is true
    of the network, but the log is a destination. TC-A-1104 and TC-E-1130 pin it. Fix: redact
    `req.headers.referer` or set `Referrer-Policy: same-origin`/`no-referrer` on the page.
11. **Phone state mismatch.** At phone width the switch shows Graph pressed while Lanes is
    displayed (FR-113, ux-design). The note explains it, but `aria-pressed="true"` on Graph still
    asserts a view that is not shown. TC-C-1137 pins the note as the mitigation; the alternative
    is to press Lanes visually while keeping `view=graph` in the address.
12. **Tab order inside a three-column group.** ux-design says "each top to bottom", but stock
    nodes are DOM siblings in stock order, which fills the three columns row by row, so Tab moves
    left to right then down, not down each column. TC-C-1125 pins row by row. The pan-on-focus
    rule keeps the focused node visible either way.
13. **Share and value for Integrated and No position.** FR-104 asks for the value at cost and its
    share in every group header "with the same figures as Lanes". The Lanes view shows
    "1 stock · none held" for Integrated and no share. Cases assume the groups show what Lanes
    shows (count, held, value when valued, share only where `groupChains` gives one, TC-C-1113,
    1115); confirm.
14. **Example in the UX copy table.** "ASML Held ASML Holding US ฿441,234.00, Upstream" does not
    match VC-A (ASML is ฿62,050.00). Cases use the VC-A figure and the same order of words.
15. **A disabled control is exempt from contrast** (WCAG 1.4.3 and 1.4.11), so the zoom controls
    at the limit are checked for their name only (TC-E-1112, TC-C-1123).
16. **Not tested.** Thai UI copy (until the i18n slice lands), drag, edge editing, minimap, image
    export and threshold flags (out of scope), a graph on phones, a second canvas for all chains,
    stock-to-stock links, undo of a rename, React Flow 13 (design pins 12.12.1), print layout, and
    right-to-left layout.
