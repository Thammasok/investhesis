---
version: 1.0
status: active
date: 2026-12-06
requires: requirements.md, design.md, ux-design.md
---

# Test Cases: Favorite Stocks

Designed for T-005 and automated in T-006. The `TC-U-17xx` cases are the TDD contracts inside
[dev-plan.md](dev-plan.md) (T-001..T-004); this file adds the `TC-A-` (API and database), `TC-C-`
(web component) and `TC-E-` (end-to-end) cases and maps every requirement to at least one case.
Every test title starts with its id. Ids with the same number but a different letter are different
cases.

## Step 0: System under test

| Part | What it is | Boundary |
|---|---|---|
| Domain | `FavoriteInput`, the `favorite` filter, the `favorite` export column, `BackupV5` | pure functions, no I/O |
| Database | `app.stocks.favorite boolean not null default false` | RLS on, no policy, Data API refuses |
| API | `PUT /stocks/{id}/favorite`, `favorite` on every stock answer, the two backups, import ignoring the column | Fastify `app.inject` on the real local database; the fixed mock user and signed Supabase tokens |
| Web | `FavoriteButton`, keyed fetcher, overlay, star column and sort, Favorite filter, Favorites scope, sidebar entry, empty cards | Vitest + Testing Library with `StubApi`; no network |
| E2E | the same through a real browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back |

Out of the SUT: Supabase Auth itself, the Radix and sonner internals, and the Stock Shares slice.

## Step 1: Business flow

1. Investor opens `/stocks` and presses a star: the star fills at once, one `PUT` goes out, no
   `GET` follows, the flag survives a reload.
2. Investor opens Favorites in the sidebar (`/stocks?favorite=yes`), unstars a row: the row leaves
   the view, focus moves to the next star and a polite status says so.
3. Investor picks Scope = Favorites on `/concentration` and `/chains`: only starred stocks count.
4. Investor exports a CSV and a backup: the `favorite` column and key carry the flag; importing the
   same file leaves every flag as it was.

### State transition of the toggle

| From | Event | To | Effect |
|---|---|---|---|
| off | press | pending on | shows on at once; `PUT {favorite:true}` |
| pending on | answer 200 | on | overlay holds the answered value; no re-read |
| pending on | answer 5xx / network | off | star reverts; toast with Retry |
| on | press | pending off | shows off at once; `PUT {favorite:false}` |
| pending off | answer 200 | off | overlay holds the answered value |
| pending off | answer 5xx / network | on | star reverts; toast with Retry |
| any pending | press again | pending (new value) | a new `PUT` with the new wanted value; the last one wins |
| any | loader re-read with a new stocks array | stored value | overlay dropped |
| any pending | answer 401 | stored value | no toast; session-ended path |
| failed | Retry | pending (same wanted value) | one more `PUT` |

## Step 2: Field specification

| Field | Type | Rule | Valid | Invalid |
|---|---|---|---|---|
| body `favorite` | boolean | required, strict object | `true`, `false` | missing, `"yes"`, `1`, `null`, extra key `x` |
| path `id` | uuid | must be the caller's stock | own stock | random uuid (404), `abc` (400), other user's (404) |
| address `favorite` | repeatable | values `yes`, `no` | `yes`, `no`, both | `maybe` (note, dropped, address kept), empty (dropped with one note) |
| address `scope` | enum | `all`, `held`, `favorites`, list id | `favorites` | `favourites` (note, falls back to all) |
| address `sort` | enum | `favorite` is a sortable column | `sort=favorite`, `dir=desc` | `sort=fav` (note) |
| CSV `favorite` | text | export-only | `yes`, `no` | on import: ignored, never written |
| backup `stocks[].favorite` | boolean | required in `BackupV5` | `true`, `false` | missing, `"yes"`, present in `BackupV4` |

Boundaries worth a case of their own: 0 favorites, 1 favorite, all stocks favorite, 1,000 stocks
(timing), a stock with the maximum 20 chains, two lists, a holding and a thesis (nothing else
changes), a ticker with Thai text in its name (button name), 360 px width.

## Step 3 and 4: Cases

Notation: **Level**, **Pre** (preconditions), **Input**, **Expected**, **Mock** (what is faked).
The `TC-U-1700..1760` cases of the dev plan are not repeated; the traceability table lists them.

