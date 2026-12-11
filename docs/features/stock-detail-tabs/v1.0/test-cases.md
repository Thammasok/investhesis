---
version: 1.0
status: active
date: 2026-12-11
requires: dev-plan.md
---

# Test Cases: Stock Detail Tabs

Designed for T-003 and automated in T-004. This slice has no requirements or design document: the rules **R-1..R-9** of
[dev-plan.md](dev-plan.md) are the requirements. The `TC-U-2700..2712` cases are the TDD contracts inside the dev plan
(T-001, T-002) and are not repeated here; their automation status is in the last section. This file adds the `TC-C-`
(component, jsdom) and `TC-E-` (Playwright) cases of the 27xx range. Every test title starts with its id. Ids with the same
number but a different letter are different cases.
Series used here: `TC-C-2720..2749`, `TC-E-2720..2749`.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Tab reader | `readStockTab(params)`, `stockTabSearch(params, tab)`, `STOCK_TABS` (`features/stocks/stock-tab.ts`) | pure functions (cases `TC-U-2700`, `2701`) |
| Page shell | `views/stock-detail.tsx`: `PageHeader`, the `Tabs` list, four `TabsContent forceMount` panels, `TransactionsPanel` around Overview and Transactions, the hash landing | Vitest + Testing Library with `StubApi`; no network |
| Landings and links | `position-card.tsx`, `transactions-section.tsx` focus landings; `holdings-cells.tsx`, `portfolio-ring-card.tsx`, `stock-form.tsx` links | same |
| Catalogue | `stocks:detail.tabs.*`, `stocks:notes.badTab` (en, th), the literal scan | Vitest |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed |

Out of the SUT: what is inside each section (Classification, Value chains, Lists, Relations, Thesis, Position, trade table
and its dialogs, CEO history: their own slices stay green), Radix `Tabs` internals, and the Financials tab (financials v1.0
adds a fourth entry to `STOCK_TABS`; this slice only keeps room for it, R-9).

## Step 1: Business flow

1. Investor opens `/stocks/:id`: three tabs, Overview selected, header above the tabs on every tab.
2. Investor clicks Transactions or CEO history: the address gets `tab=transactions` / `tab=ceo` (replace, no new history
   entry), every other parameter stays, no request is sent. Clicking Overview removes `tab`.
3. Investor reloads, uses Back, or opens a shared link with `?tab=`: the same tab shows.
4. Deep link with a bad value (`tab=financials`, `tab=CEO`): Overview and one note; the address is not rewritten.
5. Old bookmark `/stocks/:id#position` or `#transactions` with no `tab`: Transactions shows and the landing runs as before.
6. `?tab=ceo#position`: the tab wins, CEO history shows, focus is not moved.
7. The app's own links (portfolio holdings ticker, ring legend, Edit stock's Position link) open `?tab=transactions#position`.
8. Work started on one tab survives a switch: a dialog stays open, an Undo toast still restores, Delete stock still names
   the thesis and relation counts from any tab, the trade table keeps its sort and page.
9. Keyboard and screen reader: arrows, Home, End move between tabs, automatic activation, Tab reaches the panel; axe clean;
   no page overflow at 360 px, the tab list scrolls inside its own box.

### Decision table: which tab shows (oracle for `TC-C-2720`, `TC-E-2720`)

`tab` is the first `tab` parameter. A hash counts only when the parameter is absent.

| # | `tab` | hash | Tab shown | Note | Address after load | Landing runs |
|---|---|---|---|---|---|---|
| D1 | absent | none | Overview | no | unchanged | no |
| D2 | `overview` | none | Overview | no | unchanged (written only by a switch) | no |
| D3 | `transactions` | none | Transactions | no | unchanged | no |
| D4 | `ceo` | none | CEO history | no | unchanged | no |
| D5 | `x`, `CEO`, `financials` | none | Overview | yes, one | unchanged | no |
| D6 | absent | `#position` | Transactions | no | unchanged (no `tab` added) | Position heading focused |
| D7 | absent | `#transactions` | Transactions | no | unchanged | Transactions heading focused once per history entry |
| D8 | `ceo` | `#position` | CEO history | no | unchanged | no, focus stays |
| D9 | `overview` | `#position` | Overview | no | unchanged | no |
| D10 | `x` | `#position` | Overview | yes, one | unchanged | no |
| D11 | `ceo&tab=transactions` | none | CEO history (first wins) | no | unchanged | no |
| D12 | absent | `#other` | Overview | no | unchanged | no |

