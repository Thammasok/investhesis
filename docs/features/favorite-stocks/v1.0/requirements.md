---
version: 1.0
status: approved
date: 2026-12-06
source: owner request 2026-12-06 ("add feature favorite stocks")
---

# Requirements: Favorite Stocks

The investor marks the stocks they care about most with a **star**. A favorite is a yes/no flag on
the stock itself, separate from named lists: starring a stock does not add it to a list, and
removing it from a list does not unstar it. Favorites can be found again from every place that
already narrows stocks: the tables, the Filters sheet, the Scope selector, and a sidebar shortcut.

## Decisions taken for this slice

These are owner decisions of 2026-12-06.

- **A star flag on the stock**, not a built-in list and not an ordered set. There is no manual
  order of favorites.
- **No limit.** Any number of stocks can be favorites.
- **Instant toggle.** One press stars or unstars; there is no confirm dialog and no Undo toast,
  because the same press reverses it.
- **Shown in:** a star toggle on the stock tables and the stock page; a Favorite filter and a
  sortable star column; a `Favorites` choice in Scope on `/concentration` and `/chains`; a
  `Favorites` entry in the sidebar.
- **Files:** the CSV export and the JSON and CSV backups carry the flag; import does not read it
  (like `held` and `lists` today).

## Actors

