---
version: 1.0
status: active
date: 2026-12-11
requires: ../../portfolios/v1.3/dev-plan.md
---

# Development Plan: Stock Detail Tabs (Overview, Transactions and CEO history)

Owner request, 2026-12-11: split the stock page `/stocks/:id` into tabs, so stock info, transactions and the CEO history
each have their own tab. Decided with the owner on 2026-12-11:

- **Three tabs**: **Overview** (Classification, Value chains, Lists, Relations, Thesis), **Transactions** (Position card
  and the trade log) and **CEO history**.
- The **Position card moves into the Transactions tab**, above the trade table (one copy, not the two responsive copies of
  today).
- **Financials** (v1.0, planned, not built) becomes a fourth tab when it is built. This plan leaves room for it, and the
  financials v1.0 `ux-design.md`, `design.md` and T-006 say so.
- This is a UI-only slice, so it has no requirements or design document of its own: the rules are below, as in
  [portfolios v1.3](../../portfolios/v1.3/dev-plan.md), whose tab pattern it reuses.

Every task follows `.claude/rules/test-gate.md` (develop, full gate, commit, `review`). Test ids use the `TC-?-27xx` range
(the planned financials v1.0 holds 26xx). E2E specs are named `st-*`.

## Rules

- **R-1** The stock page shows three tabs, **Overview**, **Transactions** and **CEO history**, between the page header and the
  content. They are always shown, whatever data the stock has. The page header (favorite star, ticker and name, identity line,
  Edit, the More menu with Delete) stays above the tabs and is the same on every tab.
- **R-2** Content per tab:
  - **Overview** (default): Classification, Value chains, Relations in the main column; Lists and Thesis in the side column
    from `lg`; one column below `lg` in this order: Classification, Value chains, Relations, Lists, Thesis (the main column, then the
    side column; owner decision 2026-12-11, the built order).
  - **Transactions**: the Position card, then the Transactions section (Columns button, portfolio picker, table, pages), full
    width. The `lg:hidden` / `hidden lg:flex` pair of Position cards becomes one card.
  - **CEO history**: the CEO history section, full width, unchanged inside.
- **R-3** The active tab is in the address as `tab=transactions` or `tab=ceo` (Overview is the default and is not written),
  written with `replace`. Any other value is a bad value: Overview shows with one address note (`stocks:notes.badTab`) and
  the address is not rewritten. Unknown parameters are ignored.
- **R-4** A tab switch sends no request and keeps every other parameter (`tsort`, `tdir`, `tpage` of the trade table). The
  stock routes' `revalidateUnlessQueryOnly` already reads nothing for a query-only change; the `app` route does not re-read
  `/me`.
- **R-5** Every panel stays mounted while its tab is hidden (Radix `forceMount`, `hidden` when inactive). The loader reads are
  unchanged and still streamed, so nothing new is loaded on a switch. This keeps state that outlives a switch:
  - a dialog's fetcher and an Undo toast raised on one tab still restore after a switch;
  - `DeleteStockDialog` still gets the thesis and relation counts (`onCount`) from any tab;
  - the trade table's page clamping and address writes behave as today.
  A focus request whose target is on a hidden tab (an Undo clicked after a switch) is dropped: focus stays where it is.
- **R-6** Landings: `/stocks/:id#position` and `/stocks/:id#transactions` with no `tab` parameter show the Transactions tab
  and land as today (focus the Position card, or the Transactions heading once per history entry, including the router-state
  `{ portfolioId }` landing). The app's own links to them (`holdings-cells.tsx`, `portfolio-ring-card.tsx`, the Edit stock
  form's position link) write `?tab=transactions#position` so the address says which tab is shown. A `tab` other than
  `transactions` together with one of those hashes follows the `tab` and does not land.