### State transition of the shown tab

| From | Event | To | Effect |
|---|---|---|---|
| Overview | click Transactions | Transactions | `tab=transactions` written with replace; no request; history length unchanged |
| Transactions | click CEO history | CEO history | `tab=ceo`; `tsort`, `tdir`, `tpage` kept |
| CEO history | click Overview | Overview | `tab` removed; other parameters kept |
| any | Back or Forward to an address with another `tab` | that tab | follows the address |
| any | a trade-table sort or page change | same tab | `tab` kept next to `tsort`/`tpage` |
| any | a portfolio pick on Transactions | same tab | `tpage` reset, `tab` kept |
| any | save or delete in a section | same tab | re-read; the tab stays |

## Step 2: Field specification

| Item | Value |
|---|---|
| Tab list name | "Stock sections" (en), "ส่วนของหุ้น" (th) |
| Tab labels | Overview / Transactions / CEO history; ภาพรวม / รายการซื้อขาย / ประวัติซีอีโอ |
| Address parameter | `tab`, values `transactions`, `ceo`; Overview is the default and never written by a switch |
| Bad-tab note | `stocks:notes.badTab` with `{{raw}}`; one note however many bad values |
| Panels | `role=tabpanel`, labelled by their tab, `data-state` active or inactive; inactive ones stay in the DOM and are hidden by CSS |
| Overview columns | `lg:grid-cols-3`; main: Classification, Value chains, Relations; side: Lists, Thesis; below `lg` one column in the order Classification, Value chains, Lists, Relations, Thesis (rule R-2; see gap G-1) |

## Step 3: Scenarios and test cases

### Web component (`TC-C-27xx`)

`renderApp(path, stub)` with `StubApi`, `makeStock`, `makeThesis`; the dataset is ST-A (below). jsdom has no layout or
Tailwind, so the landing cases stub `getClientRects` to say "has rects unless inside an inactive panel".

