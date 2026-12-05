---
version: 1.0
status: approved
date: 2026-12-06
requires: design.md
---

# UX/UI Design: Favorite Stocks

As in the earlier slices, there are no mockups. The screens build on the `sidebar-08` shell, the
theme tokens in `apps/web/src/index.css` and the installed `ui/` components. **No new shadcn
component, colour or radius.** This slice uses `button`, `table`, `checkbox` (Filters sheet),
`select` (Scope), `sidebar`, `card` and `sonner`, plus lucide's `StarIcon`.

Patterns that apply unchanged:

- the [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists: page
  header and focus, toasts, the contrast rule;
- the Filters sheet, result line and address rules of
  [Search, Filter and Export](../../search-filter-export/v1.0/ux-design.md);
- the Scope select and its "nothing in this scope" card of
  [Holdings and Concentration](../../holdings-concentration/v1.0/ux-design.md) (`noneHeld`).

## Screens in Scope

- **Star toggle** — one component, used in three places ([FR-005](requirements.md#fr-005),
  [FR-006](requirements.md#fr-006), [FR-007](requirements.md#fr-007)).
- **Stock tables** on `/stocks` and `/lists/:id` — a new first column, sortable
  ([FR-009](requirements.md#fr-009)).
- **Stock page header** — `/stocks/:id`, the star before the ticker.
- **Filters sheet** — the Favorite section ([FR-008](requirements.md#fr-008)).
- **Scope select** on `/concentration` and `/chains`, and its empty card
  ([FR-010](requirements.md#fr-010), [FR-011](requirements.md#fr-011)).
- **Sidebar** — the Favorites entry ([FR-012](requirements.md#fr-012)).
- **`/stocks?favorite=yes` with no favorites** — empty card ([FR-013](requirements.md#fr-013)).
- **Save failure toast** ([FR-007](requirements.md#fr-007)).

Exports and backups have no screen change: the files gain a column ([FR-014](requirements.md#fr-014)).

## Lo-fi Wireframes

### Star toggle states

<pre>
 off          on           pressed, saving     save failed
 [ ☆ ]        [ ★ ]        [ ★ ]  (no spinner)  [ ☆ ]  + toast "Couldn't save the star for AAPL. [Retry]"
 outline      filled       shows the new value  back to the last stored value
</pre>

- **Annotations** — No spinner and no disabled state while saving. A second press during a save
  sends the new wanted value. The last request wins, because each one states the value
  ([FR-002](requirements.md#fr-002)).

### Stocks table

<pre>
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ [Search stocks…            ]  [ Filters 1 active ]                    [Export ▾] [+ Add] │
│ 4 of 37 stocks · Favorite: Yes                                                           │
├────┬────────┬──────────────────────┬────────┬──────────┬──────────┬──────┬───────┬───────┤
│ ★⇅ │ Ticker⇅│ Name ⇅               │ Market⇅│ Exchange │ Sector ⇅ │Held ⇅│ Size  │ Lists │
├────┼────────┼──────────────────────┼────────┼──────────┼──────────┼──────┼───────┼───────┤
│[★] │ AAPL   │ Apple Inc.           │ US     │ NASDAQ   │ Tech     │ Held │ Mega  │ Core  │
│[★] │ CPALL  │ CP All PCL           │ TH     │ SET      │ Staples  │  —   │ Large │       │
│[☆] │ MSFT   │ Microsoft Corp.      │ US     │ NASDAQ   │ Tech     │ Held │ Mega  │ Core  │
└────┴────────┴──────────────────────┴────────┴──────────┴──────────┴──────┴───────┴───────┘
  ↑ sticky with Ticker on narrow screens
</pre>

- **Layout notes**
  - **Placement:** the star is the first column, so the eye meets it before the ticker.
  - **Header:** the header is a sort button with a star icon, a screen-reader name "Favorite" and
    the existing sort arrow.
  - **Narrow screens:** Star and Ticker are both sticky on the left.
- **User flow**
  - **Press:** pressing a star never opens the stock, though the rest of the row still does.
  - **Leaving a favorites-only view:** with Favorite = Yes picked, unstarring a row removes it. Focus
    moves to the next row's star, else the previous one, else the h1. A polite status says
    `AAPL removed from favorites`.
- **Annotations** — The tooltip-free icon relies on its `aria-label` and on the column header for
  meaning. A `title` is **not** added, because it would duplicate the name for screen readers and
  show English-only native tooltips.

### Stock page header

<pre>
│ Stocks › AAPL                                                                       │
│ [★] AAPL  Apple Inc.                                           [✎ Edit]  [⋯]        │
│     US · NASDAQ · USD                                                               │
</pre>

- **Layout notes** — The star sits in the same flex row as the h1, before it, vertically centred on
  the first line. It is not inside the h1, so the heading text stays `AAPL Apple Inc.`.
  `PageHeader` gains an optional `leading` slot for it.
- **User flow** — Page load focuses the h1 as today; Shift+Tab reaches the star; Tab from the
  star goes to Edit.

### Filters sheet — Favorite section

<pre>
│ Held                         │
│ [ ] Yes, 12 stocks           │
│ [ ] No, 25 stocks            │
│ Favorite                     │
│ [x] Yes, 4 stocks            │
│ [ ] No, 33 stocks            │
│ Exchange                     │
</pre>

- **Annotations** — Same section component as Held: a `fieldset` and a `legend`, checkboxes named
  `<value>, <N> stocks`. There is no "Not set", because every stock has a value.

### Scope select and empty card (`/concentration`, `/chains`)

<pre>
 Scope [ Favorites (4)        ▾ ]          ┌ Scope ──────────────────┐
                                           │ All stocks (37)          │
                                           │ Held (12)                │
                                           │ Favorites (4)            │
                                           │ ── Lists ──              │
                                           │ Core (9)                 │
                                           └──────────────────────────┘

 Favorites scope, nothing starred:
 ┌────────────────────────────────────────────────────────┐
 │ ☆  No stock is starred yet.                            │
 │    Press the star beside a stock to add it.            │
 │    [ Go to Stocks ]                                    │
 └────────────────────────────────────────────────────────┘
</pre>

- **Layout notes** — The card is the same one used by `noneHeld` (concentration) and by the chains
  page's empty card. Only the text, the icon and the link change.
- **User flow** — The address keeps `scope=favorites`; the controls stay on screen, so the
  investor can switch scope back without leaving.

### Sidebar

<pre>
 Portfolio
   📈 Stocks
   ★  Favorites        ← active on /stocks?favorite=yes
   ◔  Concentration
   ⎇  Chains
   ☰  Lists
   ⇅  Import / Export
</pre>

- **Annotations** — In icon-collapsed mode the tooltip reads `Favorites`, like the other entries.
  Choosing Stocks from Favorites drops the filter, since the Stocks link is plain `/stocks`.

### `/stocks?favorite=yes` with no favorite

<pre>
│ [Search stocks…            ]  [ Filters 1 active ]                                        │
│ 0 of 37 stocks · Favorite: Yes                                                            │
│ ┌────────────────────────────────────────────────────────────┐                            │
│ │ ☆  No favorites yet                                        │                            │
│ │    Press the star beside a stock to add it.                │                            │
│ │    [ Clear filters ]                                        │                            │
│ └────────────────────────────────────────────────────────────┘                            │
</pre>

- **Annotations** — Shown only when the favorite picks are exactly `yes` and no stock has the
  flag. Otherwise the usual "No stocks match" card applies ([FR-013](requirements.md#fr-013)).
  `Clear filters` is the existing action of the no-match card.

## Hi-fi Component Specs

### Spec: FavoriteButton

#### Layout

- **Wrapper** — `Button variant="ghost" size="icon"` with `className="size-8"` (32 × 32 px
  target, [NFR-004](requirements.md#nfr-004)).
- **Responsive** — Same size at every width.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Toggle | `Button` | `ghost` / `icon` | `size-8 shrink-0` | default; hover `bg-accent`; focus-visible ring as Button; pressed = on |
| Icon, off | `StarIcon` | — | `size-4 text-muted-foreground` (stroke only) | — |
| Icon, on | `StarIcon` | — | `size-4 text-foreground fill-current` | — |
| Status (table only) | `span role="status" aria-live="polite"` | — | `sr-only` | announces removal from a favorites-only view |
| Failure toast | sonner `toast.error` | — | — | message + `action: { label: Retry }` |

- **Colour** — No yellow. A new hue would need a new token and a contrast check in four
  variants, while foreground and muted-foreground are already measured. The on and off states
  differ in **shape** (filled against outline), not only in colour.

#### Accessibility

- **Contrast** — Both icons sit on `--background`, `--card` or a hovered row (`bg-muted/50`). The
  icon is a non-text graphic and needs 3:1:
  - `--foreground` against the background: about 15:1 in light and about 14:1 in dark.
  - `--muted-foreground` against the background: about 13:1 in light and about 6:1 in dark.
  - The E2E contrast helper measures them over the hovered row.
- **ARIA roles** — `button` with `aria-pressed="true|false"` and
  `aria-label="Favorite AAPL"` (Thai: `รายการโปรด AAPL`). The label does not change with the state.
- **Keyboard navigation** — Tab reaches it, and Space or Enter toggles it. In a table row it comes
  before the ticker link. Pressing it does not move focus.

### Spec: star column header

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Header cell | `TableHead` (via `SortHead`) | — | `w-10 sticky left-0 bg-background` | `aria-sort` as other sortable heads |
| Sort button | `Button` | `ghost` / `sm` | as `SortHead` | label: `StarIcon` + `sr-only` "Favorite" + sort arrow |
| Ticker head and cell | — | — | change `left-0` to `left-10` | — |

- **Sorting** — The first press sorts ascending, favorites first. The caption reads
  "sorted by Favorite, ascending".

### Spec: Stock page header

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Title row | `div` (new `PageHeader` `leading` slot) | — | `flex items-center gap-2` | — |
| Star | `FavoriteButton` | as above | `-ml-1.5` (optical alignment) | as above |

### Spec: Empty cards

| Element | Component | Text key (en) |
|---------|-----------|---------------|
| Scope empty, concentration | existing scope-empty card | `concentration:empty.noneFavorite` "No stock is starred yet.", `concentration:empty.markFavorites` "Press the star beside a stock to add it.", link `Go to Stocks` → `/stocks` |
| Scope empty, chains | existing chains empty card | `chains:empty.noneFavorite…`, same words |
| Stocks, no favorites | existing no-match card | `stocks:empty.noFavoritesTitle` "No favorites yet", body as above, `Clear filters` |

The icon is `StarIcon` with `text-muted-foreground` and `aria-hidden`.

### Spec: Sidebar entry

| Element | Component | Notes |
|---------|-----------|-------|
| Item | `SidebarMenuButton asChild` + `NavLink` | `to="/stocks?favorite=yes"`, icon `StarIcon`, label `common:nav.favorites` |
| Active | `isActive` | `pathname === '/stocks' && getAll('favorite')` is `['yes']`; `Stocks` is then not active |

## Responsive summary

| Width | Change |
|-------|--------|
| < 640 px | The table scrolls inside its box; the Star and Ticker columns stay sticky. Stock page: the star and h1 stay on one line, and the name wraps under them. The Filters sheet is a bottom sheet as today. |
| 360 px | No page-level horizontal scroll ([NFR-005](requirements.md#nfr-005)); the star stays a 32 px target. |
| ≥ 768 px | No change; the Scope select behaves as today. |

## Thai

| Key | English | Thai |
|-----|---------|------|
| nav | Favorites | รายการโปรด |
| star name | Favorite {{ticker}} | รายการโปรด {{ticker}} |
| column | Favorite | รายการโปรด |
| filter values | Yes / No | ใช่ / ไม่ใช่ (as Held) |
| scope | Favorites ({{count}}) | รายการโปรด ({{count}}) |
| removed status | {{ticker}} removed from favorites | นำ {{ticker}} ออกจากรายการโปรดแล้ว |
| toast | Couldn't save the star for {{ticker}}. | บันทึกรายการโปรดของ {{ticker}} ไม่สำเร็จ |
| retry | Retry | ลองอีกครั้ง (existing key) |
| empty | No favorites yet | ยังไม่มีรายการโปรด |
| empty body | Press the star beside a stock to add it. | กดรูปดาวข้างหุ้นเพื่อเพิ่ม |

The canonical values `yes`, `no` and `favorites` stay English in the address
([FR-016](requirements.md#fr-016)).

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | A save is invisible while in flight | 1 | Intended: the star shows the outcome at once; a failure is a toast |
| 3 | User control and freedom | An unstar in a favorites-only view removes the row | 2 | The polite status names it; the star is one press away again from `/stocks` |
| 4 | Consistency and standards | `Favorites` and `Stocks` share a path | 2 | ADR-005: only one is active at a time |
| 5 | Error prevention | Double press | 1 | Each request states the value; the last one wins |
| 6 | Recognition rather than recall | An icon-only column | 2 | Sortable header with a name, a sidebar label and a filter section all use the word |
| 8 | Aesthetic and minimalist design | Yet another column | 1 | 40 px wide, first column, no text |

There is no score-3 or score-4 issue.

### Accessibility Audit

- **WCAG AA** — Pass by design:
  - the icon contrast is above 3:1 in light, dark, Thai light and Thai dark;
  - the target is at least 24 px;
  - the state is not shown by colour alone;
  - the name is not empty.

  The E2E axe walker gets these states: the table with stars (on, off, focused), the
  stock page header, the Filters sheet with Favorite ticked, the Favorites scope empty card on both
  pages, `/stocks?favorite=yes` empty, and the failure toast.
- **Keyboard flow** — Confirmed:
  - **Table row:** star, then ticker link, then the row action if there is one.
  - **Stock page:** the h1 takes focus on load, Shift+Tab reaches the star, and Tab goes to Edit.
  - **Row leaving the view:** focus goes to the next row's star, else the previous one, else the h1.
