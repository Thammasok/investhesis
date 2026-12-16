---
version: 1.0
status: active
date: 2026-12-17
requires: dev-plan.md
---

# Test Cases: Portfolio Overview

Designed for T-004 and automated in T-005. Sources: [requirements.md](requirements.md) (FR-001..FR-012, NFR-001..NFR-006),
[design.md](design.md), [ux-design.md](ux-design.md) and [dev-plan.md](dev-plan.md). The unit contracts `TC-U-3100..3107`
(model and fold), `TC-U-3110..3116` (section and split cards) and `TC-U-3120..3124` (combined holdings) are the TDD contracts
inside the dev plan (T-001..T-003). They are **not repeated here**; the last table of "Traceability" maps them. This file adds
`TC-C-3130..3174` (component) and `TC-E-3175..3199` (E2E). There is **no `TC-A`**: the slice changes no route. The numbers
3130..3199 are used once across `TC-C` and `TC-E`, and none of them is a number the plan's `TC-U` ids use. Priority: P1 smoke
or a stated requirement, P2 regression, P3 edge. A case marked **blocked by R-n** needs an owner answer (see "Open questions
for the owner") and is not automated until `design.md` records it.

Note on levels: `TC-C` is anything rendered or computed in the web suite (jsdom, `renderApp(path, StubApi)`, or the pure
`overviewOf` / `foldSlices` called directly, marked "Component (model)"); `TC-E` is the real stack in a browser (supabase-mode
pair, `apiAs` to seed and read back, `fundFor` to fund portfolios). Every `TC-E` is P1 or P2 unless stated.

Today in every case is **2026-12-13** unless a row says otherwise. Money is shown as the app shows it (`formatMoney`: `$` and
`฿`, two places, average cost four places); the rate is `35` unless a case says otherwise.

## Step 0: System under test

| Part | What it is | Boundary and oracle |
|---|---|---|
| Model | `features/portfolios/overview/overview-model.ts` `overviewOf({ portfolios, stocks, rate })`, `fold-slices.ts` `foldSlices` (also behind `ringSlices`) | pure and exact (BigInt); `TC-U-3100..3107` for the main figures, `TC-C-3130..3139` for the boundaries |
| Loader | `portfolios-data.ts` `createPortfoliosLoader`: `GET /portfolios`, `GET /stocks`, `GET /settings` together; `revalidateUnlessQueryOnly` | `StubApi` records the requests |
| Section | `overview-section.tsx`, `overview-summary.tsx` (the `dl`), the rate text, the no-rate `Alert`, the held-unknown note, the counts | `renderApp("/portfolios", StubApi)` |
| Split cards | `split-card.tsx` twice (By portfolio, By currency and market): lazy `PortfolioRing` through `loadRing`, the legend table, Other collapsible, failed-chunk alert with Try again | same, with `loadRing` mocked |
| Holdings | `combined-holdings-table.tsx`, `holdings-overview-columns.tsx`, `-cells.tsx` on the shared `DataTable` (`tableId` `overview`), `ColumnsMenu`, `DataTablePagination`, the disclosure and `renderSubRow` | same |
| Address | `sort`, `dir`, `page` through `page-address.ts` with `replace`; defaults not written; `clampPage` | `renderApp` with a router, `location.search` and history length read back |
| Store | `data-table-store.ts` hidden table ids, `overview` added | `localStorage` |
| Catalogue | `portfolios` namespace `overview.*` (en, th), literal scan, native-element scan, budgets | Vitest static tests |
| Whole app | the same through a browser, the API and the database | Playwright, Chromium |

Out of the SUT: the API routes and their data (read-only here), the Weights ring of one portfolio (checked only as
"unchanged" after the `foldSlices` extraction), exchange-rate history, market value, Recharts and Radix internals, the
concentration settings dialog itself (only the link to it).

**Inputs:** `PortfolioSummary[]` (name, `costBasis`, `transactions`, `cash { THB, USD }`), `Stock[]` (`holding`, `portfolios`
rows `{ portfolioId, shares, averageCost, costCurrency }`, ticker, name, market), `usdThbRate` or null, the address
(`sort`, `dir`, `page`), keyboard and pointer events, the language, the theme, the viewport, the ring chunk's load result.
**Outputs:** the figures as text, the two rings and tables, the holdings rows and sub-rows, notes and alerts, the address,
the requests sent, focus, announcements, the bundle sizes. **Invariants:** exact decimals half up, no floats; the Total is
invested plus cash; the portfolio totals add up to the Total; the holdings' THB costs add up to Invested; a portfolio's
invested and cash equal its card's (FR-009); a stock held without amounts and without portfolio is in no figure (FR-008);
sorting, paging and expanding send nothing (FR-010); the canonical data (addresses, order, numbers) do not change with the
language; the user sees only their own rows.

## Step 1: Business flow

1. **See the whole picture** (UC-001): open `/portfolios`; the Total, its two parts, the rate used and the own-currency
   figures show before the cards.
2. **See where the money is** (UC-002): read the By portfolio and By currency rings and their tables.
3. **See everything held, once** (UC-003): read Combined holdings, sort, page, open a row to see its portfolios, follow a
   ticker or a portfolio link.
4. **Change the data and come back**: add cash or a trade, set the rate on `/concentration`, return; the page reads again.
5. Exceptions: no saved rate, held-unknown stocks, one portfolio, cash only, total zero, no portfolio at all, the ring chunk
   fails, a bad address, a read that fails, 360 px, keyboard only, Thai, dark theme, 9 and 50 portfolios, 51 and 500 stocks.

### Decision table 1: what a THB figure counts (oracle for the rate cases)

| Rule | Saved rate | USD amounts exist | Total / Invested / Cash | Rate text | Alert | Per-currency (own) figures | USD parts in By currency |
|---|---|---|---|---|---|---|---|
| R1 | yes | yes | USD x rate plus THB | shown | none | shown | value and share |
| R2 | yes | no | THB only (nothing to convert) | shown (FR-003; see R-2) | none | shown | 0.0 |
| R3 | no | yes | THB only | absent | shown with the link | shown with "(not counted)" on USD | `$... · not counted`, no share, no slice |
| R4 | no | no | THB only | absent | none (nothing is left out) | shown | 0.0 |

### Decision table 2: the cases of the Overview section (oracle for `TC-C-3145..3149`)

| Case | Portfolios | Money | Overview | Summary | Rings | Holdings card |
|---|---|---|---|---|---|---|
| S0 | none | | not shown, existing empty state | | | |
| S1 | 1 | cost and cash | shown | figures | one 100.0 slice each where parts exist | rows |
| S2 | 2+ | cash only | shown | Total = cash | By portfolio and By currency show cash parts | "No stocks held yet." |
| S3 | 2+ | none at all | shown | Total ฿0.00 | both "Nothing to split yet", tables not drawn | "No stocks held yet." |
| S4 | 2+ | only held-unknown stocks | shown | ฿0.00 and the note "N held stocks without amounts are not counted" | as S3 | as S2 |

### State transition of the holdings table (oracle for `TC-C-3157..3162`)

| From | Event | To | Effect on the address |
|---|---|---|---|
| default (cost THB, desc, page 1) | click a header | sorted by that column (numbers start descending, text ascending), page 1 | `?sort=<col>` or `&dir=` written; `page` dropped |
| sorted | click the same header | other direction | `dir` flips; page stays 1 |
| sorted | click back to the default sort | default | `sort` and `dir` removed |
| any page | Next, Previous, a page number | that page | `page=n` (not written for 1) |
| any | expand or collapse a row | same | none |
| any | open Columns, hide a column | same rows, fewer columns | none (localStorage) |
| address with a bad value | render | default for that value, a note | not rewritten |

## Step 2: Field specification (boundaries)

| Field | Rule (source) | Boundary values used |
|---|---|---|
| Share of a total | one decimal, half up, exact (FR-009, NFR-002) | 12.249, 12.25, 12.251, 0.05, 99.95, 100.0, 0.0, 53.58 |
| Money | two decimals half up at display only (NFR-002) | 2.0049, 2.0050, 34,528.105, 99,999,999,999,999.9999 |
| Average cost | four decimals half up (NFR-002, FR-006) | 1.00015 (cost 2.0003 over 2 shares), 3.3367, 506 |
| Rate | saved `usdThbRate`, up to 6 decimals (design) | null, "35", "34.5281", "34.528105" |
| Portfolios | 0, 1, 8, 9, 50 (plan) | 0, 1, 8, 9, 50 |
| Held stocks | 0, 1, 50, 51, 500 (plan) | 0, 1, 50, 51, 500; page size 50 |
| Stock in portfolios | 1 (no disclosure), 2, 3 (FR-007) | 1, 2, 3 |
| Held-unknown | 0, 1, 2 (FR-008) | 0, 1, 2 |
| `sort` | one of `ticker name market shares averageCost costOwn costThb weight` (design ADR-006) | each of the 8, `bogus`, `""`, `Ticker` |
| `dir` | `asc` or `desc` | `asc`, `desc`, `up`, `""` |
| `page` | integer 1..last (FR-006, `clampPage`) | 1, 2, last, last+1, 0, -1, `abc`, `2.5`, `1e2`, `""` |
| Language | `en`, `th` (FR-012) | en, th |
| Viewport | 360 px, 768 px (`sm`), 1024 px (`lg`), 1280 px | those |

### Datasets

**OV-A** is the dataset of the plan (rate 35, three portfolios, KO held-unknown). Its figures are in the plan's tables.

**OV-B (rounding, THB only, rate null, no cash).** B1: portfolio A holds X 1,225 @ 1.0000, portfolio B holds Y 8,775 @ 1.0000
(total 10,000: 12.25 and 87.75). B2: A 12,249 and B 87,751 (12.249 and 87.751). B3: A 12,251 and B 87,749.

**OV-C (average cost).** C1: stock Z (THB) held 1 @ 1.0001 in A and 1 @ 1.0002 in B (cost 2.0003 over 2 shares). C2: 1 @ 1.0001
in A and 1 @ 1.0001 in B. C3: Z held 1 @ 2.0050 in A only; C4: 1 @ 2.0049. C5: US stock W held 1000 @ 1.0000 (cost $1,000.00)
at rate `34.528105` (THB 34,528.105). C6: 0.5 @ 10.0000 in A and 0.25 @ 10.0000 in B (fractional shares). C7: THB stock V
held 1 @ 99,999,999,999,999.9999 (the largest the column takes; check against the schema in T-005).

**OV-D (no rate).** OV-A with `usdThbRate` null.

**OV-E (many portfolios).** E1: eight THB portfolios P1..P8, values 80, 70, ..., 10 (one cash deposit each). E2: nine
portfolios with totals 90, 80, ..., 10 (total 450; shares 20.0, 17.8, 15.6, 13.3, 11.1, 8.9, 6.7, 4.4 and Other 2.2). E3: 50
portfolios with totals 1..50 (total 1,275; the 8 shown 3.9, 3.8, 3.8, 3.7, 3.6, 3.5, 3.5, 3.4 add to 29.2, Other 70.8 from
42 members). E4: 50 portfolios of 100 each (2.0 each; Other 84.0). E5: eight portfolios and one with total 0 (a ninth,
left out of the ring, 0.0 % in the table).

**OV-F (held stocks).** F0: none held; F1: one; F50: fifty tickers `S001..S050`; F51: `S001..S051`; F500: `S001..S500`; each
held in one portfolio at 10 @ (100 + n) so costs are all distinct (ordered by n).

**OV-BIG (performance).** 50 portfolios (alternating USD and THB, cash 1,000 each in its currency), 500 stocks (250 US,
250 TH), 1,000 positions: stock `i` is held in portfolio `i mod 50` and in `(i + 17) mod 50`, 10 shares @ (10 + (i mod 97)),
so every stock merges two lines. Rate 35.

**OV-N (names).** Portfolios named `R&D <b>Main</b>`, `Main`, `main`, `Main` (a second one with the same name, another id),
`ลงทุนระยะยาว` and a 100-character name. Stock names `Müller & Söhne`, `ไทยออยล์`.

## Test cases

Format of every case: Priority, Level, Technique, Preconditions, Input, Expected output, Mock needed.

### Model boundaries

### TC-C-3130
**Priority:** P1 | **Level:** Component (model) | **Technique:** BVA
**Preconditions:** OV-B1, OV-B2 and OV-B3, rate null. **Mock needed:** none.
**Input:** `overviewOf` for each; then the page for B1.
**Expected:** B1 shares "12.3" and "87.8" (12.25 and 87.75 round half up; the legend adds to 100.1); B2 "12.2" and "87.8"; B3 "12.3" and
"87.7"; holdings weights the same pair in each; the page shows `12.3 %` and `87.8 %` in By portfolio and in the weight column.

### TC-C-3131
**Priority:** P1 | **Level:** Component (model) | **Technique:** BVA
**Preconditions:** OV-C1, OV-C2, rate null. **Mock needed:** none.
**Input:** `overviewOf` for each.
**Expected:** C1 shares "2.0000", costOwn "2.00" (2.0003), averageCost "1.0002" (1.00015 rounds half up); C2 averageCost "1.0001"; the
sub-lines show each portfolio's own average cost, `1.0001` and `1.0002`.

### TC-C-3132
**Priority:** P1 | **Level:** Component (model) | **Technique:** BVA
**Preconditions:** OV-C3, OV-C4, OV-C5 (rate "34.528105"). **Mock needed:** none.
**Input:** `overviewOf`, then render.
**Expected:** C3 cost shows `฿2.01` (2.0050 half up), C4 `฿2.00`; C5 costThb displays `฿34,528.11` (34,528.105 half up), the Total
`฿34,528.11` with no cash; the stored exact value is never rounded before the sum (two such rows add 69,056.21, not 69,056.22).

### TC-C-3133
**Priority:** P2 | **Level:** Component (model) | **Technique:** EP
**Preconditions:** OV-C6, OV-C7. **Mock needed:** none.
**Input:** `overviewOf`.
**Expected:** C6 shares "0.7500", costOwn "7.50", averageCost "10.0000". C7 costOwn displays `฿100,000,000,000,000.00` (a float
loses the last digits; the exact `99999999999999.9999` rounds half up to the next unit), no `NaN`, no `1e+`.

### TC-C-3134
**Priority:** P1 | **Level:** Component (model) | **Technique:** invariants
**Preconditions:** OV-A, OV-D, OV-B1, OV-BIG, and 20 generated datasets from a fixed seed (mixed currencies, fractional
shares, rate present and absent, cash-only portfolios). **Mock needed:** none.
**Input:** `overviewOf` for each.
**Expected:** for every dataset: total = invested + cash; the sum of `byPortfolio` totals = total; the sum of `holdings.costThb` =
invested; for each row the sum of `lines` shares and costs = the row's; each `byPortfolio.invested` = `cardFigures(p, rate).counted`;
the `byCurrency` THB values add to the total (both with and without a rate, counting only parts with a value).

### TC-C-3135
**Priority:** P1 | **Level:** Component (model) | **Technique:** BVA
**Preconditions:** OV-E1 (8 parts) and OV-E2 (9 parts). **Mock needed:** none.
**Input:** `foldSlices(parts, 8)`.
**Expected:** E1: 8 slices, no Other. E2: 8 named slices (20.0, 17.8, 15.6, 13.3, 11.1, 8.9, 6.7, 4.4; sum 97.8) and Other with
1 member at "2.2" (= 100.0 minus the shown tenths); the table, not the ring, lists all 9.

### TC-C-3136
**Priority:** P2 | **Level:** Component (model) | **Technique:** BVA, error guessing
**Preconditions:** OV-E3, OV-E4, OV-E5. **Mock needed:** none.
**Input:** `foldSlices` through `overviewOf`.
**Expected:** E3: 8 slices 3.9, 3.8, 3.8, 3.7, 3.6, 3.5, 3.5, 3.4 and Other (42 members) "70.8"; E4: eight slices of "2.0" and Other
(42 members) "84.0", equal parts ordered by key (**blocked by R-1** for which key); E5: the portfolio with total 0 is not a
slice, is a table row at "0.0", and Other still sums to the exact remainder.

### TC-C-3137
**Priority:** P1 | **Level:** Component | **Technique:** decision table (rule R3)
**Preconditions:** OV-D. **Mock needed:** `StubApi`.
**Input:** render `/portfolios`; read By portfolio.
**Expected:** Total `฿50,000.00`; Main 20.0 % (10,000 of 50,000) and Dime THB 80.0 % (40,000); Dime (USD cost, USD cash, nothing
counted) is a table row at `0.0 %` and has no slice; the ring has two slices. What Dime's invested, cash and total cells show
is **blocked by R-3**.

### TC-C-3138
**Priority:** P2 | **Level:** Component (model) | **Technique:** EP
**Preconditions:** stock ADBE held in three portfolios `Main`, `main`, `Dime` (two with the same name `Main` and different ids
in a second variant). **Mock needed:** none.
**Input:** `overviewOf(...).holdings[0].lines`.
**Expected:** three lines in portfolio name order (the order the cards use; **order of `Main` against `main` blocked by R-5**),
each line carries its own `portfolioId`, so two portfolios with the same name stay two lines with two links; shares and costs
of the lines add to the row's exactly.

### TC-C-3139
**Priority:** P2 | **Level:** Component (model) | **Technique:** BVA
**Preconditions:** OV-A plus 0, 1 and 2 held-unknown stocks (KO, and MSFT; one with `holding` null and no portfolios, which is
not held at all). **Mock needed:** none.
**Input:** `overviewOf` and render.
**Expected:** `heldUnknownCount` 0, 1, 2; the note is absent, "1 held stock without amounts is not counted.", "2 held stocks without
amounts are not counted."; the stock with `holding` null is not counted; the counts line (3 held stocks) and every figure and weight
are equal to the run without them; KO is in no row.

### Page and loader

### TC-C-3140
**Priority:** P2 | **Level:** Component | **Technique:** BVA
**Preconditions:** `StubApi` with 1 portfolio / 1 held stock / 1 trade; then 0 portfolios worth of cash only; then 2 / 2 / 2; then
142 trades. **Mock needed:** `StubApi`.
**Input:** render and read the counts line.
**Expected:** the English singular and plural forms are right ("1 portfolio · 1 held stock · 1 trade", "2 portfolios · 2 held
stocks · 2 trades", "0 held stocks", "142 trades"); in Thai the same line has no plural form.

### TC-C-3141
**Priority:** P1 | **Level:** Component | **Technique:** state
**Preconditions:** OV-A, `StubApi` recording requests. **Mock needed:** `StubApi` with deferred responses.
**Input:** open `/portfolios`; then create a portfolio through the cards' dialog; then navigate to `/stocks` and back.
**Expected:** the three reads start before any one of them is answered (in parallel); after the create the three are read again and
the overview counts 4 portfolios; going away and coming back reads the three again (once per visit); the saved rate changed on
`/concentration` shows on return.

### TC-C-3142
**Priority:** P1 | **Level:** Component | **Technique:** error guessing
**Preconditions:** OV-F51 (51 stocks) with a second language and `StubApi` recording. **Mock needed:** `StubApi`.
**Input:** sort by every sortable header twice, page 1 to 2 and back, expand and collapse a row, open and use the Columns menu,
change language, toggle the sidebar.
**Expected:** zero requests after the first three; no loader revalidation (the query-only change); no request on collapse.

### TC-C-3143
**Priority:** P2 | **Level:** Component | **Technique:** error guessing
**Preconditions:** `StubApi` makes `GET /stocks` answer 500; then `GET /settings` 500; then `GET /portfolios` 500; then a 401 on one.
**Mock needed:** `StubApi`. **Blocked by R-7** for the first two.
**Expected:** the page shows the route error (`RouteError`) or the page without an overview, never a half overview with wrong
figures; a 401 goes to sign-in like every other page; Try again reads the three again.

### TC-C-3144
**Priority:** P1 | **Level:** Component | **Technique:** security
**Preconditions:** OV-A with distinctive amounts, `StubApi` recording, spies on `console.*` and `fetch`. **Mock needed:** `StubApi`.
**Input:** open the page, sort, expand, hit Try again on a failed ring.
**Expected:** only `GET /portfolios`, `GET /stocks`, `GET /settings` go out (no write, no other origin, no `navigator.sendBeacon`,
no `image` request); no `console` call carries an amount, a share count or a portfolio name.

### TC-C-3145
**Priority:** P1 | **Level:** Component | **Technique:** decision table (S0)
**Preconditions:** `StubApi` with no portfolio, then one created from the empty state, then deleted again. **Mock needed:** `StubApi`.
**Input:** render, create, delete.
**Expected:** with none: the existing empty state, no Overview, no h2 "Overview", the cards area as before; after the first create: the
Overview shows above the card with Total `฿0.00`; after the delete: it is gone again; the old "Total ... across N portfolios" line
never shows.

### TC-C-3146
**Priority:** P2 | **Level:** Component | **Technique:** decision table (S1)
**Preconditions:** one portfolio Dime (OV-A's Dime), rate 35. **Mock needed:** `StubApi`.
**Input:** render.
**Expected:** By portfolio has one slice at `100.0 %` and its table row (kept); By currency has US stocks and USD cash; the counts line
says "1 portfolio"; the layout keeps the two cards.

### TC-C-3147
**Priority:** P2 | **Level:** Component | **Technique:** decision table (S2)
**Preconditions:** two portfolios, THB 100 cash in one, nothing held. **Mock needed:** `StubApi`.
**Input:** render.
**Expected:** Total `฿100.00`; By portfolio 100.0 % and 0.0 % (the empty one is a table row only); By currency THB cash `100.0 %` and the other
three `0.0 %`, only THB cash a slice; Combined holdings shows "No stocks held yet." in its card, no table, no pager.

### TC-C-3148
**Priority:** P1 | **Level:** Component | **Technique:** decision table (S3, S4)
**Preconditions:** two empty portfolios; then the same with KO held-unknown. **Mock needed:** `StubApi`.
**Input:** render.
**Expected:** Total `฿0.00`; both rings show their empty text "Nothing to split yet"; the two tables are not drawn; holdings show the empty text;
no division error and no `NaN %`; with KO the note says "1 held stock without amounts is not counted." What the By
currency card shows when the total is zero **only because USD is uncounted (no rate)** is **blocked by R-4**.

### TC-C-3149
**Priority:** P1 | **Level:** Component | **Technique:** decision table (rules R1..R4)
**Preconditions:** OV-A rate 35 (R1); a THB-only dataset with rate 35 (R2); OV-D (R3); a THB-only dataset with rate null (R4).
**Mock needed:** `StubApi`.
**Input:** render each.
**Expected:** per the decision table: the rate text "at ฿35.0000 per USD" style only when a rate is saved; the Alert "USD amounts are left out (no USD→THB rate)." only in R3;
in R3 the own-currency line reads "US stocks $7,990.00 (not counted)" and "USD cash $100.00 (not counted)" and the Thai amounts
read plain; in every rule the own-currency figures show; the By currency USD rows read "$7,990.00 · not counted" with no share in R3 only.

### TC-C-3150
**Priority:** P2 | **Level:** Component | **Technique:** error guessing
**Preconditions:** OV-D. **Mock needed:** `StubApi`. **Blocked by R-8** (how the link opens the setting).
**Input:** focus the "Set the rate" link and press Enter.
**Expected:** navigation to `/concentration` with the rate setting open and its field focused; Escape returns focus; the link is a real
link (`href`), works with the middle click.

### TC-C-3151
**Priority:** P3 | **Level:** Component | **Technique:** BVA
**Preconditions:** rate "35", "34.5281", "34.528105". **Mock needed:** `StubApi`.
**Input:** render each.
**Expected:** the rate text shows the rate as the rate setting shows it (same formatter): "35" as the setting shows it, `34.5281`, and
`34.528105` (**which places are shown is blocked by R-2**); the text is in the same element in Thai with `ต่อ USD`.

### Rings and split cards

### TC-C-3152
**Priority:** P1 | **Level:** Component | **Technique:** state
**Preconditions:** OV-A; `loadRing` mocked first pending, then rejecting, then rejecting again, then resolving. **Mock needed:** `loadRing`.
**Input:** render; wait; press Try again; again.
**Expected:** while pending each ring box is a `Skeleton` and the tables are already there; on failure both tables stay and each box shows
"The chart couldn't load." with Try again; each press calls `loadRing` once; after a second failure the alert stays; on success the ring
replaces the alert and focus moves to nothing odd (stays on the page); the failed state does not break the other card.

### TC-C-3153
**Priority:** P1 | **Level:** Component | **Technique:** accessibility
**Preconditions:** OV-A, ring loaded. **Mock needed:** `loadRing` real or fake `PortfolioRing`.
**Input:** inspect, then focus the Dime link in By portfolio, hover another entry.
**Expected:** each ring sits in a `figure` with a `figcaption` naming the card; the chart is `aria-hidden`; every figure a ring shows is
also in a table (text scan: all shares of the legend appear in the table text); focusing the Dime link makes its slice active and the centre
readout names Dime and `53.6 %`, announced once through `aria-live="polite"`; hover does the same; blur returns the readout to
the total.

### TC-C-3154
**Priority:** P2 | **Level:** Component | **Technique:** accessibility (keyboard)
**Preconditions:** OV-A. **Mock needed:** none.
**Input:** Tab through the By portfolio and By currency cards.
**Expected:** the By portfolio table's portfolio links are tab stops in table order; the By currency card has no tab stop (ux-design). FR-011 calls the
legend "the keyboard path": the two agree only if the By currency table is read in order (see R-9).

### TC-C-3155
**Priority:** P1 | **Level:** Component | **Technique:** BVA
**Preconditions:** OV-E1 (8), OV-E2 (9), OV-E3 (50). **Mock needed:** `loadRing`.
**Input:** render each; open and close Other.
**Expected:** 8 portfolios: no Other row or control; 9: Other with 1 member, a Collapsible whose button has `aria-expanded` false then true and lists
the member with its share; 50: Other with 42 members listed when open (scrollable, no layout break), all 50 rows in the table.

### TC-C-3156
**Priority:** P1 | **Level:** Component | **Technique:** EP
**Preconditions:** OV-A. **Mock needed:** none.
**Input:** read both tables, with a screen-reader reading order.
**Expected:** By portfolio headers Portfolio, Invested, Cash, Total, Share; Dime `฿175,000.00 ฿3,500.00 ฿178,500.00 53.6 %`, Main
`฿104,650.00 ฿10,000.00 ฿114,650.00 34.4 %`, Dime THB `฿34,500.00 ฿5,500.00 ฿40,000.00 12.0 %`; each name links to `/portfolios/<id>`; By currency
rows US stocks `$7,990.00 ฿279,650.00 83.9 %`, Thai stocks `฿34,500.00 ฿34,500.00 10.4 %`, USD cash `$100.00 ฿3,500.00 1.1 %`, THB cash
`฿15,500.00 ฿15,500.00 4.7 %`; both tables have a caption; the rows' order for By portfolio is **blocked by R-1**.

### Combined holdings

### TC-C-3157
**Priority:** P2 | **Level:** Component | **Technique:** state
**Preconditions:** OV-A. **Mock needed:** `StubApi`, `localStorage`.
**Input:** open Columns; hide Name and Cost THB; reload; open a portfolio detail holdings table.
**Expected:** Ticker has no checkbox (pinned, always shown); hidden columns persist for `tableId` `overview` and do not hide the same columns in
the portfolio holdings table or any other table; the sub-row still spans the visible box.

### TC-C-3158
**Priority:** P1 | **Level:** Component | **Technique:** BVA
**Preconditions:** OV-F0, F1, F50, F51, F500. **Mock needed:** `StubApi`.
**Input:** render; read the caption, the count and the pager; at F51 press Next; at F500 go to page 10, press Next, then request `?page=11`.
**Expected:** F0 "No stocks held yet." and no pager; F1 `1–1 of 1`; F50 `1–50 of 50`, Next disabled; F51 `1–50 of 51` then page 2 `51–51 of 51`
with one row; F500 ten pages, page 10 `451–500 of 500`, Next disabled; `?page=11` shows page 10 with the page note and no rewrite; the card title
counts held stocks ("Combined holdings (500)").

### TC-C-3159
**Priority:** P1 | **Level:** Component | **Technique:** EP
**Preconditions:** OV-A plus 60 generated stocks; **blocked by R-5** for Name, Market, Average cost and Cost (own currency) across currencies.
**Mock needed:** `StubApi`.
**Input:** click each of the 8 headers once and twice.
**Expected:** numbers start descending and text ascending; the second click flips; `aria-sort` is `ascending`, `descending` or absent only on
the sorted header; ties break by ticker; across pages the whole set is sorted (page 2 continues page 1); Ticker, Shares, Cost THB and Weight
cases are deterministic now (Shares and Weight are numbers; Ticker is text); the sort is stable on a repeat click.

### TC-C-3160
**Priority:** P1 | **Level:** Component | **Technique:** BVA, error guessing
**Preconditions:** OV-F51; `StubApi`; a router with history length read. **Mock needed:** `StubApi`.
**Input:** open each address: `?sort=bogus`, `?sort=`, `?sort=Ticker`, `?dir=up`, `?sort=ticker&dir=`, `?page=0`, `?page=-1`, `?page=abc`, `?page=2.5`,
`?page=1e2`, `?page=`, `?page=3`, `?page=2&foo=1`.
**Expected:** a bad `sort` or `dir` gives the default value for that part and a note; a bad `page` (0, -1, abc, 2.5, 1e2, empty) gives
page 1 and the page note; `page=3` gives page 2 (the last) with the note; none of them rewrites the address; `foo=1` is left as it is; no
exception.

### TC-C-3161
**Priority:** P1 | **Level:** Component | **Technique:** state transition
**Preconditions:** OV-F51 on `?page=2`. **Mock needed:** `StubApi`, memory router.
**Input:** click Name; click Name; click the default sort header (Cost THB) until it is the default; page to 2; reload the address.
**Expected:** the first click gives `?sort=name` (page dropped), the second `?sort=name&dir=desc`; returning to Cost THB descending
removes `sort` and `dir`; page 1 is never written; every change is `replace` (history length unchanged); reloading the address keeps sort
and page; the sort resets the page to 1 each time.

### TC-C-3162
**Priority:** P1 | **Level:** Component | **Technique:** state transition
**Preconditions:** OV-A plus a stock in three portfolios; **what a sort or page does to an expanded row is blocked by R-6**. **Mock needed:** `StubApi`.
**Input:** open two disclosures; collapse one; press Space and Enter; Tab to a disclosure of a row that is not expanded.
**Expected:** two rows can be open at once; each button has `aria-expanded` and `aria-controls` that names an element that exists only while open; its
name is "Show portfolios of ADBE" and changes when open; Enter and Space both toggle; focus stays on the button; the lines of each row add up to
the row's shares and cost; a one-portfolio row (PTT) has no disclosure and shows `Dime THB` under its ticker; the address does not change;
the lines are links to each portfolio.

### TC-C-3163
**Priority:** P2 | **Level:** Component | **Technique:** error guessing
**Preconditions:** OV-N in English and in Thai. **Mock needed:** `StubApi`.
**Input:** render and read names in By portfolio, the holdings sub-lines and the one-portfolio row.
**Expected:** every name is shown as typed (FR-012): `R&D <b>Main</b>` is text, no element is injected, no double escaping (`&amp;`); the
two `Main` portfolios are two links with different `href`; the 100-character name truncates without making the page scroll sideways and
has the full name as its accessible name or title; Thai names stay Thai in the English UI and English names stay English in the Thai UI.

### TC-C-3164
**Priority:** P1 | **Level:** Component | **Technique:** decision table (rule R3)
**Preconditions:** OV-D. **Mock needed:** `StubApi`.
**Input:** read the holdings and expand ADBE.
**Expected:** ADBE and AAPL show `—` in Cost THB and Weight; their shares, average cost and cost in USD show; PTT weight `100.0`; the expanded
lines still show each portfolio's cost in USD; the sort by Cost THB puts the `—` rows last both ways (see `TC-U-3122`); the footer or the
caption makes no claim of a total over the rows.

### TC-C-3165
**Priority:** P1 | **Level:** Component | **Technique:** accessibility (keyboard)
**Preconditions:** OV-A with a no-rate variant. **Mock needed:** `StubApi`, `loadRing` fake.
**Input:** Tab from the page title with user-event.
**Expected:** in order: New portfolio, the Set the rate link (when shown), each By portfolio link, Columns, the table box, the sort headers, each
disclosure and link in row order, pagination, then the cards; no trap; Enter on a sort header sorts; Space and Enter on a disclosure
toggle; every stop has a visible focus (the `focus-visible` class) and an accessible name.

### Thai and catalogue

### TC-C-3166
**Priority:** P1 | **Level:** Component | **Technique:** EP
**Preconditions:** OV-A in Thai (`renderInThai`) and the catalogues. **Mock needed:** `StubApi`.
**Input:** read the section and run the catalogue checks.
**Expected:** every `overview.*` key exists in `en` and `th`, none is empty, and the placeholders (`{{rate}}`, counts) match; the section
reads "ภาพรวม", "รวมทั้งหมด", "ลงทุนตามต้นทุน", "เงินสด", "ตามพอร์ต", "ตามสกุลเงินและตลาด", "ไม่ได้นับ", the rate text "ที่อัตรา ฿35.0000 ต่อ USD"
style, and the disclosure's aria name in Thai; amounts keep the app's number format (`฿333,150.00`, `$7,990.00`); `USD`, `THB`, tickers stay.

### TC-C-3167
**Priority:** P2 | **Level:** Component | **Technique:** error guessing
**Preconditions:** OV-F51 in English then Thai. **Mock needed:** `StubApi`.
**Input:** sort by Name, page 2.
**Expected:** the row order, the address (`?sort=name&page=2`) and the numbers are identical in both languages (canonical data does not change with the
language); only labels differ.

### TC-C-3168
**Priority:** P1 | **Level:** Component | **Technique:** accessibility
**Preconditions:** OV-A, all states of ux-design (full, no rate, held-unknown, one portfolio, cash only, total zero, ring failed, row expanded). **Mock needed:** `StubApi`, `loadRing`.
**Input:** axe in jsdom (no contrast) and a structure read.
**Expected:** zero axe violations in every state, in English and Thai; one `section` named by "Overview" (`aria-labelledby`), an h2 and h3s in order (no
skipped level); the summary is a `dl`; the three tables have captions ("Combined holdings of all portfolios" for holdings); the ring figures
have captions; the disclosures have names; the Alert has a role; nothing relies on colour (every swatch is `aria-hidden` and has its text).

### Static and budget

### TC-C-3169
**Priority:** P1 | **Level:** Component (static) | **Technique:** rule scan
**Preconditions:** the repository. **Mock needed:** none.
**Input:** the web suite's `native-element-scan` and literal scans.
**Expected:** the new files add no native `<button>`, `<input>`, `<select>`, `<textarea>`, `<label>`, `<table>` or `<dialog>` and no new allowlist
entry (the legend tables are the shadcn `Table`: see gap G-3); no literal English or Thai text outside `t()`; no `style=` colours outside the chart tokens.

### TC-C-3170
**Priority:** P1 | **Level:** Component (build) | **Technique:** budget
**Preconditions:** `pnpm build` output. **Mock needed:** none.
**Input:** the static build tests (as `ring-build.test.ts`, `ring-fence.test.ts`, `i18n/build-cases.test.ts`).
**Expected:** the entry chunk is at most 136,000 B gzip (report the number); the catalogues at most 72 kB; the overview code and `overviewOf` are in the `portfolios` route
chunk and not in the entry chunk; Recharts is imported by the one ring chunk only (one importer); the ring chunk is still one file; the totals are reported
in the task note and a budget is never raised here.

### TC-C-3171
**Priority:** P1 | **Level:** Component (static) | **Technique:** rule scan
**Preconditions:** the sources. **Mock needed:** none.
**Input:** scan `overview-model.ts`, `fold-slices.ts` and the overview components.
**Expected:** no `Number(`, `parseFloat`, `parseInt` on an amount, `toFixed`, `Math.round` of an amount or a float literal in arithmetic, in the model and the fold (the
ring's angle is made by the component, outside these files); `ringSlices` calls `foldSlices` (no second copy of the rule).

### Timing

### TC-C-3172
**Priority:** P1 | **Level:** Component (timing) | **Technique:** performance
**Preconditions:** OV-BIG, in `TIMING_FILES`; 20 runs after 3 warm-ups. **Mock needed:** none.
**Input:** time `overviewOf` and the sort of the 500 rows.
**Expected:** the median and the 95th percentile of `overviewOf` stay under 200 ms (NFR-001), logged; the figure check is exact (Σ invariants of `TC-C-3134`) so that a
fast wrong answer fails.

### TC-C-3173
**Priority:** P1 | **Level:** Component (timing) | **Technique:** performance
**Preconditions:** OV-BIG rendered in jsdom, in `TIMING_FILES`, on a quiet machine. **Mock needed:** `StubApi`.
**Input:** click a header; press Next; open a disclosure.
**Expected:** each redraw is done within 100 ms (NFR-001; jsdom is slower than a browser, so the real check is `TC-E-3194`); no request.

### TC-C-3174
**Priority:** P1 | **Level:** Component | **Technique:** regression, invariants
**Preconditions:** OV-A, OV-D. **Mock needed:** `StubApi`.
**Input:** compare each card's text with the By portfolio table.
**Expected:** each card's invested and cash equal the row's (`฿175,000.00`, `฿3,500.00` for Dime); the cards keep their order, actions and the Cash line; the
detail page Weights ring still passes its Portfolios v1.2 tests after the `foldSlices` extraction (run `portfolio-ring-model.test.ts` unchanged); the header total line is absent.

### End to end

### TC-E-3175
**Priority:** P1 | **Level:** E2E | **Technique:** use case
**Preconditions:** fresh user; `seedOvA` through `apiAs` (three portfolios, `fundFor`, rate 35 in settings, KO held-unknown). **Mock needed:** none.
**Input:** sign in, open `/portfolios`.
**Expected:** the h2 "Overview"; Total `฿333,150.00`, "Invested at cost ฿314,150.00 · Cash ฿19,000.00", "at ฿35.0000 per USD" style rate text; own figures `$7,990.00`,
`฿34,500.00`, `$100.00`, `฿15,500.00`; "3 portfolios · 3 held stocks · 8 trades"; the note for 1 held stock; By portfolio 53.6 / 34.4 / 12.0 and By currency
83.9 / 10.4 / 1.1 / 4.7; holdings ADBE, PTT, AAPL with ADBE `15`, `$506.0000`, `$7,590.00`, `฿265,650.00`, `84.6`; the cards below.

### TC-E-3176
**Priority:** P1 | **Level:** E2E | **Technique:** state, invariants
**Preconditions:** `seedOvA`. **Mock needed:** none.
**Input:** compare each card with the table; then add THB 1,000 cash to Main through the API and a buy through the UI; go to `/stocks` and back.
**Expected:** each card's invested and cash equal its row; after the changes and a return the Total and the shares have moved by exactly those amounts (not before the return: the page reads
once per visit) and still add up; reloading gives the same.

### TC-E-3177
**Priority:** P1 | **Level:** E2E | **Technique:** state
**Preconditions:** OV-D through the API (rate not set). **Mock needed:** none.
**Input:** open `/portfolios`; press Set the rate (**the destination is blocked by R-8**); save 35 in the settings; return.
**Expected:** first the Alert, "not counted" on USD, no rate text and Total `฿50,000.00`; after the save and return `฿333,150.00`, the rate text and no Alert; the rate setting and its
place are unchanged.

### TC-E-3178
**Priority:** P1 | **Level:** E2E | **Technique:** state transition
**Preconditions:** 51 stocks held (OV-F51) and OV-A's portfolios. **Mock needed:** none.
**Input:** sort by Ticker, then Ticker again, go to page 2, reload, press Back, open the address as a bookmark.
**Expected:** the address follows `TC-C-3161`; reload and bookmark show the same rows; Back leaves `/portfolios` (replace adds no history); the row counts read `1–50 of 51` and `51–51 of 51`;
a typed `?page=9` shows the last page and the note.

### TC-E-3179
**Priority:** P1 | **Level:** E2E | **Technique:** use case
**Preconditions:** `seedOvA`. **Mock needed:** none.
**Input:** press the ADBE disclosure with the keyboard (Enter, then Space); click the `Dime` line link; go back; click the ADBE ticker; go back; click `Dime` in By portfolio.
**Expected:** two lines (Dime 10 `$500.0000` `$5,000.00`, Main 5 `$518.0000` `$2,590.00`) with `aria-expanded` true then false; links open `/portfolios/<id>`, `/stocks/<id>`, `/portfolios/<id>`;
PTT has no disclosure; focus stays on the disclosure after each toggle.

### TC-E-3180
**Priority:** P1 | **Level:** E2E | **Technique:** error guessing
**Preconditions:** `seedOvA` plus 51 stocks; Playwright request log. **Mock needed:** none.
**Input:** open the page; sort twice, page, expand, Columns.
**Expected:** the log holds exactly one `GET /api/portfolios`, one `GET /api/stocks`, one `GET /api/settings` for the visit and nothing else to the API after them (FR-010); no other call
to the API.

### TC-E-3181
**Priority:** P1 | **Level:** E2E | **Technique:** security
**Preconditions:** users A (`seedOvA`) and B (one portfolio, THB 500 cash), distinctive amounts. **Mock needed:** none.
**Input:** open `/portfolios` as A, then as B (separate contexts); log every request.
**Expected:** B sees `฿500.00`, one portfolio, no ADBE or KO and none of A's names or amounts; A sees only A's; all requests of both go to the app's own origin; no third-party
host, beacon or font/image request is added by the section; no request body leaves the page except sign-in.

### TC-E-3182
**Priority:** P1 | **Level:** E2E | **Technique:** decision table (S0..S4)
**Preconditions:** fresh users. **Mock needed:** none.
**Input:** open with no portfolio; create the first; add cash only; empty portfolios; mark KO held without amounts; delete the last portfolio.
**Expected:** S0 shows the unchanged empty state; after creating, Overview with `฿0.00`; cash-only shows the THB cash slice and "No stocks held yet."; the held-unknown note and its count; after
deleting the last portfolio the Overview is gone. Each state is visited once in `OV_STATES`.

### TC-E-3183
**Priority:** P1 | **Level:** E2E | **Technique:** fault injection
**Preconditions:** `seedOvA`. **Mock needed:** the ring chunk request aborted with `page.route`.
**Input:** open the page with the ring chunk blocked; then allow it and press Try again.
**Expected:** both tables are there with all figures; each ring box shows "The chart couldn't load." and Try again; after unblocking and one press the rings draw and the tables are unchanged; no
page error.

### TC-E-3184
**Priority:** P1 | **Level:** E2E | **Technique:** BVA
**Preconditions:** OV-E2 (9 portfolios through the API) and OV-E3 (50 by SQL). **Mock needed:** none.
**Input:** open each; open Other.
**Expected:** 9: 8 slices and an Other with 1 member; 50: Other lists 42 members; the table has 50 rows; the shares match `TC-C-3135`, `TC-C-3136`; the page keeps its layout and does not scroll sideways.

### TC-E-3185
**Priority:** P2 | **Level:** E2E | **Technique:** BVA
**Preconditions:** OV-F50, F51, F500 (by SQL). **Mock needed:** none.
**Input:** open each; page to the last; sort by Weight.
**Expected:** the counts and ranges of `TC-C-3158`; the last page of 500 shows `451–500 of 500`; Weight sorts descending first; the stocks are in cost order by default.

### TC-E-3186
**Priority:** P1 | **Level:** E2E | **Technique:** use case
**Preconditions:** `seedOvA` with the language set to Thai. **Mock needed:** none.
**Input:** the journey of `TC-E-3175` and `TC-E-3179`.
**Expected:** every label in Thai (no English except `USD`, `THB`, tickers, names); the same figures and the same order as in English; the addresses carry `sort=ticker`, not a Thai word; the rate
text reads `ต่อ USD`; sort, expand and links work.

### TC-E-3187
**Priority:** P1 | **Level:** E2E | **Technique:** responsive
**Preconditions:** `seedOvA` with a long name; 360 px wide. **Mock needed:** none.
**Input:** open the page; scroll the holdings box sideways; expand a row.
**Expected:** the figures stack in one column; each ring is above its table; the page has no horizontal scroll (`scrollWidth` equals `clientWidth`); the holdings box scrolls inside itself and Ticker
stays pinned while the other columns move; Name is hidden below `sm`; at 768 px the own figures are two columns and at 1024 px the split cards sit side by side.

### TC-E-3188
**Priority:** P1 | **Level:** E2E | **Technique:** accessibility (keyboard)
**Preconditions:** `seedOvA`. **Mock needed:** none.
**Input:** keyboard only: Tab through the page, sort with Enter, expand with Space, page with Enter, follow a link.
**Expected:** the order of `TC-C-3165`; focus is always visible and never lost on a toggle or a sort; no trap; every control is reachable and operable.

### TC-E-3189
**Priority:** P1 | **Level:** E2E | **Technique:** accessibility
**Preconditions:** `OV_STATES` (full, no rate, held-unknown, one portfolio, cash only, total zero, ring failed, a row expanded, 360 px), four variants each (light, dark, Thai light, Thai dark); states that write data are `fresh: true`. **Mock needed:** none.
**Input:** the a11y walker.
**Expected:** axe finds no violation in any state and variant.

### TC-E-3190
**Priority:** P1 | **Level:** E2E | **Technique:** accessibility (contrast)
**Preconditions:** the same states and variants. **Mock needed:** none.
**Input:** `e2e/lib/contrast.ts` on text, the muted text, the "not counted" suffix, links, the Alert, active legend rows and the swatches against `--card`.
**Expected:** text at least 4.5:1, large text and chart colours at least 3:1, in light, dark, Thai light and Thai dark; the swatches are never the only carrier of meaning.

### TC-E-3191
**Priority:** P2 | **Level:** E2E | **Technique:** responsive
**Preconditions:** the same states. **Mock needed:** none.
**Input:** the responsive walker at 360 px.
**Expected:** no sideways scroll in any state; nothing is cut off; touch targets of the disclosure and the pager are at least 24 px.

### TC-E-3192
**Priority:** P1 | **Level:** E2E | **Technique:** BVA
**Preconditions:** OV-B1, OV-C1, OV-C5 through the API (rate "34.528105" where needed). **Mock needed:** none.
**Input:** open `/portfolios`.
**Expected:** the figures of `TC-C-3130..3132` appear on the real stack (`12.3 %`, `87.8 %`, `1.0002`, `฿34,528.11`); the sums use the exact values, not the rounded ones.

### TC-E-3193
**Priority:** P3 | **Level:** E2E | **Technique:** accessibility
**Preconditions:** `seedOvA`, reduced motion emulated. **Mock needed:** none.
**Input:** toggle a disclosure; hover a legend row; open Other.
**Expected:** no transition runs (the chevron turns at once, the ring does not animate); the same with motion allowed is checked by `motion-reduce:transition-none` being present.

### TC-E-3194
**Priority:** P1 | **Level:** E2E (final spec `ov-perf`) | **Technique:** performance
**Preconditions:** OV-BIG by `seedOvBig`; `e2e/lib/quiet.ts` waits for a quiet CPU; one worker. **Mock needed:** none.
**Input:** open `/portfolios` and measure from the data being loaded to the overview shown (an app performance mark); then sort, page, expand, 10 times each.
**Expected:** the overview is shown within 200 ms of the data and each redraw within 100 ms (95th percentile logged; the figures read as correct); `machine quiet` is logged. A figure is
recorded in `docs/overview/performance-baseline.md`.

### TC-E-3195
**Priority:** P1 | **Level:** E2E (final scan `zz-api-logs`) | **Technique:** security
**Preconditions:** the specs above run with distinctive amounts (for example `7654321.1234`) and names. **Mock needed:** none.
**Input:** the whole-log scan after every other spec.
**Expected:** no amount, share count, cost or portfolio name from the overview data appears in the API log (NFR-003); the scan fails if one does (it only runs in the final project).

### TC-E-3196
**Priority:** P2 | **Level:** E2E | **Technique:** error guessing
**Preconditions:** `seedOvA`. **Mock needed:** none.
**Input:** visit the page, sort, expand, switch language and theme; collect `console` and `pageerror`.
**Expected:** no error, no React warning (keys, act, controlled input), no failed request.

### TC-E-3197
**Priority:** P1 | **Level:** E2E | **Technique:** budget
**Preconditions:** the built preview or the dev servers with request log. **Mock needed:** none.
**Input:** open `/stocks`, then `/portfolios`.
**Expected:** on `/stocks` no overview or ring chunk is requested; on `/portfolios` the route chunk loads once and the ring chunk after it (lazy); a second visit reads them from cache.

### TC-E-3198
**Priority:** P2 | **Level:** E2E | **Technique:** regression
**Preconditions:** `seedOvA`. **Mock needed:** none.
**Input:** from the cards: create, rename and delete a portfolio; open a portfolio's Weights ring and its Cash tab.
**Expected:** the cards, their actions and the detail page work as before; the Weights ring (now on `foldSlices`) shows the same slices as in Portfolios v1.2; the Overview follows each change after the
page's own reload.

### TC-E-3199
**Priority:** P3 | **Level:** E2E | **Technique:** error guessing
**Preconditions:** a signed-in user whose session is cleared. **Mock needed:** none.
**Input:** reload `/portfolios`; a read answers 401.
**Expected:** the sign-in page like every other page (same guard); no partial overview shows.

## Coverage matrix

| Test area | Unit (plan) | Component | E2E | Covered? |
|---|---|---|---|---|
| Happy path | 3100..3103, 3110, 3113, 3120 | 3156, 3174 | 3175, 3176 | yes |
| Rounding and exactness | 3101, 3102, 3105 | 3130..3134, 3171 | 3192 | yes |
| Rate present and absent | 3104, 3112, 3122 | 3137, 3149..3151, 3164 | 3177 | yes (R-2, R-8) |
| Many portfolios (Other) | 3107 | 3135, 3136, 3155 | 3184 | yes (R-1) |
| Held stocks, pages | 3121, 3124 | 3158, 3160, 3161 | 3178, 3185 | yes |
| Held-unknown, empty, cash only, total zero | 3106, 3115 | 3139, 3145..3148 | 3182 | yes (R-4) |
| Sorting | 3121, 3122 | 3159 | 3178 | yes (R-5) |
| Expanding | 3123 | 3162 | 3179 | yes (R-6) |
| Address | 3121, 3124 | 3160, 3161 | 3178 | yes |
| Requests | 3111 | 3141..3144 | 3180, 3181 | yes (R-7) |
| Ring and chunk | 3114 | 3152..3155 | 3183 | yes |
| Names and Thai | 3116 | 3163, 3166, 3167 | 3186 | yes |
| Accessibility, keyboard | | 3154, 3165, 3168 | 3188..3190, 3193 | yes |
| Responsive 360 px | | | 3187, 3191 | yes |
| Performance | | 3172, 3173 | 3194 | yes |
| Security, privacy | | 3144 | 3181, 3195 | yes |
| Bundle | | 3169..3171 | 3197 | yes |
| Auth | | 3143 | 3199 | yes |

## Traceability

### Requirements to cases

| Requirement | Cases |
|---|---|
| FR-001 | TC-C-3145, 3146, 3174; TC-E-3175, 3182, 3198 |
| FR-002 | TC-C-3140, 3147, 3148; TC-E-3175 |
| FR-003 | TC-C-3149, 3150, 3151; TC-E-3177 |
| FR-004 | TC-C-3136, 3137, 3155, 3156; TC-E-3175, 3184 |
| FR-005 | TC-C-3149, 3156; TC-E-3175 |
| FR-006 | TC-C-3157..3161, 3164; TC-E-3178, 3185 |
| FR-007 | TC-C-3138, 3162; TC-E-3179 |
| FR-008 | TC-C-3139, 3148; TC-E-3175, 3182 |
| FR-009 | TC-C-3130, 3134, 3174; TC-E-3176, 3192 |
| FR-010 | TC-C-3141, 3142; TC-E-3180 |
| FR-011 | TC-C-3152..3155; TC-E-3183 |
| FR-012 | TC-C-3163, 3166, 3167; TC-E-3186 |
| NFR-001 | TC-C-3172, 3173; TC-E-3194 |
| NFR-002 | TC-C-3130..3134, 3171; TC-E-3192 |
| NFR-003 | TC-C-3144; TC-E-3181, 3195 |
| NFR-004 | TC-C-3153, 3154, 3165, 3168; TC-E-3188..3190, 3193 |
| NFR-005 | TC-E-3187, 3191 |
| NFR-006 | TC-C-3170; TC-E-3197 |

### Plan unit contracts to cases

| TC-U (plan) | Also exercised by |
|---|---|
| 3100 | TC-C-3134, 3140; TC-E-3175 |
| 3101 | TC-C-3130, 3134, 3156, 3174 |
| 3102 | TC-C-3149, 3156 |
| 3103 | TC-C-3138, 3162; TC-E-3175 |
| 3104 | TC-C-3137, 3149, 3164; TC-E-3177 |
| 3105 | TC-C-3131; TC-E-3192 |
| 3106 | TC-C-3147, 3148 |
| 3107 | TC-C-3135, 3136, 3155 |
| 3110 | TC-C-3145, 3174; TC-E-3175 |
| 3111 | TC-C-3141, 3142; TC-E-3180 |
| 3112 | TC-C-3149, 3150; TC-E-3177 |
| 3113 | TC-C-3156 |
| 3114 | TC-C-3152; TC-E-3183 |
| 3115 | TC-C-3139, 3145, 3148 |
| 3116 | TC-C-3166; TC-E-3186 |
| 3120 | TC-C-3158, 3159; TC-E-3185 |
| 3121 | TC-C-3160, 3161; TC-E-3178 |
| 3122 | TC-C-3164 |
| 3123 | TC-C-3162; TC-E-3179 |
| 3124 | TC-C-3160 |

## Open questions for the owner

None is guessed. Each blocks the cases named; the cases are written and are not automated until `design.md` records the answer.

1. **R-1: order and tie key of By portfolio.** The requirements do not say how the By portfolio table is ordered (the plan's `TC-U-3113` lists Dime, Main, Dime THB, which is both
   largest first and perhaps creation order), nor which key breaks a tie for `foldSlices` of portfolios (id, name, creation). Blocks `TC-C-3136` (E4), `TC-C-3156`.
2. **R-2: how the rate is shown** next to the total when it has more than four places (`34.528105`), and whether it shows when a rate is saved but no USD amount exists (FR-003 says "the rate used";
   with no USD amount none is used). Blocks `TC-C-3151` and decision rule R2.
3. **R-3: no saved rate, a portfolio whose money is all USD.** FR-004 lists a portfolio with total zero at 0.0 %; do its invested, cash and total cells show `฿0.00` or "not counted" / `—` (as
   the currency table does)? Blocks `TC-C-3137`.
4. **R-4: total zero because USD is uncounted.** The ux-design says a zero Total shows "Nothing to split yet" and no tables, and also that By currency shows the USD rows as "$... · not counted" with no
   rate. With only USD money and no rate both apply. Which shows? Blocks `TC-C-3148` (second part).
5. **R-5: sort rules for Name, Market, Average cost and Cost (own currency).** Name collation (case, Thai against Latin), and whether average cost and own-currency cost sort across USD and THB rows by
   their raw numbers or by THB. The line order of portfolios with equal names in different case. Blocks `TC-C-3138`, `TC-C-3159`.
6. **R-6: expanded rows after a sort, a page change or a language change.** Component state is not in the address; does an open row stay open when its row moves, and when it leaves the page? Blocks
   `TC-C-3162`.
7. **R-7: a read that fails.** The loader now makes three reads; if `GET /stocks` or `GET /settings` fails while `GET /portfolios` works, does the page show the route error or the cards without an
   overview? Blocks `TC-C-3143`.
8. **R-8: the link "Set the rate".** The rate setting lives in a local-state dialog on `/concentration` (`settingsFocus`); the design adds no address parameter or router state to open it
   from `/portfolios`. How does the link open it? Blocks `TC-C-3150`, `TC-E-3177` (the link step).
9. **R-9: keyboard path of By currency.** FR-011 calls the legend and table "the keyboard path"; the ux-design gives the By currency card no tab stop. Is a card with no stop acceptable, or does its
   table need a stop? (`TC-C-3154` follows the ux-design.)

## Gaps and risks

- **G-1 (Total null or zero).** The design's `Overview.total` is `Money | null` "null only when nothing counted", while `TC-U-3106` and the ux-design expect `0` and `฿0.00`. The cases use `฿0.00`;
  the type should say so.
- **G-2 (page size).** FR-006 says "paged like the app's other data tables" and gives no size; the page size 50 is in the plan and ux-design only. The cases use 50.
- **G-3 (native tables).** ux-design describes the legend as a `table`; `.claude/rules/web-ui.md` and the native-element scan need the shadcn `Table`. `TC-C-3169` assumes the shadcn one.
- **G-4 (word "shares").** FR-009 uses "Shares" for both a percentage and a share count; the cases say "share" for the percentage and "shares" for stock counts.
- **G-5 (`TC-C-3133` limit).** The largest price the holdings column takes was not confirmed against the migration; T-005 checks it and lowers the case if the column is narrower.
- Two measurements depend on a quiet machine (`TC-C-3172`, `3173`, `TC-E-3194`); the jsdom one is a smoke check, the browser one is the NFR-001 evidence.
- No requirement or NFR is left without a case. The slice has no API or database case by design; privacy is checked by the request log and the whole-log scan (`TC-E-3195`).