| ID | Scenario | Preconditions and input | Expected output | Covers |
|---|---|---|---|---|
| TC-C-2720 | the decision table D1..D12 | ST-A stock; each row's address | tab selected, note count and landing as the row says; `router.state.location` unchanged except where a switch wrote | R-3, R-6 |
| TC-C-2721 | the page header is the same on every tab | each of the three tabs | favorite star, ticker, name, identity line, Edit, More are present once and the same on each; `h1` count 1 | R-1 |
| TC-C-2722 | tabs are always shown | a stock with no lists, no theses, no trades, no CEO rows; and an empty-data user | the three tabs show and can be selected | R-1 |
| TC-C-2723 | Overview content | ST-A on Overview | Classification, Value chains, Relations, Lists, Thesis headings visible; Position, Transactions and CEO history headings are inside inactive panels | R-2 |
| TC-C-2724 | Overview order below `lg` | `mediaAt(768)` | DOM order of the five cards is Classification, Value chains, Lists, Relations, Thesis | R-2 |
| TC-C-2725 | Transactions content | `?tab=transactions`, held stock in two portfolios | Position card, then the Transactions card (Columns button, portfolio picker, table, pages), in that order, in one panel | R-2 |
| TC-C-2726 | one Position card | `mediaAt(1280)` and `mediaAt(360)`, held and not held | exactly one heading "Position" in the document each time; no `lg:hidden` / `hidden lg:flex` copies | R-2 |
| TC-C-2727 | CEO history content | `?tab=ceo` | the CEO section alone in its panel, full width; its Add year, rows and Current line unchanged | R-2 |
| TC-C-2728 | a switch writes the address | click Transactions, then CEO history, then Overview on `?tsort=date&tdir=asc&tpage=2` | search is `…&tab=transactions`, `…&tab=ceo`, then without `tab`; `tsort`, `tdir`, `tpage` kept; `history.length` unchanged (replace) | R-3, R-4 |
| TC-C-2729 | a switch sends no request | count `StubApi` calls around three switches | call count unchanged; no loader re-ran | R-4 |
| TC-C-2730 | unknown parameters are ignored | `?tab=ceo&utm_source=a&foo=1` | CEO history, no note; a switch keeps `utm_source` and `foo` | R-3 |
| TC-C-2731 | one note for a bad value | `?tab=financials` | one status note with the raw text; Overview shown; `search` still `?tab=financials` after load; then a click on Transactions and back on Overview writes `tab` and removes it, and the note is gone | R-3 |
| TC-C-2732 | panels stay mounted | switch away and back | the Thesis, Relations, Position and CEO nodes are the same DOM nodes (no remount); a typed Thesis dialog field survives | R-5 |
| TC-C-2733 | a dialog survives a switch | open Add thesis on Overview, switch to Transactions with the dialog open | the dialog is still open (modal, so the tab control is inert: the switch is made through the router `navigate`); typed text kept; closing it returns focus to its opener | R-5 |
| TC-C-2734 | Undo after a switch (thesis) | delete a thesis entry, switch to CEO history, press Undo | one `restore-thesis` submit; the entry is back on Overview; `document.activeElement` is not inside an inactive panel | R-5 |
| TC-C-2735 | Undo after a switch (trade) | delete a trade on Transactions, switch to Overview, press Undo | one restore POST; the row is back; focus request dropped, active element unchanged | R-5 |
| TC-C-2736 | Undo after a switch (relation and CEO row) | delete a relation, then a CEO year, switching each time before Undo | each restores once; no focus moves into a hidden panel | R-5 |
| TC-C-2737 | delete counts from every tab | 3 thesis entries, 2 relations; on each of the three tabs open More, Delete | the dialog says "3 thesis entries" and "2 relations" every time; while the reads are loading or failed it says nothing about them | R-5 |
| TC-C-2738 | the trade table keeps its state | `?tab=transactions&tsort=price&tdir=asc&tpage=2` (130 trades), switch to Overview and back | same page, same sort, same rows; no clamping note | R-4, R-5 |
| TC-C-2739 | page clamping while hidden | open on Overview with `tpage=9` and 60 trades | the address is not rewritten while Transactions is hidden if the section does not write on mount; on switching, the note for a page past the end shows once (pin the actual behaviour) | R-5 |
| TC-C-2740 | landing on #position | D6 with the `getClientRects` stub | Transactions selected; the Position heading has focus; address unchanged | R-6 |
| TC-C-2741 | landing on #transactions with router state | D7 with state `{ portfolioId: p2 }` | picker shows p2; Transactions heading focused once; navigating to the same hash again with a new `key` lands again | R-6 |
| TC-C-2742 | a tab beats the hash | D8 | CEO history; focus not moved to Position; no focus request left over: switching to Transactions afterwards does not focus Position | R-6 |
| TC-C-2743 | the app's links | portfolio holdings table row, ring legend, Edit stock form | each link's `href` is `/stocks/s1?tab=transactions#position` | R-6 |
| TC-C-2744 | tab list accessibility | Overview selected | `tablist` named "Stock sections"; each `tab` has `aria-selected`, `aria-controls` the panel whose `aria-labelledby` is the tab; inactive panels hidden from the accessibility tree | R-7 |
| TC-C-2745 | keyboard in the tab list | focus the selected tab; ArrowRight, ArrowRight, ArrowRight, Home, End, ArrowLeft | selection follows focus (automatic activation); wraps at the ends; address updated each time; focus stays on the tab | R-7 |
| TC-C-2746 | Thai | `renderInThai`, each tab | tablist and labels in Thai; `expectNoEnglish` on the tablist and the note; `?tab=x` note in Thai; no English leak | R-8 |
| TC-C-2747 | catalogue and literal scan | en and th `stocks` modules; `literal-scan` | the five new keys (`detail.tabs.{label,overview,transactions,ceo}`, `notes.badTab`) exist in both with the same shape; the scan reports no literal in `stock-detail.tsx` | R-8 |
| TC-C-2748 | room for Financials | `STOCK_TABS` import | `readStockTab` accepts any id listed in `STOCK_TABS`; adding an id to a copy of the list (a test double) makes `tab=<id>` valid with no other code change in the reader | R-9 |
| TC-C-2749 | no raw HTML or route state in the address | `?tab=ceo` with `{ portfolioId }` state | the address never carries the portfolio id or a hash the user did not type | R-3, R-6 |