### API and database (`TC-A`)

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-A-1770 | API + DB | migration on populated data | database migrated up to the previous migration with 3 stocks, one with a holding, a list, a chain | apply `stock_favorite.sql` | every stock has `favorite = false`; all other columns equal their snapshot; column is `boolean not null default false` | none |
| TC-A-1771 | DB | Data API refuses the column | local stack running | `GET /rest/v1/stocks?select=favorite` with the anon key, then with a user token | no rows and no column are exposed (404 for the `app` schema or empty with RLS), as for the other tables | none |
| TC-A-1772 | API | two users, one flag each | users U and V each with a stock | U stars U1; V reads `GET /stocks` | V's stocks are all `false`; V's `PUT /stocks/U1/favorite` is 404; U1 still `true` | none |
| TC-A-1773 | API | the answer carries the flag in every stock read and write | stock S | `POST /stocks`, `GET /stocks`, `GET /stocks/S`, `PATCH /stocks/S {name}`, `PUT favorite` | each answer has a boolean `favorite`; POST answer `false`; PATCH keeps the stored value | none |
| TC-A-1774 | API | `updated_at` is untouched | S with a known `updated_at` | `PUT {favorite:true}` then `PUT {favorite:false}` | `updated_at` equal to before after both | `deps.now` fixed |
| TC-A-1775 | API | concurrent presses, last write wins | S | 10 `PUT`s in parallel, alternating values, the last started with `false` awaited last | every answer 200; the stored value equals the value of the last `PUT` to reach the database; no 500, no 409 | none |
| TC-A-1776 | API | idempotent under retry | S starred | the same `PUT {favorite:true}` 5 times | five 200s, flag `true`, one row | none |
| TC-A-1777 | API | the flag survives a PATCH and an update import | S starred | `PATCH /stocks/S {name}`; import with `duplicateMode=update` and a changed name | still `true` | none |
| TC-A-1778 | API | the OpenAPI spec | app built | `GET /openapi.json` | `PUT /stocks/{id}/favorite` has `bearerAuth`, body `FavoriteInput`, 200, 400, 401, 404; stock schemas list `favorite` | none |
| TC-A-1779 | API | log privacy | log stream captured, S with a distinctive ticker and name | star, unstar, a 404 and a 400 | no ticker, name, stock id or body appears in any log line; the request id does | log sink |
| TC-A-1780 | API | auth with a signed Supabase token | `supabaseIdentityResolver` with a local key set | valid token; expired token; token with the wrong audience; anonymous role | 200; 401; 401; 401, each with `WWW-Authenticate: Bearer` | signed test tokens |
| TC-A-1781 | API | favorites do not touch the list or chain counts | S in a list and a chain | star S | `GET /lists` `stockCount` and `GET /chains` `stockCount` unchanged | none |
| TC-A-1782 | API | deleting a stock deletes the flag and the route then answers 404 | S starred | `DELETE`, then `PUT` | 204 then 404; no orphan row (the column goes with the row) | none |
| TC-A-1783 | API | JSON backup carries the flag and re-parses | A starred, B plain, a holding, a thesis, a chain | `GET /exports/backup.json` | `formatVersion` 5; A `true`, B `false`; `Backup.parse` succeeds; no user id anywhere | none |
| TC-A-1784 | API | CSV backup column place and cells | same data | `GET /exports/backup.csv` | header ends `lists,held,favorite,shares,average_cost,cost_currency`; cells `yes`/`no`; BOM and CRLF as before | none |
| TC-A-1785 | API | backup of an account with no favorites | no stock starred | both backups | `favorite` is `false` / `no` on every row; everything else equals the previous format's content (NFR-006) | none |
| TC-A-1786 | API | import ignores the column and never writes it | S starred; CSV with a `FAVORITE` header (upper case) and value `no` | preview, then confirm with `skip` and with `update` | `ignoredColumns` lists it once as written; no unknown-column warning; S still `true`; a new stock in the file is created with `false` | none |
| TC-A-1787 | API | a file written by the export imports clean | export of 2 stocks, one starred | preview the export, confirm | `ignoredColumns` has `favorite` among the five; counts as before; no holding and no list membership written | none |
| TC-A-1788 | API | two-step rollback | `AppDeps` repo stub that throws on `setFavorite` | `PUT` | 500 problem body with request id, flag unchanged, no stack or SQL in the body | repository fault seam |
| TC-A-1789 | API | latency, NFR-001 | 1,000 stocks for one user | 200 `PUT`s alternating values | p95 under 300 ms, logged (timing pass, quiet machine) | none |

