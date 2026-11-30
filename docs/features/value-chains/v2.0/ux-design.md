---
version: 2.0
status: approved
date: 2026-11-30
requires: design.md
---

# UX/UI Design: Value Chains — Managed chains and membership editing

As in the earlier slices there are no mockups (`.claude/design/` does not exist in this repo): the
screens build on the `sidebar-08` shell, the theme tokens in `apps/web/src/index.css` and the
installed `ui/` components. **No new shadcn component is needed**: this slice adds uses of
`dropdown-menu`, `dialog`, `alert-dialog`, `command`, `popover`, `select`, `checkbox`,
`textarea`, `field` and `sonner`, all installed. No new colours or radii.

The v1.0 and v1.1 pages are the base: [v1.0 Value chains](../v1.0/ux-design.md#value-chains)
(Lanes cards, lane counts, Held marker, Money) and [v1.1 Graph view](../v1.1/ux-design.md#graph-view)
(chain list, canvas, header). The [Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns)
of Stock Lists apply (page header and focus, toasts, field and form errors, the contrast rule,
destructive confirm with `SOLID_DESTRUCTIVE_LIGHT`). Every text below goes through `t()` and has a
Thai string ([FR-219](requirements.md#fr-219)); the English is shown.

Patterns added by this slice:

- **Row action menu** — an icon button (`Button variant="ghost" size="icon-sm"`,
  `EllipsisIcon`) that opens a `DropdownMenu`. Its accessible name names its object: "Actions for
  AI & Semis", "Actions for TSM". Used on chain cards, the Graph header and stock entries.
- **Undo toast** — sonner toast, 5000 ms, action **Undo**, as thesis delete and list membership.
  Used after delete chain, add stocks and remove stock.
- **Position words** — `Upstream`, `Midstream`, `Downstream`, `Integrated` and `No position`,
  from the `lenses` catalogue, always text.

## Screens in Scope

- **Value chains, Lanes** — `/chains`, changed: New chain, chain menu, description, Add stocks,
  per-area Add, stock entry menu, empty chains, hidden-chains note
  ([FR-204](requirements.md#fr-204), [FR-205](requirements.md#fr-205),
  [FR-207](requirements.md#fr-207), [FR-209](requirements.md#fr-209),
  [FR-210](requirements.md#fr-210), [FR-215](requirements.md#fr-215)).
- **Value chains, Graph** — `/chains?view=graph`, changed: the chain header gets the same menu
  and Add stocks; the chain list shows empty chains ([FR-211](requirements.md#fr-211)).
- **Chain dialog** — create and edit, with the merge step (replaces the Rename dialog)
  ([FR-205](requirements.md#fr-205), [FR-206](requirements.md#fr-206)).
- **Delete chain dialog** ([FR-208](requirements.md#fr-208)).
- **Add stocks dialog** ([FR-209](requirements.md#fr-209)).
- **Stock form, Value chains section** — `/stocks/new`, `/stocks/:id/edit`
  ([FR-212](requirements.md#fr-212)).
- **Stock page, Value chains card** — `/stocks/:id` ([FR-213](requirements.md#fr-213)).
- **Import preview note** — `/import-export` ([FR-214](requirements.md#fr-214)).
- **Filters sheet and concentration labels** — unchanged layout; the Value chain and Value chain
  position sections list chains in the investor's order and positions as `AI & Semis › Upstream`
  ([FR-217](requirements.md#fr-217)).

## Lo-fi Wireframes

### Value chains, Lanes

Desktop (`md` and wider). Changes from v1.0 are marked ◆:

<pre>
┌ Sidebar ┬─ ☰ │ Value chains ──────────────────────────────────────────────────────────┐
│         │ Value chains                       ◆[+ New chain]  [◔ See concentration] │
│         │ Your stocks along each chain, from upstream to downstream.                 │
│         │                                                                            │
│         │ Scope [All stocks (42) ▾]  [🔍 Search ticker, name, theme  ] [Filters]     │
│         │ View [☰ Lanes | ⑂ Graph]                                                  │
│         │                                                                            │
│         │ ┌ ℹ 4 stocks have no value chain. [Show them] ──────────────────────────┐ │
│         │                                                                            │
│         │ ┌ AI & Semis ────────────────────◆[+ Add stocks] [Stocks →] ◆[⋯] ┐        │
│         │ │ 8 stocks · 5 held · ฿2,451,302.10                                │        │
│         │ │◆Compute, memory and the equipment that makes them.               │        │
│         │ │ ┌ Upstream ─────◆[+]┐ ┌ Midstream ────◆[+]┐ ┌ Downstream ───◆[+]┐ │        │
│         │ │ │ 2 · 1 held · 18.0%│ │ 3 · 3 held · 71.5%│ │ 2 · 1 held · 10.5%│ │        │
│         │ │ │ ASML [Held]   ◆[⋯]│ │ TSM  [Held]   ◆[⋯]│ │ MSFT [Held]   ◆[⋯]│ │        │
│         │ │ │ ASML Holding · US │ │ Taiwan Semi · US  │ │ Microsoft · US    │ │        │
│         │ │ │ ฿441,234.00       │ │ ฿1,020,000.00     │ │ ฿257,402.10       │ │        │
│         │ │ │ AMAT          ◆[⋯]│ │ …                 │ │ …                 │ │        │
│         │ │ └───────────────────┘ └───────────────────┘ └───────────────────┘ │        │
│         │ │ ┌ Integrated (spans every stage) ───────────────────────◆[+] ┐    │        │
│         │ │ │ 1 · none held        INTC  Intel · US              ◆[⋯]    │    │        │
│         │ │ └────────────────────────────────────────────────────────────┘    │        │
│         │ └──────────────────────────────────────────────────────────────────┘        │
│         │                                                                            │
│         │◆┌ EV Batteries ──────────────────[+ Add stocks] [Stocks →] [⋯] ┐           │
│         │ │ No stocks yet                                                │           │
│         │ │ ┌ Upstream ─────[+]┐ ┌ Midstream ────[+]┐ ┌ Downstream ──[+]┐│           │
│         │ │ │ No stocks        │ │ No stocks        │ │ No stocks        ││           │
│         │ │ └──────────────────┘ └──────────────────┘ └──────────────────┘│           │
│         │ └──────────────────────────────────────────────────────────────┘            │
│         │                                                                            │
│         │ Classifications are your own judgment, not investment advice.              │
└─────────┴────────────────────────────────────────────────────────────────────────────┘
</pre>

Menus:

<pre>
Chain menu [⋯]                 Stock entry menu [⋯] (TSM in Midstream)
┌──────────────────────┐       ┌──────────────────────────┐
│ ✎ Edit chain         │       │ Move to                  │
│ ↑ Move up            │       │   Upstream               │
│ ↓ Move down          │       │   Downstream             │
│ ──────────────────── │       │   Integrated             │
│ 🗑 Delete chain…      │       │   No position            │
└──────────────────────┘       │ ──────────────────────── │
(Move up disabled on the       │ ✕ Remove from chain      │
 first chain, Move down on     └──────────────────────────┘
 the last)                     (the stock's own area is not listed)
</pre>

Narrowed view ([OQ-201](requirements.md#oq-201)): a scope, search or filter hides chains with no
stock in view:

<pre>
│ Scope [Held stocks (18) ▾]  [🔍 nvda               ] [Filters]                   │
│ 1 of 18 stocks · Search: nvda × · Clear all                                     │
│ ┌ ℹ 6 chains have no stocks in this view. ─────────────────────────────────────┐│
│ ┌ AI & Semis … (only the chains with NVDA) ───────────────────────────────────┐ │
</pre>

Phone (360 px): as v1.0, lanes stack. The chain header keeps the title and `[⋯]` on the first
line; Add stocks and Stocks → wrap to the second. Each lane heading keeps its `[+]` at the right.

<pre>
┌ ☰ │ Value chains ────────────┐
│ Value chains                 │
│ [+ New chain]                │
│ [◔ See concentration]        │
│ Scope [All stocks (42)   ▾]  │
│ [🔍 Search…      ] [Filters] │
│ ┌ AI & Semis ──────────[⋯] ┐│
│ │ [+ Add stocks] [Stocks →] ││
│ │ 8 stocks · 5 held         ││
│ │ ฿2,451,302.10             ││
│ │ Compute, memory and the … ││
│ │ Upstream              [+] ││
│ │ 2 · 1 held · 18.0%        ││
│ │ ASML [Held]          [⋯]  ││
│ │ ASML Holding · US         ││
│ │ ───────────────────────── ││
│ └───────────────────────────┘│
└──────────────────────────────┘
</pre>

Other states ([FR-215](requirements.md#fr-215); v1.0 states not listed are unchanged):

<pre>
No chains saved, stocks saved               Chains saved, no stocks saved
┌──────────────────────────────────────┐    ┌ AI & Semis ── [+ Add stocks (disabled)] [⋯] ┐
│        (network icon)                │    │ Add stocks to your account first.           │
│  No value chains yet                 │    │ [+ Add stock]  [⇪ Import]                   │
│  A chain groups your stocks by where │    │ ┌ Upstream ┐ ┌ Midstream ┐ ┌ Downstream ┐   │
│  they work: upstream, midstream or   │    │ │No stocks │ │No stocks  │ │No stocks   │   │
│  downstream.                         │    └─────────────────────────────────────────────┘
│  [+ New chain]                       │
│  [Show the 42 stocks with no chain]  │    Menu action fails (move, remove, move chain)
└──────────────────────────────────────┘    toast.error "Couldn't move TSM. Try again."
                                            (nothing changed on screen)
</pre>

- **Layout notes** — unchanged grid from v1.0. Add stocks sits before Stocks → in the card's
  action group; the menu button is last. The per-area `[+]` sits in the area heading row, right
  aligned. The stock entry menu sits at the right of the entry's first line, outside the entry's
  link (two separate focus stops: the link, then its menu).
- **User flow** —
  - New chain → Chain dialog (create) → Create → toast "Created EV Batteries" → the new card at
    the end, focus on its heading.
  - `[⋯]` → Edit chain → Chain dialog (edit) → Save → toast "Saved AI & Semis" (or the merge
    flow) → focus back on that chain's `[⋯]`.
  - `[⋯]` → Move up / Move down → the card moves at once after the re-read → focus stays on its
    `[⋯]` in the new place; a screen reader hears "AI & Semis moved to 2 of 9" (live status).
  - `[⋯]` → Delete chain… → Delete chain dialog → Delete → toast "Deleted AI & Semis · 8 stocks
    left it" + Undo → focus on the next chain's heading (or the page heading).
  - Add stocks / `[+]` → Add stocks dialog (position preset to the area for `[+]`, "No position"
    preset for Add stocks) → Add N → toast "Added 2 stocks to AI & Semis" + Undo → focus on the
    area heading the stocks went to.
  - Entry `[⋯]` → Move to Upstream → the entry moves → focus on the entry in Upstream (its link).
  - Entry `[⋯]` → Remove from chain → toast "Removed TSM from AI & Semis" + Undo → focus on the
    heading of the area it left.
- **Annotations** — the description shows under the summary line, `whitespace-pre-line`, cut to 3
  lines with `line-clamp-3` and a **More** / **Less** toggle when longer. v1.0's "Also spelled"
  line and its "Set position" link are removed (names are unique; Move to replaces the link).

### Value chains, Graph

<pre>
│ ┌ Chains ──────────┐ ┌ AI & Semis ───────────[+ Add stocks] [Stocks →] [⋯] ┐ │
│ │┃AI & Semis     › │ │ 8 stocks · 5 held · ฿2,451,302.10                    │ │
│ │┃8 stocks · 5 held│ │ Compute, memory and the equipment that makes them.   │ │
│ │ Oil & Gas        │ │ ┌ canvas (unchanged from v1.1) ····················┐ │ │
│ │ 4 stocks · 2 held│ │ │ …                                                │ │ │
│ │ EV Batteries     │ │                                                     │ │
│ │ No stocks        │ │                                                     │ │
</pre>

- **Layout notes** — the chain list follows the saved order and includes empty chains when the
  view is not narrowed. The header is the Lanes card header (shared `ChainHeader`), so it gets the
  same Add stocks, Stocks → and `[⋯]`. The canvas, nodes and controls are unchanged; nodes have no
  menu ([OQ-205](requirements.md#oq-205)).
- **Empty chain on the canvas** — the three stage groups are drawn empty with "No stocks", the
  arrows stay, and the header's Add stocks is the way in.
- **User flow** — as in Lanes; after Delete the next chain in the list is selected (address
  `chain=<id>`), after a merge the target; after Move up/down the list item moves and stays
  selected.

### Chain dialog

<pre>
Create                                         Edit
┌ New chain ─────────────────────── [×] ┐      ┌ Edit chain ────────────────────── [×] ┐
│ Name                                  │      │ Name                                  │
│ [ EV Batteries                     ]  │      │ [ AI semis                         ]  │
│                                       │      │ Renaming changes it on 3 stocks,      │
│ Description (optional)                │      │ including any outside this view.      │
│ ┌───────────────────────────────────┐ │      │ Description (optional)                │
│ │ Cells, materials and pack makers. │ │      │ ┌───────────────────────────────────┐ │
│ │                                   │ │      │ │                                   │ │
│ └───────────────────────────────────┘ │      │ └───────────────────────────────────┘ │
│                              33 / 500 │      │                                0 / 500│
│                  [Cancel]  [Create]   │      │                  [Cancel]  [Save]     │
└───────────────────────────────────────┘      └───────────────────────────────────────┘

Create: name taken (409)                        Edit: merge step
│ [ ai & semis                       ]  │      ┌ Merge into "AI & Semis"? ─────────── [×] ┐
│ ⚠ A chain named "AI & Semis" already  │      │ "AI semis" (3 stocks) and "AI & Semis"   │
│   exists. [Open it]                   │      │ (12 stocks) will become one chain named   │
                                               │ "AI & Semis". 1 stock is in both; it keeps│
Chain gone (404) and server errors:            │ its position in "AI & Semis". This can't  │
as the v1.0 Rename dialog                      │ be split again automatically.             │
                                               │              [Back]  [Merge 14 stocks]    │
Chain limit (409 chain_limit)                  └──────────────────────────────────────────┘
┌ ⚠ You have 200 chains, the most allowed.
│   Delete one to create another.
</pre>

- **Layout notes** — one `Dialog`, `sm:max-w-md`, two steps in edit mode (name step, merge step),
  as v1.0. The count in edit is of all the investor's stocks in the chain (`stockCount`).
- **User flow** — create: type → Create (Enter in the name submits; Enter in the description is
  a line break). Edit: as v1.0 Rename, plus the description. "Merge N stocks" counts the stocks
  the merged chain will hold (both minus the overlap). Saving with nothing changed toasts "No
  changes to save" and closes. **Open it** (create, name taken) closes the dialog and moves focus
  to that chain's heading (scrolling it into view).
- **Annotations** — name cut at 60 code points as v1.0; the description counter counts code
  points and the field stops at 500 (cut on input, no `maxLength`, as the name). In the merge
  step, when the edited chain has a description and the target does not, a line says "The
  description of "AI semis" is kept." ([OQ-203](requirements.md#oq-203)).

### Delete chain dialog

<pre>
┌ Delete "AI & Semis"? ─────────────────────────────┐
│ 8 stocks will leave this chain. They stay saved;  │
│ only this chain is removed from them.             │
│                                                   │
│                       [Cancel]  [Delete chain]    │
└───────────────────────────────────────────────────┘
(empty chain: "This chain has no stocks.")
</pre>

- `AlertDialog`; Delete is the solid destructive button. Undo in the toast for 5 s; if Undo
  fails because the name is taken: toast.error "Couldn't restore AI & Semis: another chain now
  has that name."; if some stocks were deleted meanwhile: toast "Restored AI & Semis · 1 stock no
  longer exists".

### Add stocks dialog

<pre>
┌ Add stocks to "AI & Semis" ─────────────────────── [×] ┐
│ Position  [Upstream                ▾]                   │
│ [🔍 Search ticker or name                          ]    │
│ ┌──────────────────────────────────────────────────────┐│
│ │ [x] AMD    Advanced Micro Devices · US       [Held]  ││
│ │ [ ] ARM    Arm Holdings · US                         ││
│ │ [x] KCE    KCE Electronics · TH                      ││
│ │ [ ] …                         (scrolls in the dialog)││
│ └──────────────────────────────────────────────────────┘│
│ 2 selected                                              │
│                              [Cancel]  [Add 2 stocks]   │
└─────────────────────────────────────────────────────────┘

No candidates                                 Search matches nothing
│ Every saved stock is already in this chain. │ No stock matches "xyz".
│                                   [Close]   │

Errors: 404 (chain gone) as the Chain dialog; 409 stock_chain_limit:
│ ⚠ KCE is already in 20 chains, the most allowed. Unselect it to add the others.
</pre>

- **Layout notes** — `Dialog` `sm:max-w-lg`; the list is a `Command` with `max-h-[50vh]` (phones:
  `max-h-[45dvh]`) and scrolls inside; the footer stays visible ([NFR-208](requirements.md#nfr-208)).
  Candidates are all saved stocks not in the chain ([OQ-204](requirements.md#oq-204)), sorted
  Held first then by ticker, as the lanes.
- **User flow** — Space or click toggles a row; Enter in the search does nothing (it would be
  ambiguous); the Add button names the count and is disabled at 0 or over 200 ("Select up to 200
  stocks"). Selection survives a search change. Saving keeps the dialog open with a spinner, then
  closes on success.

### Stock form, Value chains section

The value-chain name and position fields leave the Classification card; a new card follows it:

<pre>
│ ┌ Value chains ─────────────────────────────────────────────────────────┐  │
│ │ The chains this stock works in, and where.                             │  │
│ │ Chain                              Position                            │  │
│ │ [AI & Semis               ▾]       [Upstream      ▾]          [✕]      │  │
│ │ [Gaming                   ▾]       [Midstream     ▾]          [✕]      │  │
│ │ [+ Add chain]                                                          │  │
│ └────────────────────────────────────────────────────────────────────────┘  │

Chain picker open (row 2), typed "gam":       No rows
┌──────────────────────────────┐              │ Not in any chain.  [+ Add chain] │
│ 🔍 gam                        │
│ Gaming                        │
│ ────────────────────────────  │              Errors (row-level, under the row)
│ + Create "gam"                │              │ ⚠ Choose a chain.
└──────────────────────────────┘              │ ⚠ AI & Semis is already in this list.
(AI & Semis is not listed:                    Form level (409 chain_limit)
 it is used in row 1)                         │ ⚠ You have 200 chains, the most allowed. Pick an
                                              │   existing chain instead of creating "gam".
</pre>

- **Layout notes** — rows are a grid `grid-cols-[minmax(0,1fr)_10rem_auto]` from `sm`; on phones
  the chain picker takes the full width and the position select and remove button share the
  second line. Max 20 rows; at 20, Add chain is disabled with the hint "A stock can be in up to
  20 chains."
- **User flow** — Add chain adds an empty row and opens its picker. Picking an existing chain or
  "Create "<text>"" fills the row (a created one shows a `New` badge until saved). The position
  defaults to No position. ✕ removes the row; focus goes to the next row's picker, or to Add
  chain. Save sends the stock and its chains together.
- **Annotations** — "Create" appears only when the typed text (trimmed, 1–60 code points)
  matches no chain name ignoring case; matching chains are listed first. The picker trigger shows
  the chain name, or "Choose a chain" in `text-muted-foreground`.

### Stock page, Value chains card

<pre>
┌ Value chains ───────────────────────────── [✎ Edit] ┐   ┌ Value chains ──────── [✎ Edit] ┐
│ AI & Semis       Upstream                     →     │   │ Not in any chain.              │
│ Gaming           Midstream                    →     │   └────────────────────────────────┘
└─────────────────────────────────────────────────────┘
</pre>

- A `Card` below the classification block. Each row is one link to
  `/chains?view=graph&chain=<id>` (name `font-medium`, position `text-muted-foreground`). Edit
  links to `/stocks/:id/edit`, as the other cards do.

### Import preview note

<pre>
┌ ℹ 3 new chains will be created: EV Batteries, Gaming, Cloud. ──────────────────────┐
Row 12 ⚠ "AI & Semis" is in value_chain and value_chains with different positions;
         value_chains is used (Upstream).
</pre>

- A `status` note above the preview table (beside `ignoredColumns`); the row warning is the
  existing warning row style. More than 5 names: "… and 4 more".

## Hi-fi Component Specs

### Value chains, Lanes

#### Layout

- **Wrapper** — unchanged from v1.0 (`<section className="space-y-6">`, `PageHeader`).
  `PageHeader` `actions`: `NewChainButton` then the See concentration link, in a
  `flex flex-wrap gap-2` (`w-full sm:w-auto` each).
- **Chain card header** — `CardHeader` with `CardTitle` (h2) and `CardAction`
  (`flex flex-wrap items-center justify-end gap-2`); below `sm` the action group is
  `col-span-full` except the menu button, which stays beside the title (`order-first` trick is not
  used: the menu button is rendered in the title row and the other buttons in `CardAction`).
- **Area heading row** — `div className="flex items-center justify-between gap-2"` holding the
  `h3` and the `[+]` button.
- **Stock entry** — `li className="flex items-start gap-1"`: the existing block link
  (`flex-1 min-w-0`) then the entry menu button.
- **Responsive** — as v1.0; the `[+]` and entry menu buttons are the same size at every width.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| New chain | `Button` | default / default | `PlusIcon`, `w-full sm:w-auto` | default, hover, focus, disabled at 200 chains (`aria-disabled` + tooltip "You have 200 chains, the most allowed.") |
| Chain description | `p` | — | `text-sm text-muted-foreground whitespace-pre-line break-words line-clamp-3` (removed when expanded) | collapsed, expanded |
| More / Less | `Button` | link / sm | `h-auto p-0`, `aria-expanded` | default, focus |
| Add stocks | `Button` | outline / sm | `PlusIcon`; `data-chain-add={id}` | default, hover, focus, disabled with no saved stock |
| Stocks → | unchanged (v1.0) | ghost / sm | — | — |
| Chain menu button | `DropdownMenuTrigger asChild` + `Button` | ghost / icon-sm | `EllipsisIcon`, `aria-label` "Actions for {name}", `data-chain-menu={id}` | default, hover, focus, open (`aria-expanded`) |
| Chain menu | `DropdownMenuContent align="end"` + `DropdownMenuItem` ×4 + `DropdownMenuSeparator` | — | icons `PencilIcon`, `ArrowUpIcon`, `ArrowDownIcon`, `Trash2Icon` | item: default, highlighted, disabled (ends) |
| Delete chain… item | `DropdownMenuItem` | default (not `variant="destructive"`: tinted destructive fails AA in light mode, Stock Lists F-4) | `Trash2Icon text-destructive` | default, highlighted |
| Area add `[+]` | `Button` | ghost / icon-sm | `PlusIcon`, `aria-label` "Add stocks to {area}" (the chain is the region name), `data-area-add={id}:{area}` | default, hover, focus, disabled with no saved stock |
| Area heading | `h3` | — | `text-sm font-medium`, `tabIndex={-1}` focus target, `data-area-heading={id}:{area}` | static, programmatic focus |
| Entry menu button | `DropdownMenuTrigger asChild` + `Button` | ghost / icon-sm | `EllipsisIcon`, `aria-label` "Actions for {ticker}" | default, hover, focus, open |
| Entry menu | `DropdownMenuContent align="end"` + `DropdownMenuLabel` "Move to" + 4 items + separator + Remove | — | Remove `XIcon` | as above |
| Hidden chains note | `Alert` `role="status"` | default | `InfoIcon` | only when `hiddenEmpty > 0` |
| Empty chain line | `CardDescription` "No stocks yet" | — | — | stocks = 0 |
| No-chains empty state | `Empty` pattern | — | `NetworkIcon`; actions New chain (default) + Show stocks (link) | — |
| Move announcer | visually hidden `div aria-live="polite"` | — | `sr-only` | text after Move up/down |

#### Accessibility

- **Contrast** — no new colours. Icon buttons draw `foreground` icons on `card` (≈ 19:1 text,
  icons ≥ 3:1 required); hover `bg-accent` keeps `foreground`. The Delete item's red icon is
  decorative next to its text; the text stays `foreground`. Focus ring is the shared
  `ring-ring` (measured in Stock Lists).
- **ARIA roles** — chain card `section` labelled by its h2, area `section` labelled by its h3, as
  v1.0. Menu buttons have `aria-haspopup="menu"` and `aria-expanded` from Radix; their names name
  the chain or the ticker so a screen reader's button list is unambiguous. Disabled menu items
  are `aria-disabled` (Radix). The move announcer is `aria-live="polite"`.
- **Keyboard navigation** — tab order per chain: Add stocks, Stocks →, chain menu, (More), then
  per area: `[+]`, then each entry's link and its menu button. Menus: Enter/Space/ArrowDown opens,
  arrows move, Esc closes and returns focus to the trigger. Focus after each action as in the
  User flow; all targets are found after the re-read by their `data-*` attribute.
- **Target size** — `icon-sm` buttons are at least 24×24 CSS px (WCAG 2.2 2.5.8) with 4 px gaps.

### Value chains, Graph

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Chain header actions | shared with Lanes (Add stocks, Stocks →, chain menu) | as Lanes | — | as Lanes |
| Chain list item, empty chain | existing link | — | second line "No stocks" `text-muted-foreground` | current, default, hover, focus |
| Empty stage group | existing `StageGroupNode` | — | "No stocks" `text-sm text-muted-foreground` | static |

#### Accessibility

- As v1.1 ([v1.1 Accessibility](../v1.1/ux-design.md#hi-fi-component-specs)); the header's
  added buttons come before the canvas in tab order. No new focus stop inside the canvas.

### Chain dialog

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Title | `DialogTitle` | — | "New chain" / "Edit chain" / `Merge into "<name>"?` | per step |
| Name | `Field` + `FieldLabel` "Name" + `Input` (`autoComplete="off"`) | default | — | default, focus, error, disabled while saving |
| Rename hint (edit) | `FieldDescription` | — | "Renaming changes it on N stocks, including any outside this view." | edit only, when N > 0 |
| Description | `Field` + `FieldLabel` "Description (optional)" + `Textarea` | default | `min-h-24 resize-y` | default, focus, error, disabled while saving |
| Counter | `FieldDescription` | — | `text-right tabular-nums`, `aria-live="polite"` only within 50 of the limit | static |
| Name taken (create) | `FieldMessage` + `Button` link "Open it" | link / sm | — | 409 |
| Form error | `Alert` | destructive icon, `text-foreground` body | `TriangleAlertIcon text-destructive` | network, 5xx, 404, chain limit |
| Merge text | `DialogDescription` | — | counts, overlap line, kept description line | merge step |
| Cancel / Back | `Button` | outline | — | default, disabled while saving |
| Create / Save / Merge N stocks | `Button type="submit"` | default | `Loader2Icon animate-spin motion-reduce:animate-none` | default, loading |

#### Accessibility

- As the v1.0 Rename dialog: labelled by title, described by the hint or merge text; the step
  change moves focus to the new title (`tabIndex={-1}`); focus starts in Name (text selected in
  edit); Esc closes; focus returns as the User flow says.

### Delete chain dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `AlertDialog` | — | `sm:max-w-md` | — |
| Delete chain | `AlertDialogAction` | `SOLID_DESTRUCTIVE_LIGHT` | spinner while deleting | default, hover, focus, loading |
| Cancel | `AlertDialogCancel` | outline | — | default (initial focus) |

- Initial focus on Cancel (Radix default for AlertDialog); after Delete, focus as the User flow
  says; on Cancel, back to the chain menu button.

### Add stocks dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog` | — | `sm:max-w-lg` | — |
| Position | `Field` + `Select` ("Upstream", "Midstream", "Downstream", "Integrated", "No position") | default | `w-full sm:w-56` | default, open, focus |
| Search | `Command` + `CommandInput` (`shouldFilter={false}`) | — | placeholder "Search ticker or name" | default, focus |
| List | `CommandList` (`aria-multiselectable="true"`) + `CommandItem` per stock | — | `max-h-[45dvh] sm:max-h-[50vh] overflow-y-auto` | — |
| Row | `CommandItem` with `Checkbox` (decorative, `aria-hidden`) and `aria-selected` | — | ticker `font-medium`, name and market `text-sm text-muted-foreground`, Held `Badge secondary` | default, highlighted, selected |
| Selected count | `p` `aria-live="polite"` | — | `text-sm text-muted-foreground tabular-nums` | — |
| Empty list | `CommandEmpty` | — | "No stock matches "{q}"." / "Every saved stock is already in this chain." | — |
| Add N stocks | `Button` | default | spinner while saving | default, disabled (0 or > 200), loading |

- **Accessibility** — the list is a `listbox` (cmdk) with multi-select announced; the checkbox is
  visual only and the row's `aria-selected` carries the state, so a row is not two controls.
  Focus starts in the search box; Tab goes search → list → position → Cancel → Add. After
  success focus goes to the target area heading.

### Stock form, Value chains section

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Card | `Card` + `CardHeader` ("Value chains", description) + `CardContent` | — | `space-y-3` | — |
| Column labels | `div` (from `sm`) | — | `text-sm font-medium`; rows carry their own `aria-label`s, so the visual headers are `aria-hidden` | — |
| Chain picker | `Popover` + `PopoverTrigger asChild` `Button role="combobox"` + `Command` | outline / default | `w-full justify-between font-normal`, `ChevronsUpDownIcon`; `aria-label` "Chain, row {n}" | default, open, focus, error (`aria-invalid`) |
| Create option | `CommandItem` | — | `PlusIcon` + "Create "{text}"" | highlighted |
| New badge | `Badge` | outline | `ml-2` | created, unsaved |
| Position | `Select` | default | `aria-label` "Position in {chain}" | default, open, focus |
| Remove row | `Button` | ghost / icon-sm | `XIcon`, `aria-label` "Remove {chain}" (or "Remove row {n}") | default, hover, focus |
| Add chain | `Button` | outline / sm | `PlusIcon` | default, disabled at 20 |
| Row error | `FieldMessage` | — | under the row, `id` referenced by the picker's `aria-describedby` | on error |
| Empty line | `p` | — | `text-sm text-muted-foreground` "Not in any chain." | no rows |

- **Accessibility** — each row is a `fieldset` with a visually hidden `legend` "Value chain
  {n}"; the picker is a combobox whose options are announced by cmdk; IME composition is ignored
  for Enter as in `TagInput`. Focus after add/remove as in the User flow.

### Stock page, Value chains card

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Card | `Card` + `CardHeader` + `CardAction` (Edit link, outline / sm) | — | — | — |
| Row | `ul` > `li` > `Link` | — | `flex justify-between rounded-md px-2 py-1.5 hover:bg-accent focus-visible:ring-2 ring-ring`; name `font-medium break-words`, position `text-sm text-muted-foreground`, `ArrowRightIcon` decorative | default, hover, focus |

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | Moves and removes change a card the investor may not be looking at | 2 | Toasts for every change, focus moves to the changed place, move announcer for order |
| 2 | Match with the real world | "Position" vs "stage" wording | 1 | Keep "Position" (v1.0, the lens name); v2.1 renames to stages when they become custom |
| 3 | User control and freedom | Delete, add and remove are undoable; edit and merge are not | 2 | Merge has a confirmation step that says it can't be split; a plain rename is undone by renaming back (v1.0 OQ-5) |
| 4 | Consistency and standards | Two ways to change a stock's chains (stock form, `/chains`) | 1 | Same positions, same words, same limits in both; the stock page links to the chain |
| 5 | Error prevention | Creating a duplicate name; adding a stock already in the chain; picking one chain twice in the form | 2 | Create refuses with Open it; the add list leaves out members; the picker hides chains already used |
| 6 | Recognition rather than recall | Entry menu lists only the other areas | 1 | The current area is the lane the investor is looking at; the label "Move to" says what happens |
| 7 | Flexibility and efficiency | Adding many stocks one lane at a time | 2 | Multi-select add (up to 200), per-area `[+]` presets the position |
| 8 | Aesthetic and minimalist design | Three new buttons per chain and one per entry add noise | 2 | Icon-only `ghost` menu buttons; the description is clamped to 3 lines |
| 9 | Help users recover from errors | Undo fails if the name was taken meanwhile | 2 | The toast says why; nothing half restored |
| 10 | Help and documentation | What a chain is, for a first-time investor | 1 | The no-chains empty state explains it in one sentence |

No issue scores 3 or 4.

### Accessibility Audit

- **WCAG AA** — no new colour pairs; all text uses `foreground` or `muted-foreground` on `card`
  or `popover` (measured in earlier slices: ≥ 4.7:1 light, ≥ 6.9:1 dark). The Delete chain confirm
  uses `SOLID_DESTRUCTIVE_LIGHT`; the Delete menu item avoids the tinted destructive variant
  (known failure F-4). To be measured in E2E in light and dark, English and Thai: the menus, the
  add list (selected and highlighted rows), the New badge and the clamped description.
- **Keyboard flow** — every action is reachable by Tab and operable with Enter/Space; menus and
  dialogs follow Radix patterns with focus return or the explicit focus targets above. Confirmed
  on the wireframes; to be checked in the keyboard E2E spec (no pointer events).