### End to end (`TC-E-27xx`)

Dataset ST-A through `seedStA()`; every test signs in its own user. Helpers in `e2e/lib/st.ts`: `openSt(page, user, id, search?)`,
`tabOf(page, name)`, `panelOf(page, name)`, `ST_STATES`. After a click, wait for the real signal (`aria-selected`, the address
through `expect.poll`), not just the click.

| ID | Scenario | Preconditions and input | Expected output | Covers |
|---|---|---|---|---|
| TC-E-2720 | default view | open `/stocks/:id` | three tabs; Overview selected; Classification, Value chains, Lists, Relations, Thesis visible; the other headings not visible | R-1, R-2 |
| TC-E-2721 | switch writes the address | click Transactions, CEO history, Overview | URL `?tab=transactions`, `?tab=ceo`, none; `history.length` unchanged; Back leaves the page (replace) | R-3 |
| TC-E-2722 | reload and deep link | open `?tab=ceo`, reload; open `?tab=transactions` in a second context | the same tab shows each time | R-3 |
| TC-E-2723 | bad value | `?tab=financials` and `?tab=CEO` | Overview, one note, address unchanged | R-3 |
| TC-E-2724 | no request on a switch | `page.on('request')` after load; three switches | zero `/api/` requests (not `/me`, not the stock, not the lists) | R-4 |
| TC-E-2725 | sort and page survive | ST-A trader (60 trades), `?tab=transactions&tsort=price&tpage=2`, switch to Overview and back | sort, page and rows unchanged; address keeps `tsort`, `tpage` | R-4, R-5 |
| TC-E-2726 | Undo after a switch | delete a thesis on Overview, click CEO history, press Undo in the toast | the entry is back (API and screen); no console error | R-5 |
| TC-E-2727 | a dialog open on one tab | open the trade dialog on Transactions, press Escape, switch | focus returns to Add trade before the switch; after switching back the dialog state is clean | R-5 |
| TC-E-2728 | Delete counts from each tab | ST-A (3 thesis entries, 2 relations): More, Delete on each tab, then Cancel | the dialog names "3 thesis entries" and "2 relations" on all three; Cancel returns focus to More | R-5 |
| TC-E-2729 | landing `#position` | open `/stocks/:id#position` | Transactions selected; Position heading focused; no `tab` in the address | R-6 |
| TC-E-2730 | landing `#transactions` with a portfolio | open from the portfolio ring link with state, ST-A two portfolios | Transactions selected; picker shows that portfolio; heading focused | R-6 |
| TC-E-2731 | the tab beats the hash | `?tab=ceo#position` | CEO history; `document.activeElement` is body or the `h1`; Position not focused | R-6 |
| TC-E-2732 | the app's links | portfolio holdings ticker link, ring legend entry, Edit stock's Position link: click each | each lands on `?tab=transactions#position` with Transactions selected and the Position heading focused | R-6 |
| TC-E-2733 | keyboard in the tab list | focus the Overview tab; ArrowRight, End, Home, ArrowLeft; then Tab | arrows and Home/End move and select (automatic); Tab from the list goes to the panel (the panel is a tab stop: see gap G-2) and the next Tab to its first control | R-7 |
| TC-E-2734 | focus stays after a switch | click a tab with the mouse, then press Tab | focus was on the tab after the click; the next stop is inside the shown panel, never inside a hidden one | R-7 |
| TC-E-2735 | axe on `ST_STATES`, light | each state below | no axe violation | R-7 |
| TC-E-2736 | axe, dark | same states | no violation | R-7 |
| TC-E-2737 | axe, Thai light | same states, language switched in place | no violation | R-7, R-8 |
| TC-E-2738 | axe, Thai dark | same states | no violation | R-7, R-8 |
| TC-E-2739 | no overflow at 360 px | each tab at 360 px, English | `scrollWidth <= clientWidth` for the page; the tab list is inside an `overflow-x-auto` box | R-7 |
| TC-E-2740 | the Thai tab list at 360 px | each tab at 360 px in Thai | the page does not scroll sideways; the tab list scrolls inside its own box; all three tabs reachable (scroll or keyboard); no clipped text | R-7, R-8 |
| TC-E-2741 | 768 px and 1280 px | each tab at 768 (sidebar open) and 1280 | no page overflow; Overview shows two columns at 1280 and one at 768; the Transactions table is in its own scroll box | R-2, R-7 |
| TC-E-2742 | Thai texts | switch to Thai on each tab | tab list and labels in Thai; no English tab text; address unchanged; no request except the settings save | R-8 |
| TC-E-2743 | one Position card in a real browser | held stock at 360 and 1280 px | one visible Position heading; the page has one `h2` named Position in the DOM (not two copies) | R-2 |
| TC-E-2744 | privacy | a switch with sentinel note text typed and kept | the address, title and storage never carry typed text; only `tab`, `tsort`, `tdir`, `tpage` appear | R-3 |
| TC-E-2745 | the other spec families still reach their sections | the existing `ss-`, `ce-`, `pc-`, `dt-`, `tl-`, `sr-` and `hc-` specs | green with their openers writing `?tab=`; none relies on a hidden section | R-2 |