### Web component (`TC-C`)

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-C-1770 | component | toggle state table, all rows | `/stocks` with AAPL off | press; hold the `PUT`; then answer 200 | on at once; one `PUT`; stays on after the answer; no `GET`; then press again: off at once and a second `PUT {favorite:false}` | `StubApi` held answers |
| TC-C-1771 | component | double press sends the newest wanted value | AAPL off, `PUT` held | press twice quickly | two `PUT`s `true` then `false`; final shown state off; last answer wins | `StubApi` |
| TC-C-1772 | component | failure then Retry then success | `PUT` answers 500 then 200 | press, then press Retry in the toast | reverted, toast text and action, then on; one more `PUT` with the same wanted value | `StubApi`, `vi.mock('sonner')` |
| TC-C-1773 | component | network failure (status 0) behaves like 500 | `PUT` rejects `network_error` | press | reverted, same toast | `StubApi` |
| TC-C-1774 | component | 404 on the `PUT` (stock deleted in another tab) | `PUT` answers 404 | press | reverted; toast with the generic save-failed wording; no crash, no `RouteError` | `StubApi` |
| TC-C-1775 | component | stale-star hazard F-6 / HF-8 | `/stocks`, `PUT` held | press star, then tick a filter while it is pending, then answer the `PUT` | the star shows the answered value after the filter change; the filter change did not cancel the star; a later re-read agrees | `StubApi` |
| TC-C-1776 | component | two tabs: other tab starred first | AAPL stored `false`; loader re-reads with `true` | press star (sends `true`) | answer 200, shown `true`; no flip to `false` (idempotent PUT) | `StubApi` |
| TC-C-1777 | component | overlay survives sort and filter, dropped on re-read | AAPL starred by press | change sort, change filter, then submit a stock delete elsewhere (re-read) | the star is `true` through the first two; after the re-read it equals the new stored value | `StubApi` |
| TC-C-1778 | component | `/lists/:id` has the star and the same behaviour | a list of 2 stocks | press a star | one `PUT`; the row stays; the page does not navigate | `StubApi` |
| TC-C-1779 | component | star in a favorites-only list view moves focus (status text) | `/lists/L?favorite=yes`, 2 starred | unstar the first, then the last remaining | focus on the next star, then on the h1; polite status words in English and Thai | `StubApi` |
| TC-C-1780 | component | Space and Enter operate the star | focus on a star | Space; Enter | each toggles once; the page address stays; no row navigation | `StubApi` |
| TC-C-1781 | component | the star is not a row link | `/stocks` | click the star; click the ticker link | the star does not navigate; the ticker link does | `StubApi` |
| TC-C-1782 | component | Favorite filter section: counts, no Not set, canonical address | 5 stocks, 2 starred | open Filters, tick Yes, then also No | `?favorite=yes`, then `?favorite=yes&favorite=no`; counts `Yes, 2 stocks`, `No, 3 stocks`; no request | `StubApi` |
| TC-C-1783 | component | favorite and held and lists and search together | 6 stocks mixed | `favorite=yes&held=yes&q=a` and scope list | result is the AND of all; the result line counts match | `StubApi` |
| TC-C-1784 | component | bad address values | `/stocks?favorite=maybe&favorite=yes` | render | one note naming `maybe`; rows filtered by `yes`; address unchanged | `StubApi` |
| TC-C-1785 | component | Scope Favorites on concentration and chains with a filter on top | 2 starred in 5 | `scope=favorites&lens=sector&themes=ai` | groups count only starred stocks that match the filter; `Favorites (N)` shows the scope count | `StubApi` |
| TC-C-1786 | component | `chainStocksHref` and `concentrationHref` carry the scope | chains page, scope favorites | read the Stocks link of a chain and the See concentration link | `/stocks?favorite=yes&...` and `scope=favorites` | `StubApi` |
| TC-C-1787 | component | scope falls back on an unknown value | `/chains?scope=favourites` | render | one note; all stocks; address unchanged | `StubApi` |
| TC-C-1788 | component | empty states | no starred stock | `/stocks?favorite=yes`; `/concentration?scope=favorites`; `/chains?scope=favorites` | "No favorites yet" with Clear filters; the two scope cards with the Go to Stocks link and the Scope control still shown | `StubApi` |
| TC-C-1789 | component | the Favorite filter plus another filter hiding the starred stocks | 1 starred US stock | `?favorite=yes&market=TH` | the generic no-match card, not the no-favorites card | `StubApi` |
| TC-C-1790 | component | sidebar: active state matrix and exactly one active | app layout | the five addresses of TC-U-1757 plus `/stocks?favorite=no`, `/stocks?favorite=yes&favorite=yes`, `/lists/L` | `Stocks`, `Favorites`, `Stocks`, `Favorites`, `Stocks`, `Stocks`, `Favorites`(a repeated `yes` is still only `yes`; the dev plan rule is `getAll` equals `['yes']` exactly, so this one is `Stocks`), `Lists`; one active each time | memory router |
| TC-C-1791 | component | sidebar: phone sheet closes and tooltip | phone width | tap Favorites; hover collapsed icon | sheet closes; tooltip text `Favorites` | `matchMedia` stub |
| TC-C-1792 | component | Thai: every new string | `renderInThai` of the three table pages, the sheet, the scope, the sidebar, the toast | read names | `รายการโปรด AAPL`; filter, scope, sidebar and empty cards in Thai; values ใช่ / ไม่ใช่; `englishLeaks` empty | `renderInThai` |
| TC-C-1793 | component | literal scan and catalogue size | repository | `literal-scan` and `bundles.test` | no new allowlist entry; catalogues within 44 kB gzip | none |
| TC-C-1794 | component | no spinner and `motion-reduce` rule | `FavoriteButton` source | existing spinner rules | the button has no spinner; any transition has `motion-reduce:transition-none` | none |
| TC-C-1795 | component | star sort edge cases | 0 starred; all starred; 1 starred | click Favorite header | stable order by ticker inside each group; with all equal the order is ticker ascending | `StubApi` |
| TC-C-1796 | component | accessible name with a Thai or long stock name | ticker `PTT`, name in Thai | read the button name | `Favorite PTT` (the ticker, not the name); in Thai `รายการโปรด PTT` | `StubApi` |
| TC-C-1797 | component | static checks | the feature folder | scan sources | `FavoriteButton` imports no `@xyflow` and no route module; no `dangerouslySetInnerHTML` | none |
| TC-C-1798 | component | no request on narrowing (NFR-002) | `/stocks` and `/chains` | change the Favorite filter, the star sort and the Favorites scope | `StubApi` request log has no entry after the first load | `StubApi` |
| TC-C-1799 | component | timing of the visual change (NFR-001) | `PUT` held for 2 s | press | the pressed state is in the DOM in the same tick (under 100 ms measured by `performance.now`, logged) | `StubApi` |

