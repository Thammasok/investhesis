---
version: 1.0
status: active
date: 2026-12-13
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Portfolio Overview

This plan builds [requirements.md](requirements.md) to the specs in [design.md](design.md) and
[ux-design.md](ux-design.md). Every engineering task follows `.claude/rules/test-gate.md`: develop
the task (using `pnpm test:quick` along the way), run the full **Investhesis gate** from
`CLAUDE.md`, commit, and move the task to `review`. The gate commands are
`pnpm db:start && pnpm db:reset`, `pnpm test:supabase`, `pnpm lint`, `pnpm typecheck`,
`pnpm test`, `pnpm build` and `pnpm test:e2e`.

**Starts after Portfolio Cash.** This slice reads the `cash: { THB, USD }` that
[Portfolio Cash v1.0 T-004](../../portfolio-cash/v1.0/dev-plan.md#t-004--cash-check-on-trades-stocks-and-portfolios-backup-v12)
adds to `GET /portfolios`. Engineering tasks start once that task is in `review`;
[T-004](#t-004--design-test-cases--portfolio-overview) can start at once.

**Test ids.** This slice uses the 3100 range:

- `TC-U-31xx` for the task contracts below;
- `TC-C-31xx` and `TC-E-31xx` from [T-004](#t-004--design-test-cases--portfolio-overview).
  There is no `TC-A`, because no API changes.

Every test title starts with its id.

**Dataset OV-A** (used by the cases below; rate `35`):

| Portfolio | Currency | Held | Cost | Cash | Trades |
|---|---|---|---|---|---|
| Dime | USD | ADBE 10 @ 500 | $5,000.00 | USD 100 | 4 |
| Main | USD | ADBE 5 @ 518, AAPL 2 @ 200 | $2,990.00 | THB 10,000 | 3 |
| Dime THB | THB | PTT 1,000 @ 34.5 | ฿34,500.00 | THB 5,500 | 1 |

Plus KO marked held with unknown amounts and no trades (held-unknown).

The figures this dataset gives, in THB:

| Figure | Dime | Main | Dime THB | All |
|---|---|---|---|---|
| Invested | 175,000 | 104,650 | 34,500 | 314,150 |
| Cash | 3,500 | 10,000 | 5,500 | 19,000 |
| Total | 178,500 | 114,650 | 40,000 | 333,150 |

## Summary

- **Total tasks** — 5
- **Estimated effort** — 3.5 days
- **Critical path** — [T-001](#t-001--overview-model-and-shared-slice-folding) → [T-002](#t-002--overview-section-summary-and-split-cards) → [T-003](#t-003--combined-holdings-table) → [T-005](#t-005--automate-tests--portfolio-overview)

## Tasks

### T-001 — Overview model and shared slice folding

```yaml
- title: Overview model and shared slice folding
- description: >
  Add apps/web/src/features/portfolios/overview/overview-model.ts (overviewOf({ portfolios,
  stocks, rate }) -> Overview, per design.md §Data Model) and overview/fold-slices.ts (the 8 +
  Other fold extracted from ringSlices; ringSlices now calls it and its tests stay green
  unchanged). Pure and exact: parseDecimal, formatDecimal, percentOneDecimal, cardFigures for
  each portfolio's invested figure, BigInt only (the ring's float angle is made by the component,
  never here). Covers FR-002..FR-009, NFR-002.
- agent: react-vite-developer
- depends_on: []
- status: review
- size: M
```

#### Acceptance criteria

- [ ] `overviewOf` and `foldSlices` behave as the cases below; the Portfolios v1.2 `ringSlices` tests pass unchanged
- [ ] `overview-model.ts` and `fold-slices.ts` contain no `Number(`, `parseFloat` or float literal arithmetic (static test)
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3100
    scenario: summary figures of OV-A
    given: dataset OV-A, rate "35"
    when: overviewOf
    then: total ฿333,150.00, invested ฿314,150.00, cash ฿19,000.00; own usStocks "7990.00", thaiStocks "34500.00", usdCash "100.00", thbCash "15500.00"; counts { portfolios 3, heldStocks 3, trades 8 }; heldUnknownCount 1; usdLeftOut false
    test_data:
      input: OV-A, "35"
      expected: { total: "333150.00", invested: "314150.00", cash: "19000.00", counts: [3, 3, 8], heldUnknown: 1 }
  - id: TC-U-3101
    scenario: split by portfolio agrees with the cards
    given: OV-A, rate "35"
    when: overviewOf(...).byPortfolio
    then: Dime { invested 175000, cash 3500, total 178500, share "53.6" }, Main { 104650, 10000, 114650, "34.4" }, Dime THB { 34500, 5500, 40000, "12.0" }; each invested equals cardFigures(p, "35").counted
    test_data:
      input: OV-A
      expected: ["53.6", "34.4", "12.0"]
  - id: TC-U-3102
    scenario: split by currency and market
    given: OV-A, rate "35"
    when: overviewOf(...).byCurrency
    then: usStocks 279650 "83.9", thaiStocks 34500 "10.4", usdCash 3500 "1.1", thbCash 15500 "4.7" (each rounded on its own; the legend may add up to 100.1)
    test_data:
      input: OV-A
      expected: ["83.9", "10.4", "1.1", "4.7"]
  - id: TC-U-3103
    scenario: combined holdings merge across portfolios
    given: OV-A, rate "35"
    when: overviewOf(...).holdings
    then: order ADBE, PTT, AAPL (cost THB desc); ADBE { shares "15.0000", averageCost "506.0000", costOwn "7590.00", costThb 265650, weight "84.6", lines [Dime 10 @ 500.0000 5000.00, Main 5 @ 518.0000 2590.00] }; PTT weight "11.0", one line (Dime THB); AAPL weight "4.5"; KO absent
    test_data:
      input: OV-A
      expected: { order: ["ADBE", "PTT", "AAPL"], weights: ["84.6", "11.0", "4.5"] }
  - id: TC-U-3104
    scenario: no saved rate
    given: OV-A, rate null
    when: overviewOf
    then: usdLeftOut true; invested ฿34,500.00, cash ฿15,500.00, total ฿50,000.00; byCurrency usStocks and usdCash value null, share null, own "7990.00" and "100.00"; thaiStocks "69.0", thbCash "31.0"; holdings ADBE and AAPL costThb null and weight null, PTT weight "100.0"
    test_data:
      input: OV-A, null
      expected: { total: "50000.00", usdLeftOut: true, ptt: "100.0" }
  - id: TC-U-3105
    scenario: average cost rounds half up at 4 places
    given: one stock held as 1 @ 3.33 in A and 2 @ 3.34 in B (THB)
    when: overviewOf
    then: shares "3.0000", costOwn "10.01", averageCost "3.3367"
    test_data:
      input: [{ shares: "1", averageCost: "3.33" }, { shares: "2", averageCost: "3.34" }]
      expected: { averageCost: "3.3367" }
  - id: TC-U-3106
    scenario: zero and empty
    given: two portfolios with no holdings and no cash; then the same plus THB 100 cash in one
    when: overviewOf
    then: total 0, every share null, holdings []; then total ฿100.00, shares "100.0" and "0.0", byCurrency thbCash "100.0" and the other three "0.0"
    test_data:
      input: [empty, cash-only]
      expected: [{ total: "0.00" }, { shares: ["100.0", "0.0"] }]
  - id: TC-U-3107
    scenario: fold slices keeps the exact remainder in Other
    given: 11 parts with values 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1 (total 56) and weights from percentOneDecimal
    when: foldSlices(parts, 8)
    then: 8 named slices (17.9, 16.1, 14.3, 12.5, 10.7, 8.9, 7.1, 5.4; sum 92.9) then Other holding the remaining 3 parts; Other weight = 100.0 minus the shown tenths = "7.1"; the two parts of value 1 order by key
    test_data:
      input: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1]
      expected: { slices: 9, otherMembers: 3, other: "7.1" }
```

**Notes** — The THB figures of OV-A are in the table at the top of this plan; every share in
the cases was checked by hand against `percentOneDecimal` (one decimal, half up).

### T-002 — Overview section, summary and split cards

```yaml
- title: Overview section, summary and split cards
- description: >
  Implement per ux-design.md §Overview section: createPortfoliosLoader reads GET /portfolios,
  GET /stocks and GET /settings together (ADR-002); views/portfolios.tsx replaces the header total
  line with OverviewSection (section with h2, summary Card with the dl of figures, the rate text,
  the no-rate Alert with Set the rate linking to the rate setting, the held-unknown note) and two
  SplitCards (By portfolio, By currency and market) that reuse PortfolioRing through loadRing
  with pre-worded RingDatum, a legend table with the same figures, the @container layout of
  Portfolios v1.4, the failed-chunk alert with Try again, and the empty text. Texts in the
  portfolios catalogue under overview.* (en, th, translator pass); no literal outside t().
  Measure the entry chunk and catalogue sizes and report them; never raise a budget without the
  owner. Covers FR-001..FR-005, FR-009, FR-011, FR-012, NFR-004..NFR-006.
- agent: react-vite-developer
- depends_on: [T-001]
- status: review
- size: M
- friction: the plan says the entry chunk is at most 136,000 B, but the repo budget is 136,500 B (owner decision 2026-12-14) and main was already at 136,096 B; the figure to hold should be named in the task (entry 136,111 B at T-002, catalogues 71,299 B)
- friction: TC-U-3111 asks for a sort click in Combined holdings, which does not exist until T-003; it was covered with a query-only navigation, and T-005 owns the sort click
- friction: the plan said "/portfolios keeps revalidateUnlessQueryOnly" but the index route had none, so a query-only change re-read all three routes; added in this task
- friction: ux-design gives By currency no tab stop, but axe (scrollable-region-focusable) needs a focusable scrolling box, so the table box is a focusable region (R-9 answered by the tool, not the owner)
- friction: the rate text is `formatRate` (`35.00`), while TC-C-3149 wrote `฿35.0000`; T-005 should use the app's formatter
- friction: existing tests (portfolios-page TC-U-1970/1971, TC-C-1900, E2E TC-E-1900) assumed card names were the only h2 and the header total line; the plan did not list them as tests to update
- friction: OverviewSection put a second block between the header and the cards, which moved `actions.dialogs` one position in the section; creating the first portfolio from the empty state remounted the open dialog and left a blank one open (found by TC-C-3145 in T-005, fixed in `views/portfolios.tsx` with one return and TC-U-3109); no test of a first create from the empty page existed, so T-002's gate did not see it
```

#### Acceptance criteria

- [ ] The section matches ux-design.md in light, dark, English and Thai, at 360 px and from `lg`
- [ ] `ring-fence.test.ts` and `ring-build.test.ts` still pass (one Recharts importer, one ring chunk)
- [ ] Entry chunk at most 136,000 B gzip and catalogues at most 72 kB, sizes reported in the task note
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3110
    scenario: the overview replaces the header total
    given: StubApi with OV-A (rate "35")
    when: renderApp("/portfolios")
    then: an h2 "Overview"; "฿333,150.00"; the rate text naming 35 (formatted as the rate setting shows it); "Invested at cost ฿314,150.00 · Cash ฿19,000.00"; the old "Total … across 3 portfolios" text is gone; the cards still render below
    test_data:
      input: OV-A
      expected: ["Overview", "฿333,150.00", "฿314,150.00", "฿19,000.00"]
  - id: TC-U-3111
    scenario: the loader reads three routes once
    given: StubApi recording requests
    when: open /portfolios, then click a sort header in Combined holdings
    then: exactly GET /portfolios, GET /stocks, GET /settings on open; nothing more after the click
    test_data:
      input: open + sort
      expected: { requests: 3 }
  - id: TC-U-3112
    scenario: no saved rate
    given: OV-A with usdThbRate null
    when: render /portfolios
    then: an alert "USD amounts are left out (no USD→THB rate)." with a link; "US stocks $7,990.00 (not counted)"; By currency rows US stocks and USD cash show "not counted" and no share
    test_data:
      input: rate null
      expected: ["not counted", "฿50,000.00"]
  - id: TC-U-3113
    scenario: split tables
    given: OV-A
    when: read the By portfolio table and the By currency table
    then: rows Dime 53.6 %, Main 34.4 %, Dime THB 12.0 % with portfolio links to /portfolios/<id>; currency rows 83.9, 10.4, 1.1, 4.7
    test_data:
      input: OV-A
      expected: [["53.6", "34.4", "12.0"], ["83.9", "10.4", "1.1", "4.7"]]
  - id: TC-U-3114
    scenario: the ring chunk fails
    given: loadRing mocked to reject
    when: render /portfolios
    then: both tables render; each ring box shows the failed text and Try again; pressing Try again imports again
    test_data:
      input: reject
      expected: { tables: 2, retry: true }
  - id: TC-U-3115
    scenario: empty page and held-unknown note
    given: no portfolios; then OV-A
    when: render /portfolios
    then: the existing empty state and no Overview; then "1 held stock without amounts is not counted."
    test_data:
      input: [none, OV-A]
      expected: [no-overview, note]
  - id: TC-U-3116
    scenario: Thai
    given: renderInThai with OV-A
    when: inspect visible and aria text of the section
    then: expectNoEnglish passes (USD, THB, tickers, portfolio names allowlisted)
    test_data:
      input: th
      expected: no English leaks
```

### T-003 — Combined holdings table

```yaml
- title: Combined holdings table
- description: >
  Implement per ux-design.md §Overview section (holdings card) and design.md ADR-006:
  CombinedHoldingsTable on the shared DataTable (tableId 'overview' added to the data-table store,
  columns ticker name market shares averageCost costOwn costThb weight, Ticker pinned always and
  not hideable, Name fromSm), a ColumnsMenu and DataTablePagination, sort through SortHeader with
  the feature's own sort (default costThb descending; numbers start descending, text ascending;
  null costThb and weight last both ways; ties by ticker), sort/dir/page in the address with
  replace (defaults not written, a sort goes back to page 1, clampPage for a page past the end).
  Rows held in 2+ portfolios get a disclosure (aria-expanded, aria-controls) that shows the
  per-portfolio lines through renderSubRow; a one-portfolio row names its portfolio under the
  ticker. Empty text when nothing is held. Covers FR-006..FR-008, FR-010.
- agent: react-vite-developer
- depends_on: [T-001]
- status: review
- size: M
- friction: R-5 and R-6 (sort across currencies, an expanded row after a sort) were open questions at build time; USD and THB rows sort as two groups and open rows stay open by stock id, both decided by the tool, not the owner
- friction: TC-C-3158 expects `1–1 of 1` and `1–50 of 50` for one page, but the shared DataTablePagination draws only the count for one page; it was not changed (shared component, other screens)
- friction: adding a stock-name column to /portfolios broke two tests of other slices (TC-U-3114 expected 2 tables, E2E TC-E-2022 allowed PTT but not its name); the plan did not list them, and test:quick found the E2E one only after 23 min
- friction: ux-design says 'tables are not drawn' for a zero total without saying whether that includes the holdings card; it is hidden with the rings' empty text (isEmpty)
- friction: the ticker link with the portfolio name stacked under it were two links under 24 px, so axe `target-size` failed on every overview state with a holding (found by TC-E-3189 in T-005, fixed in `combined-cells.tsx` with `min-h-6 leading-6`); the plan listed no axe run for T-003, only for the automate task
```

#### Acceptance criteria

- [ ] The table matches ux-design.md and keeps `columns` stable across renders (no cell remount on sort)
- [ ] A sort, page change or expand sends no request
- [ ] All TC-U cases below pass

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-3120
    scenario: default order and figures
    given: OV-A rendered on /portfolios
    when: read the Combined holdings rows
    then: ADBE, PTT, AAPL; ADBE row "15", "$506.0000", "$7,590.00", "฿265,650.00", "84.6"; no KO row; caption names the table
    test_data:
      input: OV-A
      expected: ["ADBE", "PTT", "AAPL"]
  - id: TC-U-3121
    scenario: sort writes the address and resets the page
    given: /portfolios?page=2 with 60 held stocks (page size 50)
    when: click the Ticker header, then again
    then: the address becomes ?sort=ticker (page dropped), rows A→Z; then ?sort=ticker&dir=desc
    test_data:
      input: clicks
      expected: ["?sort=ticker", "?sort=ticker&dir=desc"]
  - id: TC-U-3122
    scenario: unknown THB cost sorts last both ways
    given: OV-A with rate null
    when: sort by Cost ฿ descending, then ascending
    then: PTT first, then ADBE and AAPL (by ticker) in both directions; their Cost ฿ and Weight cells show "—"
    test_data:
      input: rate null
      expected: [["PTT", "AAPL", "ADBE"], ["PTT", "AAPL", "ADBE"]]
  - id: TC-U-3123
    scenario: expand a stock held in two portfolios
    given: OV-A
    when: press the disclosure of ADBE (keyboard Enter)
    then: aria-expanded true; lines "Dime 10 $500.0000 $5,000.00" and "Main 5 $518.0000 $2,590.00" appear with links to each portfolio; focus stays on the disclosure; PTT has no disclosure and shows "Dime THB" under its ticker
    test_data:
      input: Enter on ADBE
      expected: { expanded: true, lines: 2 }
  - id: TC-U-3124
    scenario: a bad address
    given: /portfolios?sort=bogus&page=9 with 3 rows
    when: render
    then: default order; notes "badSort" and the page note; the address is not rewritten
    test_data:
      input: "?sort=bogus&page=9"
      expected: { notes: 2, rewritten: false }
```

### T-004 — Design test cases — portfolio overview

```yaml
- title: Design test cases — portfolio overview
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases covering
  all test levels: unit boundaries, frontend component, and E2E flows (no API level: no route
  changes; one E2E privacy check that the page sends nothing new outside the app). Run Steps 0–4
  (SUT definition → business flow → field specs → scenarios → test data). Output must be in TC-xxx
  format for software-tester-automation. Inputs: requirements.md, design.md, ux-design.md of this
  slice. Ids in the 3100 range (TC-C-31xx component, TC-E-31xx E2E), after the TC-U ids used
  above. Must cover every FR and NFR; agreement with the cards (FR-009); rate present and absent;
  rounding boundaries (x.x5 shares, 4-place average cost); 1, 9 and 50 portfolios (Other in the
  ring); 0, 1, 50, 51 and 500 held stocks (pages); held-unknown; cash only; total zero; ring chunk
  failure; the address (sort, dir, page, bad values); keyboard-only, 360 px and Thai paths; the
  axe states listed in ux-design.md §Accessibility Audit. Save as
  docs/features/portfolio-overview/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: review
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] A traceability table maps every FR-001 to FR-012 and NFR-001 to NFR-006 to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements/design, not on code.

### T-005 — Automate tests — portfolio overview

```yaml
- title: Automate tests — portfolio overview
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases from T-004 into
  runnable scripts at the appropriate levels (Unit, Frontend Component, E2E).
  Run the full suite against the implementation. E2E specs are e2e/ov-*.spec.ts (ov-overview,
  ov-holdings, ov-a11y, ov-responsive, ov-keyboard, ov-thai, and ov-perf in FINAL_SPECS for
  NFR-001 with 50 portfolios and 500 held stocks) with e2e/lib/ov.ts (seedOvA = dataset OV-A
  through apiAs with fundFor; seedOvBig by SQL; OV_STATES in four variants: light, dark, Thai
  light, Thai dark). The component timing case goes in TIMING_FILES. Add e2e/quick-map.json
  entries so features/portfolios/overview/ selects ov-*. Add pnpm test:report:ov
  (scripts/portfolio-overview-report.mjs), write docs/features/portfolio-overview/v1.0/
  test-report.md, and update CLAUDE.md (the overview, overviewOf, foldSlices, tableId overview,
  commands) and docs/todo.md.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004]
- status: review
- size: M
- friction: the plan listed no test of creating the first portfolio from the empty page, so T-002's gate missed a blank dialog left open by the layout (found here by TC-C-3145, fixed in 9d8d5f7); a feature that adds a block to a page should name the states of the page it must keep (empty, first create) in its test cases
- friction: axe `target-size` on two stacked links in a table cell failed every overview state with a holding; it was found only at this last task because T-003's gate ran no axe (fixed in 32b1629); run the a11y walker for a new table in the task that adds it
- friction: three checks failed only under the coverage run or the whole-suite load (a domain `positionsOf` timing from before this feature, TC-C-3161 and TC-C-3142): a press right after the address changed acts on the previous render; the fixes wait for the rendered state before the next press, and each cost a full gate restart of about 40 minutes
- friction: TC-C-3159, TC-C-3163 and TC-E-3187 asked for things the app does not do (aria-sort absent rather than `none`, a 100-character portfolio name when the API takes 60, `1–50 of 50` on one page); test-cases.md should be checked against the catalogues, the schema and the shared components before it is frozen
- friction: the E2E specs written in parallel with the component tests needed several rounds of fixes (seed funding order, the ticker cell text carrying the portfolio name, locators hidden by an open modal), so a dataset helper should be run once against the real API before the specs that use it are written
```

#### Acceptance criteria

- [ ] All TC-* from T-004 automated and passing (findings pinned with `test.fail` and a finding id only with the owner's agreement)
- [ ] Coverage at or above 70 % lines for `apps/web/src/features`, and 90 % for `features/portfolios/overview/`
- [ ] A test report is produced with pass/fail per TC id
- [ ] The full Investhesis gate is green on HEAD

**Notes** — Report "T-005 done" with the full test report when all TCs pass. Any contrast or focus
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