- **R-7** Accessibility: shadcn `Tabs` (Radix), automatic activation; the `tablist` is named by a catalogue text ("Stock
  sections"); arrow keys, Home and End move between tabs; each panel is labelled by its tab; focus stays on the tab after a
  switch, and Tab from the tab list reaches the panel (Radix makes it a tab stop), then its first control (owner decision
  2026-12-11). axe-clean in light, dark, Thai light and Thai dark. No
  page overflow at 360 px: the tab list scrolls sideways inside its own box when the labels do not fit (Thai), never the
  page.
- **R-8** Every text comes from the `stocks` catalogue (en, th): the tab list name, the three tab labels and the bad-tab note.
  The literal scan stays green.
- **R-9** Room for Financials: the tab ids and the tab reader are a list (`STOCK_TABS = ['overview', 'transactions', 'ceo']`),
  so financials v1.0 adds `financials` (fourth tab, `tab=financials`) without a layout change.

## Wireframe

<pre>
┌──────────────────────────────────────────────────────────────────────┐
│ ☆ ADBE Adobe Inc.                              [✎ Edit]  [⋯]         │
│ US · NASDAQ · USD                                                    │
├──────────────────────────────────────────────────────────────────────┤
│ [ Overview ]  Transactions   CEO history                             │  ← tablist "Stock sections"
├──────────────────────────────────────────────────────────────────────┤
│ Overview (lg)                                                        │
│ ┌──────────────────────────────────────┐  ┌───────────────────────┐  │
│ │ Classification                       │  │ Lists                 │  │
│ ├──────────────────────────────────────┤  ├───────────────────────┤  │
│ │ Value chains                         │  │ Thesis                │  │
│ ├──────────────────────────────────────┤  │                       │  │
│ │ Relations                            │  │                       │  │
│ └──────────────────────────────────────┘  └───────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘

 Transactions (?tab=transactions)         CEO history (?tab=ceo)
┌──────────────────────────────────┐     ┌──────────────────────────────┐
│ Position (shares, avg, cost)     │     │ CEO history        [+ Add]   │
├──────────────────────────────────┤     │ 2025 · Shantanu Narayen ...  │
│ Transactions  [Columns][Picker]  │     │ 2024 · ...                   │
│ table ... pages                  │     └──────────────────────────────┘
└──────────────────────────────────┘
</pre>

- **Tab list** — `Tabs` / `TabsList` / `TabsTrigger` from `components/ui/tabs.tsx` (installed in portfolios v1.3), the same
  classes as the portfolio page; `TabsList` in a wrapper with `overflow-x-auto` so a narrow Thai screen scrolls the list, not
  the page.
- **Panels** — `TabsContent forceMount` with `data-[state=inactive]:hidden`; the Overview grid keeps today's `lg:grid-cols-3`.

## Summary

- **Total tasks**: 4
- **Critical path**: [T-001](#t-001--web-tabs-on-the-stock-page) → [T-002](#t-002--web-landings-and-links-open-the-transactions-tab) → [T-004](#t-004--automate-tests--stock-detail-tabs)

## Tasks

### T-001 — Web: tabs on the stock page

```yaml
- title: Overview, Transactions and CEO history tabs on /stocks/:id
- description: >
  In apps/web, views/stock-detail.tsx and features/stocks/: add a pure `readStockTab(params)` and
  `stockTabSearch(params, tab)` (`stock-tab.ts`, `STOCK_TABS`; default `overview`, bad value -> note
  `stocks:notes.badTab`, not written back; R-3, R-9). The page renders shadcn Tabs between PageHeader and the content,
  every TabsContent forceMount and hidden when inactive (R-5); Overview holds the grid without the Position and
  Transactions parts, Transactions holds one PositionCard then TransactionsSection inside TransactionsPanel, CEO history
  holds CeoPanel (R-2). A switch writes with `replace` and keeps tsort/tdir/tpage (R-4). Catalogue keys (en, th): tab
  list name, Overview, Transactions, CEO history, badTab (R-8). Update the unit and E2E tests that look for a section on
  the stock page so they open its tab first (helpers in e2e/lib: sl, ss, pf, pc, tl, ce, sr, hc, dt state walkers; the
  `getAllBy` Position-card queries become `getBy` now that there is one copy). Covers R-1..R-5, R-7..R-9.
- agent: react-vite-developer
- depends_on: []
- status: done
- size: M
```

#### Acceptance criteria

- [ ] The three tabs show on every stock page, Overview selected by default, with the sections of R-2 in each.
- [ ] `tab=transactions` and `tab=ceo` deep links open that tab; a bad value shows Overview and one note; the address is not
      rewritten.
- [ ] A switch sends no request and keeps the trade table's sort and page in the address.
- [ ] An Undo toast raised on one tab still restores after a switch to another; Delete stock still names the thesis and
      relation counts when opened from any tab.
- [ ] Exactly one Position card is in the page.
- [ ] The full gate is green, including the existing E2E specs moved to open the right tab.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2700
    scenario: readStockTab reads the address
    given: search params
    when: readStockTab(params)
    then: the tab and an optional note
    test_data:
      input: ['', 'tab=transactions', 'tab=ceo', 'tab=CEO', 'tab=x', 'tab=ceo&tab=transactions', 'tab=ceo&utm_source=a']
      expected: ['overview', 'transactions', 'ceo', 'overview + note', 'overview + note', 'ceo (first wins)', 'ceo, no note']
  - id: TC-U-2701
    scenario: stockTabSearch writes the address
    given: params with tsort=price&tdir=asc&tpage=2
    when: stockTabSearch(params, 'ceo') then stockTabSearch(params, 'overview')
    then: tab is set, then removed; tsort, tdir and tpage are kept
    test_data:
      input: tsort=price&tdir=asc&tpage=2
      expected: ['tsort=price&tdir=asc&tpage=2&tab=ceo', 'tsort=price&tdir=asc&tpage=2']
  - id: TC-U-2702
    scenario: default tab and content
    given: a stock with lists, theses, CEO years and trades
    when: /stocks/:id renders
    then: tablist "Stock sections" with three tabs, Overview selected; Classification, Value chains, Lists, Relations and
      Thesis are visible; Position, Transactions and CEO history are in hidden panels
    test_data:
      input: /stocks/s1
      expected: Overview aria-selected=true; CEO history heading not visible
  - id: TC-U-2703
    scenario: switching tabs
    given: the page on Overview with tsort=date&tpage=2
    when: the Transactions tab is clicked, then CEO history
    then: the address has tab=transactions, then tab=ceo, with replace; tsort and tpage are kept; no API request is sent
    test_data:
      input: click Transactions, click CEO history
      expected: StubApi request count unchanged; history length unchanged
  - id: TC-U-2704
    scenario: bad tab value
    given: /stocks/s1?tab=financials (not yet a tab)
    when: the page renders
    then: Overview shows with one note; the address still reads tab=financials
    test_data:
      input: tab=financials
      expected: note text from stocks:notes.badTab
  - id: TC-U-2705
    scenario: panels stay mounted
    given: a thesis entry deleted on Overview, its Undo toast showing
    when: the user switches to Transactions and presses Undo
    then: restore-thesis is submitted and the entry is back on Overview; no focus moves into a hidden panel
    test_data:
      input: delete thesis t1, switch, Undo
      expected: one restore-thesis submit; document.activeElement not inside a hidden panel
  - id: TC-U-2706
    scenario: delete counts from any tab
    given: a stock with 3 thesis entries and 2 relations, on the CEO history tab
    when: More, Delete is chosen
    then: the dialog names the 3 thesis entries and the 2 relations
    test_data:
      input: tab=ceo
      expected: "This also deletes its 3 thesis entries", "2 relations"
  - id: TC-U-2707
    scenario: one Position card
    given: a held stock on the Transactions tab at 1280 and 360 px (mediaAt)
    when: the page renders
    then: exactly one Position card is in the document
    test_data:
      input: mediaAt(1280), mediaAt(360)
      expected: one Position card (by its heading) in the document
  - id: TC-U-2708
    scenario: catalogues
    given: the en and th stocks catalogues
    when: compared
    then: both hold the new keys; the page in Thai shows no English tab text
    test_data:
      input: renderInThai(/stocks/s1)
      expected: expectNoEnglish passes on the tablist
```

**Notes** — `TransactionsPanel` is the context provider for Position and the Transactions section, so it wraps only the
Transactions panel now. Keep the tab list a list (R-9) so financials adds one entry. The Overview tab is the default, so most
existing component tests keep working; E2E helpers that open a trade dialog or the CEO dialog must click the tab first.

### T-002 — Web: landings and links open the Transactions tab

```yaml
- title: #position and #transactions open the Transactions tab
- description: >
  In views/stock-detail.tsx: with no `tab` parameter, a `#position` or `#transactions` hash selects Transactions without
  writing the address (R-6); the landings in position-card.tsx and transactions-section.tsx then run as today (the
  `getClientRects` check already ignores a hidden panel), including the router-state `{ portfolioId }` landing. Change the
  links in holdings-cells.tsx, portfolio-ring-card.tsx and stock-form.tsx to `?tab=transactions#position`. Update the
  tests of those links (portfolio holdings, ring legend, stock form) and the transactions landing tests.
- agent: react-vite-developer
- depends_on: [T-001]
- status: done
- size: S
```

#### Acceptance criteria

- [ ] An old `/stocks/:id#position` bookmark opens Transactions and focuses the Position card.
- [ ] The portfolio page's ticker links and ring legend open `?tab=transactions#position`.
- [ ] `?tab=ceo#position` shows CEO history and does not move focus.
- [ ] The full gate is green.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2710
    scenario: hash with no tab
    given: /stocks/s1#position, then /stocks/s1#transactions with state { portfolioId: p2 }
    when: the page renders
    then: Transactions is selected; the Position card, then the Transactions heading, has focus; the picker shows p2; the
      address has no tab parameter
    test_data:
      input: ['#position', '#transactions + { portfolioId: p2 }']
      expected: focus on Position card / Transactions heading
  - id: TC-U-2711
    scenario: tab wins over hash
    given: /stocks/s1?tab=ceo#position
    when: the page renders
    then: CEO history is selected and focus is not moved to the Position card
    test_data:
      input: tab=ceo#position
      expected: activeElement is body or the h1
  - id: TC-U-2712
    scenario: the app's links
    given: a portfolio with a held stock s1, and the Edit stock form of s1
    when: the holdings ticker link, the ring legend link and the form's position link are read
    then: each href is /stocks/s1?tab=transactions#position
    test_data:
      input: holdings table, ring legend, stock form
      expected: /stocks/s1?tab=transactions#position
```

### T-003 — Design test cases — stock detail tabs

```yaml
- title: Design test cases — stock detail tabs
- description: >
  Using the software-tester-design skill, write docs/features/stock-detail-tabs/v1.0/test-cases.md: SUT (the stock page
  shell, its tab reader and the landings), the flows (default, deep link, switch, bad value, landings, actions that
  outlive a switch, delete counts), and TC-C-27xx (component, jsdom) and TC-E-27xx (Playwright) cases for R-1..R-9:
  address and history (reload, Back, deep link), no request on a switch, panels kept mounted (dialog open on one tab,
  Undo after a switch, the trade table's page kept), landings, keyboard (arrows, Home, End, Tab into the panel), axe on
  ST_STATES in light, dark, Thai light and Thai dark, 360 / 768 / 1280 px with the Thai tab list, and the Delete dialog
  counts from each tab. Name the dataset ST-A (one held stock with trades in two portfolios, thesis entries, relations,
  CEO years, lists and chains).
- agent: software-tester-design
- depends_on: []
- status: done
- size: S
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-C and TC-E cases cover every rule R-1..R-9, the happy path, bad values and the landings
- [ ] Each TC has Level, Input, Expected Output, Preconditions and Mock needed

**Notes** — Runs in parallel with T-001 and T-002; depends only on this plan.

### T-004 — Automate tests — stock detail tabs

```yaml
- title: Automate tests — stock detail tabs
- description: >
  Using the software-tester-automation skill, automate the TC-C cases (features/stocks/stock-tabs-cases.test.tsx) and the
  TC-E cases in e2e/st-{tabs,landing,a11y,responsive,keyboard,thai}.spec.ts with e2e/lib/st.ts (`seedStA`, `ST_STATES`:
  each tab, a trade dialog, the CEO dialog, a thesis dialog, the Delete dialog from Transactions, a bad tab; x four
  variants). Add `st-*` to e2e/quick-map.json for views/stock-detail.tsx and features/stocks/, a `test:report:st` script
  (scripts/stock-detail-tabs-report.mjs), the CLAUDE.md bullet for the tabbed stock page (and drop the "Both Position card
  copies render in jsdom" note), run the full gate and write test-report.md with the real numbers.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Every TC from T-003 is automated and passing (or pinned with `test.fail` and a finding id in the report)
- [ ] `pnpm test:report:st` prints a pass/fail table per TC id
- [ ] test-report.md quotes the real numbers of a full gate on a clean `HEAD`

**Notes** — Report "T-004 done" with the test report, then post the feature gate report of `test-gate.md`.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