#### `ST_STATES` (axe, overflow, Thai; each is run in the four variants light, dark, Thai light, Thai dark)

| State | How it is entered |
|---|---|
| overview | `/stocks/:id` |
| transactions | `?tab=transactions` |
| ceo | `?tab=ceo` |
| trade-dialog | Transactions, Add trade (modal) |
| ceo-dialog | CEO history, Add year (modal) |
| thesis-dialog | Overview, Add entry (modal) |
| delete-dialog-from-transactions | Transactions, More, Delete (modal) |
| bad-tab | `?tab=financials` (with the note) |

## Step 4: Test data

| Dataset | Content | Used by |
|---|---|---|
| ST-A | one held stock `ADBE` with trades in two portfolios (`Main` USD, `Alt` USD; 60 trades, one a day, so the table has two pages), 3 thesis entries, 2 relations, 3 CEO years, 2 lists, 2 value chains; a second stock `KO` with nothing | all `TC-E-27xx`, `TC-C-2720..2739` |
| ST-B | a stock with no lists, theses, trades, CEO rows or relations | `TC-C-2722` |
| ST-C | 130 trades in one portfolio | `TC-C-2738`, `2739` |
| ST-D | a user with two portfolios and a ring legend (portfolio page) | `TC-C-2743`, `TC-E-2730`, `2732` |
| ST-E | sentinel note and invalidation text | `TC-E-2744` |

## Traceability

| Rule | Cases |
|---|---|
| R-1 | TC-U-2702, TC-C-2721, 2722, TC-E-2720 |
| R-2 | TC-U-2702, 2707, TC-C-2723, 2724, 2725, 2726, 2727, TC-E-2720, 2741, 2743, 2745 |
| R-3 | TC-U-2700, 2701, 2704, TC-C-2720, 2728, 2730, 2731, 2749, TC-E-2721, 2722, 2723, 2744 |
| R-4 | TC-U-2703, TC-C-2728, 2729, 2738, TC-E-2724, 2725 |
| R-5 | TC-U-2705, 2706, TC-C-2732, 2733, 2734, 2735, 2736, 2737, 2738, 2739, TC-E-2725, 2726, 2727, 2728 |
| R-6 | TC-U-2710, 2711, 2712, TC-C-2720, 2740, 2741, 2742, 2743, 2749, TC-E-2729, 2730, 2731, 2732 |
| R-7 | TC-C-2744, 2745, TC-E-2733, 2734, 2735, 2736, 2737, 2738, 2739, 2740, 2741 |
| R-8 | TC-U-2708, TC-C-2746, 2747, TC-E-2737, 2738, 2740, 2742 |
| R-9 | TC-U-2700, TC-C-2748 |

Every rule R-1..R-9 has at least one case; every case has its Level in its id, its input and expected output in its row,
its preconditions in the dataset or the row, and the mock it needs (`StubApi` for `TC-C`, `seedStA` and `apiAs` for `TC-E`).

## Coverage matrix