- **Investor (owner)** — the signed-in user. Favorites are private to their account, like every
  other row ([NFR-003](#nfr-003)).

## Use Cases

### UC-001

**Star a stock** — While scanning `/stocks`, a list page or a stock's page, the investor presses
the star beside a stock. It fills at once and stays filled after a reload. Pressing it again
unstars the stock.

### UC-002

**See only my favorites** — The investor opens the sidebar's `Favorites` entry, or ticks
Favorite = Yes in the Filters sheet, and sees only starred stocks. They can sort the table so
favorites come first.

### UC-003

**Study my favorites' concentration and chains** — On `/concentration` or `/chains` the investor
picks Scope = `Favorites` and the groups, lanes and graph show only starred stocks.

### UC-004

**Keep favorites in my files** — The investor exports stocks or downloads a backup and finds
which stocks were starred.

## Functional Requirements

### FR-001

The system SHALL store, for each saved stock, a **favorite** flag that is either `true` or
`false`. A stock saved before this slice, and every new stock, starts as `false`. Deleting a stock
removes its flag with it.

### FR-002

The system SHALL let the investor set a stock's favorite flag to an explicit value (`true` or
`false`). Setting the value it already has SHALL succeed and change nothing, so two tabs, a
double press or a retried request never flip the flag the wrong way. Setting the flag of a stock
that does not exist, or that belongs to another user, SHALL answer `404 not_found`.

### FR-003

Setting the favorite flag SHALL NOT change any other field of the stock (lens values and their
sources, holding, list membership, chains, thesis entries, relations).

### FR-004

Every stock the API returns (`GET /stocks`, `GET /stocks/{id}`, and the answers of the stock
writes) SHALL carry its `favorite` flag.

### FR-005

The stock tables on `/stocks` and `/lists/:id` SHALL show a **star toggle** on every row. It is a
button whose accessible name names the stock (for example `Favorite AAPL`) and whose pressed state
(`aria-pressed`) is the flag. Pressing it SHALL NOT open the stock page.

### FR-006

The stock page (`/stocks/:id`) SHALL show the same star toggle in its header, beside the ticker.

### FR-007

Pressing a star SHALL show the new state at once (before the server answers) and send one request
that sets the flag to that state. If the request fails, the star SHALL go back to the state the
server holds and an error toast SHALL say the change was not saved, with a **Retry** action. A
`401` follows the existing session-ended path and raises no toast of its own.

### FR-008

The Filters sheet SHALL have a **Favorite** filter with the values `Yes` and `No`, placed right
after Held. It follows the existing filter rules: one repeatable address parameter `favorite`
with the canonical values `yes` and `no`, counts per value over the stocks in view, OR within the
filter and AND with the others, an unknown value dropped with one note and the address not
rewritten. A filter change SHALL send no request.

### FR-009

The stock tables SHALL have a sortable **star column** (sort key `favorite`). Ascending puts
favorites first, then the rest; within each group, ticker ascending. Descending puts non-favorites
first. The default sort (ticker ascending) is unchanged.

### FR-010

The Scope selector on `/concentration` and `/chains` SHALL offer **`Favorites`** after `Held` and
before the named lists, written as `scope=favorites`. It narrows the stocks in view to those with
the flag set, exactly as `held` narrows to held stocks; search, filters, lenses, measure, view and
chain choice apply on top of it. A scope change SHALL send no request.

### FR-011

When the Favorites scope holds no stock, `/concentration` and `/chains` SHALL show an empty state
that says no stock is starred yet and links to `/stocks`.

### FR-012

The sidebar SHALL have a **`Favorites`** entry, after `Stocks`, that opens `/stocks?favorite=yes`.
It counts as the active entry when the address is `/stocks` with `favorite=yes` as its only
favorite value; `Stocks` is then not active. On a phone, tapping it closes the sidebar sheet, as
the other entries do.

### FR-013

When `/stocks?favorite=yes` matches no stock because none is starred, the page SHALL say so
("No favorites yet — press the star beside a stock to add it") instead of the generic
no-match text. When stocks are starred but other filters hide them, the existing no-match text
applies.

### FR-014

The CSV stock export (`ExportMenu`, file and clipboard) and the CSV backup SHALL have a
**`favorite`** column with `yes` or `no`, after the existing `held` column. The JSON backup SHALL
carry `favorite` (boolean) on every stock, in the next backup format version (the one after the
version that is current when this slice starts; `BackupV6` if Stock Shares v1.0 has shipped
`BackupV5` by then).

### FR-015

Import (preview and confirm) SHALL treat a `favorite` column as known and unmapped: no "Unknown
column" warning, listed once in the preview's ignored columns, never written. An `update` import
SHALL leave the stock's favorite flag as it is.

### FR-016

All new text (star names, column header, filter name and values, scope label, sidebar entry,
toasts, empty states) SHALL exist in English and Thai. Addresses, files, clipboard text and the
canonical values `yes`, `no` and `favorites` stay English in both languages.

## Non-Functional Requirements

### NFR-001

**Responsiveness** — A pressed star SHALL show its new state within 100 ms, whatever the network.
`PUT`/`DELETE` of the flag (or whatever write the design chooses) SHALL answer within 300 ms at
p95 on the local stack with 1,000 stocks, measured in an API test.

### NFR-002

**No request on narrowing** — Changing the Favorite filter, the star-column sort or the Favorites
scope SHALL send no network request, as for every other filter, sort and scope today.

### NFR-003

**Privacy** — The flag is stored with the user id of its stock; an investor reads and writes only
their own stocks' flags. The table, or the column, is not reachable through the Supabase Data API
(RLS on, no policy), like every other application table.

### NFR-004

**Accessibility** — The star toggle meets WCAG 2.2 AA: it is reachable and operable by keyboard
(Tab, then Space or Enter), its target is at least 24 × 24 CSS px, its icon reaches 3:1 against
its background in light and dark themes in both states, the state is not shown by colour alone
(filled against outline star), and a change is announced through its pressed state. axe finds no
violation on the touched screens in light, dark, Thai light and Thai dark.

### NFR-005

**Responsive layout** — At 360 px wide the star stays visible on every table row and on the stock
page without a horizontal scroll of the page.

### NFR-006

**Compatibility** — The migration adds the flag to existing stocks without changing any other
data; concentration, chains, exports and backups of an account with no favorites are identical
to before, apart from the new `favorite` column and key.

## Constraints

- Stack, structure and conventions as in `CLAUDE.md`: Supabase migration in `supabase/migrations/`,
  Fastify module routes, Drizzle typings checked by the drift test, shared rules in
  `@investhesis/domain`, React Router data mode with `revalidateOnSubmitOrPathChange`.
- Filter, sort and scope reuse `STOCK_FILTERS`, `SORTABLE_COLUMNS` and `readScope`/`stocksInScope`;
  no second filtering path.
- The backup format change must not collide with Stock Shares v1.0's `BackupV5`; whichever slice
  ships second takes the next version.

## Out of Scope

- An ordered or ranked set of favorites, groups of favorites, or more than one kind of mark.
- A cap on the number of favorites.
- Undo toast or confirm on unstar.
- A star in the Add stock and Edit stock forms, on the concentration groups, in the chain lanes or
  on graph nodes.
- Reading `favorite` on import, and starring many stocks at once (bulk actions).
- A list of starred tickers inside the sidebar (only the `Favorites` link).
- Notifications, alerts or price tracking for favorites.

## Open Questions

### OQ-1

Should the stock page's Delete dialog mention that the stock is a favorite? Proposed: no, the
flag goes with the stock and needs no warning.