### End to end (`TC-E`)

Dataset FS-A (`seedFsA`): 8 stocks, 4 US and 4 TH, two lists, 2 held, 3 starred, one stock in two
chains, one with a thesis entry.

| Id | Level | Scenario | Pre | Input | Expected | Mock |
|---|---|---|---|---|---|---|
| TC-E-1770 | E2E | star, reload, still starred | FS-A, fresh user | press star of an unstarred stock; reload | filled before the `PUT` answers; after reload filled; `apiAs.getStock` shows `favorite` true | none |
| TC-E-1771 | E2E | exactly one write and no re-read | request log on | press a star | one `PUT /stocks/:id/favorite`; no `GET /stocks` and no `GET /me` after it | none |
| TC-E-1772 | E2E | double press and slow network | route delay 1.5 s on the `PUT` | press twice | final state off; stored state off; no error toast | `page.route` delay |
| TC-E-1773 | E2E | failure and Retry | route fulfils 500 once | press, then Retry | star reverts, toast appears with Retry, then the star is on and stored on | `page.route` |
| TC-E-1774 | E2E | two tabs | two pages of one user | tab 1 stars A; tab 2 (not reloaded) unstars A, then stars A | stored value equals the last press; neither tab errors | none |
| TC-E-1775 | E2E | press during a filter change (F-6 / HF-8) | request delay on `PUT` | press star, tick a filter at once | after both settle the star and the stored flag agree, and the filter is applied | `page.route` delay |
| TC-E-1776 | E2E | star on the stock page header | FS-A | open `/stocks/:id`, press the star, go back | row shows starred; header star name is `Favorite <ticker>` | none |
| TC-E-1777 | E2E | star on a list page | FS-A | open `/lists/:id`, star a row | stored; Favorites view lists it | none |
| TC-E-1778 | E2E | Favorites sidebar entry end to end | FS-A | click Favorites | address `/stocks?favorite=yes`, 3 rows, Favorites active, Stocks not | none |
| TC-E-1779 | E2E | unstar in the Favorites view | FS-A | unstar the middle row, then the last, then the only one | focus on the next star, then previous, then the h1; status text; the empty "No favorites yet" card at the end | none |
| TC-E-1780 | E2E | Favorite filter, sort and address | FS-A | tick Yes; clear; click the star header twice | `?favorite=yes`; no request; favorites first then last; `sort=favorite&dir=desc` | none |
| TC-E-1781 | E2E | interplay: favorites x held x lists x search | FS-A | `favorite=yes&held=yes`, then add `q`, then a list scope | rows equal the AND computed from `apiAs`; counts in the sheet match | none |
| TC-E-1782 | E2E | Scope Favorites on concentration | FS-A | choose Scope Favorites, Group by sector | group counts equal the starred stocks' sectors; Over N% flags use the favorites total; no request | none |
| TC-E-1783 | E2E | Scope Favorites on chains lanes and graph | FS-A | scope Favorites, then Graph view | only starred stocks in lanes and nodes; chain with no starred stock shows as an empty area per the existing narrowed rule | none |
| TC-E-1784 | E2E | empty Favorites scope | fresh user with 3 stocks, none starred | open `/concentration?scope=favorites` | empty card, Go to Stocks link, Scope control visible | none |
| TC-E-1785 | E2E | CSV export on screen | FS-A | export with Favorite = Yes active | file has the `favorite` column after `held`; only the 3 rows, all `yes`; clipboard variant has the same cells with tabs | download capture |
| TC-E-1786 | E2E | backups | FS-A | download JSON and CSV backups | JSON `formatVersion` 5 with the flags; CSV column and values match `apiAs` | download capture |
| TC-E-1787 | E2E | import ignores the column | FS-A | re-import the CSV just exported with `update` | preview names `favorite` among ignored columns; confirm; flags unchanged | file upload |
| TC-E-1788 | E2E | two users | users U and V | U stars; V opens `/stocks` and the Favorites view | V sees no stars and no U data; V's direct `PUT` to U's stock id is 404 | none |
| TC-E-1789 | E2E | Data API refusal | supabase stack | request `rest/v1` for stocks with a user token | refused as for the other tables | none |
| TC-E-1790 | E2E | log privacy | whole-run log scan (`zz-api-logs`) | after the star specs | no ticker, name or id of the privacy test's distinctive stock in `api.log` or `dev-server.log` (without `[vite]` lines) | none |
| TC-E-1791 | E2E | axe on the touched screens | FS_STATES in four variants (light, dark, Thai light, Thai dark) | stocks table with starred and plain rows, row hover, stock page header, Filters sheet with Favorite open, Scope select open, empty cards, Favorites sidebar entry, failure toast | no axe violation on any state and variant; states that write are `fresh: true` | none |
| TC-E-1792 | E2E | contrast of both star states, four variants | FS-A | measure the icon against a plain row and a hovered row, in both states | each at least 3:1 in light, dark, Thai light, Thai dark (`contrastOver` after `applyTheme`) | none |
| TC-E-1793 | E2E | keyboard only | FS-A, pointer tracker | Tab to the star, Space, Enter, Shift+Tab from the h1 on the stock page | focus visible ring at least 3:1; each press toggles once; no pointer event recorded | none |
| TC-E-1794 | E2E | 360 px | FS-A | phone viewport on `/stocks`, `/lists/:id`, `/stocks/:id` | the star visible on every row and in the header; the page has no horizontal scroll; target at least 24 x 24 CSS px | none |
| TC-E-1795 | E2E | Thai path | FS-A, Thai language | star, filter, scope, sidebar, failure toast | every new text in Thai; canonical values in the address and files stay `yes` / `no` / `favorites` | none |
| TC-E-1796 | E2E | 1,000 stocks | `seedBig` 1,000 stocks, 300 starred | open `/stocks`, sort by the star column, press a star | sort and press respond with no long task over 200 ms; p95 of the press-to-pressed time under 100 ms, logged | none |
| TC-E-1797 | E2E | account with no favorites is as before | fresh user with 10 stocks | open the three table pages, concentration, chains | identical rows and counts as on `main`'s snapshot apart from the new column; no console error | none |
| TC-E-1798 | E2E | session expiry on a press | token removed server side | press a star | star reverts, no toast of its own, the sign-in page opens through the session-ended path | `page.route` 401 |
| TC-E-1799 | E2E | direct visit of the action route | FS-A | open `/stocks/:id/favorite` | redirected to `/stocks/:id`; no blank page | none |