| Test area | Unit | Component | E2E | Covered |
|---|---|---|---|---|
| Happy path (default, switch) | TC-U-2702, 2703 | TC-C-2721..2729 | TC-E-2720, 2721 | yes |
| Address and history (reload, Back, deep link) | TC-U-2700, 2701 | TC-C-2720, 2728, 2730 | TC-E-2721, 2722 | yes |
| Bad values | TC-U-2700, 2704 | TC-C-2731 | TC-E-2723 | yes |
| Panels kept mounted | TC-U-2705, 2706 | TC-C-2732..2739 | TC-E-2725..2728 | yes |
| Landings and links | TC-U-2710..2712 | TC-C-2740..2743 | TC-E-2729..2732 | yes |
| Keyboard and a11y | n/a | TC-C-2744, 2745 | TC-E-2733..2738 | yes |
| Responsive (360, 768, 1280, Thai list) | n/a | TC-C-2724, 2726 | TC-E-2739..2743 | yes |
| i18n | TC-U-2708 | TC-C-2746, 2747 | TC-E-2742 | yes |
| Privacy | n/a | TC-C-2749 | TC-E-2744 | yes |
| Performance | n/a | n/a | n/a | no: a tab switch is a client state change with no request (R-4); TC-C-2729 and TC-E-2724 prove "no request", which is the whole budget |
| Security | n/a | n/a | n/a | no new surface: no endpoint, no stored data, the address carries only a fixed word |

## Gaps and risks

- **G-1** R-2 says "Lists and Thesis in the side column from `lg`". The built page puts Lists first and Thesis second in the
  side column, and Classification, Value chains, Relations in the main column, so below `lg` the DOM order is
  Classification, Value chains, Relations, Lists, Thesis, not the order in R-2 (Classification, Value chains, Lists,
  Relations, Thesis). `TC-C-2724` pins the order R-2 names. If the build does not match, T-004 records it as a finding
  and pins the actual order with `test.fail` until the owner decides which is right.
- **G-2** R-7 says Tab from the tab list reaches the panel's first control. Radix gives each `TabsContent` `tabIndex=0`,
  so the panel itself is a tab stop between the tab list and its first control (seen in `sl-lists` TC-E-123). `TC-E-2733`
  pins the real order (tab, panel, first control); if the owner wants no panel stop, the build changes, not the test.
- **G-3** A modal dialog makes the tab list inert, so "switch with a dialog open" can only happen through the router or
  history; `TC-C-2733` and `TC-E-2727` do that and say so.
- **G-4** `TC-C-2739` pins what the trade table does on a page past the end while it is hidden; the existing behaviour (a
  note, or a silent rewrite when rows shrank) is the oracle, not a new rule.
- **G-5** The portfolio holdings link is covered by `TC-C-2743` only; the T-002 edit changed `holdings-cells.tsx` with no
  unit test of its own (the ring legend and the Edit form links were updated in their existing tests).

## Status of the dev-plan cases (`TC-U-27xx`)

| Case | Where | State |
|---|---|---|
| TC-U-2700, 2701 | `features/stocks/stock-tab.test.ts` | automated, passing |
| TC-U-2702, 2703, 2704, 2707, 2708 | `features/stocks/stock-tabs-cases.test.tsx` | automated, passing |
| TC-U-2705, 2706 | same file | automated, passing |
| TC-U-2710, 2711 | same file | automated, passing |
| TC-U-2712 | ring legend and Edit form: `portfolio-ring-card.test.tsx`, `first-buy-form.test.tsx`; holdings link: not yet (see G-5) | partly automated; `TC-C-2743` closes it |

## Retired and changed ids of earlier slices

| Id | Change |
|---|---|
| TC-C-2460 (CEO section order) | now reads "sits on its own tab, after Relations and Thesis" (the CEO card moved to its own panel) |
| the `getAllBy…'Position'` queries (`thesis-section.test.tsx`, `transactions/test-helpers.tsx`) | now `getBy`: one Position card |
| TC-E-123 (`sl-lists`) | the tab order now passes through the tab list and the Overview panel before Edit chains |
| the stock-page specs of `ss-`, `ce-`, `pc-`, `dt-`, `hc-`, `tl-`, `pf-` | open the tab their section lives on (`?tab=transactions` or `?tab=ceo`); no id changes |