## Traceability

| Requirement | Cases |
|---|---|
| FR-001 | TC-A-1770, 1782, TC-U-1717, 1721 |
| FR-002 | TC-U-1710, 1711, 1713, 1714, 1715, TC-A-1772, 1775, 1776, TC-C-1771, 1776, TC-E-1772, 1774 |
| FR-003 | TC-U-1712, TC-A-1774, 1777, 1781 |
| FR-004 | TC-U-1710, 1716, 1717, TC-A-1773, 1778 |
| FR-005 | TC-U-1730, 1734, TC-C-1770, 1778, 1780, 1781, 1796, TC-E-1770, 1777 |
| FR-006 | TC-U-1735, 1740, TC-E-1776 |
| FR-007 | TC-U-1731, 1732, 1733, TC-C-1770, 1772, 1773, 1774, 1799, TC-E-1771, 1773, 1798 |
| FR-008 | TC-U-1700..1704, 1750, 1751, 1752, TC-C-1782, 1783, 1784, TC-E-1780, 1781 |
| FR-009 | TC-U-1736, 1737, 1738, TC-C-1795, TC-E-1780 |
| FR-010 | TC-U-1753, 1754, 1759, TC-C-1785, 1786, 1787, TC-E-1782, 1783 |
| FR-011 | TC-U-1755, TC-C-1788, TC-E-1784 |
| FR-012 | TC-U-1757, 1758, TC-C-1790, 1791, TC-E-1778 |
| FR-013 | TC-U-1756, TC-C-1788, 1789, TC-E-1779 |
| FR-014 | TC-U-1705, 1706, 1707, 1719, TC-A-1783, 1784, 1785, TC-E-1785, 1786 |
| FR-015 | TC-U-1720, TC-A-1786, 1787, TC-E-1787 |
| FR-016 | TC-U-1742, 1760, TC-C-1792, 1793, TC-E-1795 |
| NFR-001 | TC-C-1799, TC-A-1789, TC-E-1796 |
| NFR-002 | TC-U-1751, 1754, TC-C-1798 |
| NFR-003 | TC-A-1771, 1772, 1779, 1780, TC-E-1788, 1789, 1790 |
| NFR-004 | TC-C-1780, 1794, 1796, TC-E-1791, 1792, 1793 |
| NFR-005 | TC-E-1794 |
| NFR-006 | TC-A-1770, 1785, TC-E-1797 |

Notes for T-006:

- TC-C-1790 documents the dev plan's sidebar rule: `Favorites` is active only when `getAll('favorite')`
  equals `['yes']` exactly. A repeated `yes` therefore counts as `Stocks`. If the owner prefers to
  treat a repeated `yes` as the same pick, change the rule in T-004 and the case together.
- The F-6 / HF-8 cases (TC-C-1775, TC-E-1775) must fail on a design that re-reads the loader after
  a star; they guard ADR-003.
- Timing cases (TC-A-1789, TC-E-1796) go in the timing pass and are logged, as in the earlier slices.
