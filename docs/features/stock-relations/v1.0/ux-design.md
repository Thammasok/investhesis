---
version: 1.0
status: approved
date: 2026-12-04
requires: design.md
---

# UX/UI Design: Stock Relations — suppliers, customers and competitors

As in the earlier slices there are no mockups (`.claude/design/` does not exist in this repo): the
screens build on the `sidebar-08` shell, the theme tokens in `apps/web/src/index.css` and the
installed `ui/` components. One shadcn component is added, `switch` ([design](design.md#dependencies));
everything else (`card`, `badge`, `dialog`, `alert-dialog`, `dropdown-menu`, `command`, `popover`,
`radio-group`, `select`, `checkbox`, `textarea`, `field`, `collapsible`, `skeleton`, `sonner`) is
installed. No new colours or radii.

The base pages are the stock page ([Stock Lists](../../stock-lists/v1.0/ux-design.md),
[Thesis section](../../thesis-log/v1.0/ux-design.md#thesis-section-on-the-stock-page),
[v2.0 Value chains card](../../value-chains/v2.0/ux-design.md#stock-page-value-chains-card)) and
`/chains` ([v1.1 Graph](../../value-chains/v1.1/ux-design.md),
[v2.0 Lanes and Graph](../../value-chains/v2.0/ux-design.md#value-chains-lanes)). The
[Shared patterns](../../stock-lists/v1.0/ux-design.md#shared-patterns) of Stock Lists apply, and
the v2.0 **Row action menu** and **Undo toast** patterns are reused. Every text below goes through
`t()` (namespace `relations`) and has a Thai string ([FR-316](requirements.md#fr-316)); the
English is shown. The NVIDIA example of the owner is the sample data.

Patterns added by this slice:

- **Party line** — how any party is written: the name (a `Link` to `/stocks/:id` for a saved
  stock, plain text for an outside company), then the ticker in `text-muted-foreground`
  (`US · MSFT`, or the outside company's ticker text as typed), then marks as `Badge`s:
  **Held** (`secondary`, existing) and **Outside** (`outline`). Never colour alone.
- **Criticality words** — `Very high`, `High`, `Medium`, `Low`, from the `relations` catalogue,
  in an `outline` `Badge` with a 1–4 bar icon (`SignalIcon` family, decorative). "Not set" shows
  nothing.
- **Segment words** — `Hyperscaler`, `Cloud`, `Neocloud`, `Enterprise`, `Consumer`,
  `Government`, `OEM / channel`, `Other`.

## Screens in Scope

- **Stock page, Relations section** — `/stocks/:id`, new: groups, entries, menus, empty, loading
  and error ([FR-303](requirements.md#fr-303), [FR-305](requirements.md#fr-305),
  [FR-306](requirements.md#fr-306)).
- **Relation dialog** — add and edit, with the party combobox ([FR-304](requirements.md#fr-304),
  [FR-305](requirements.md#fr-305), [FR-306](requirements.md#fr-306)).
- **Outside company dialogs** — Edit company and Link to saved stock
  ([FR-307](requirements.md#fr-307), [FR-308](requirements.md#fr-308)).
- **Watch points** — list and dialog inside the Relations section ([FR-311](requirements.md#fr-311)).
- **Paste JSON dialog** — paste, preview, save ([FR-313](requirements.md#fr-313),
  [FR-314](requirements.md#fr-314)).
- **Delete stock confirmation** — changed: names the relation count ([FR-309](requirements.md#fr-309)).
- **Value chains, Graph** — `/chains?view=graph&rel=1`, changed: Show relations switch, arrows,
  note, Relations in this chain list ([FR-310](requirements.md#fr-310)).
- **Value chains, Lanes** — `/chains`, changed: the count line on stock entries
  ([FR-312](requirements.md#fr-312)).

## Lo-fi Wireframes

### Stock page, Relations section

Placed after the Value chains card and before the Thesis section. Desktop (`md` and wider):

<pre>
┌ Relations · 21 ──────────────────────────────── [Paste JSON] [+ Add relation] ┐
│                                                                                │
│ Suppliers · 7                                                                  │
│ ┌────────────────────────────────────────────────────────────────────────────┐ │
│ │ TSMC  TSM / 2330.TW  [Outside]                     [▂▄▆█ Very high]   [⋯] │ │
│ │ Wafers + CoWoS packaging                                                   │ │
│ ├────────────────────────────────────────────────────────────────────────────┤ │
│ │ SK Hynix  000660.KS  [Outside]                     [▂▄▆█ Very high]   [⋯] │ │
│ │ HBM (AI memory)                                                            │ │
│ ├────────────────────────────────────────────────────────────────────────────┤ │
│ │ Micron  US · MU  [Held]                            [▂▄▆ High]         [⋯] │ │
│ │ HBM                                                                        │ │
│ │ … 4 more                                                                   │ │
│ └────────────────────────────────────────────────────────────────────────────┘ │
│                                                                                │
│ Tier-2 suppliers · 1                                                           │
│ │ ASML  US · ASML                                                         [⋯] │ │
│ │ via TSMC, Samsung Electronics · Sells EUV machines to TSMC/Samsung         │ │
│                                                                                │
│ Customers · 11                                                                 │
│   Hyperscaler                                                                  │
│ │ Microsoft  US · MSFT  [Held]                                            [⋯] │ │
│ │ Largest customer (estimate)                                                │ │
│ │ Meta  US · META                                                         [⋯] │ │
│ │ …                                                                          │ │
│   Neocloud                                                                     │
│ │ CoreWeave  CRWV  [Outside]                                              [⋯] │ │
│ │ Microsoft rents ~72% of CRWV's capacity                                    │ │
│   OEM / channel                                                                │
│ │ Super Micro  US · SMCI                                                  [⋯] │ │
│ │ …                                                                          │ │
│                                                                                │
│ Competitors · 3                                                                │
│ │ AMD  US · AMD  [Held]                                                   [⋯] │ │
│ │ Direct GPU competitor                                                      │ │
│ │ …                                                                          │ │
│                                                                                │
│ Watch points · 4                                                [+ Add point] │
│ 1. TSMC CoWoS capacity -> how many GPUs NVDA can ship                    [⋯] │
│ 2. HBM supply (SK Hynix/Micron/Samsung) -> the current bottleneck        [⋯] │
│ …                                                                              │
└────────────────────────────────────────────────────────────────────────────────┘
</pre>

Phone (360 px): the header buttons drop below the title, full width; an entry's badges wrap under
its name; the menu button stays top right of the entry.

<pre>
┌ Relations · 21 ─────────────────┐
│ [+ Add relation               ] │
│ [Paste JSON                   ] │
│ Suppliers · 7                   │
│ TSMC                        [⋯] │
│ TSM / 2330.TW [Outside]         │
│ [Very high]                     │
│ Wafers + CoWoS packaging        │
│ …                               │
</pre>

Empty, loading and error:

<pre>
┌ Relations ──────────────────────────────┐   ┌ Relations ─────────────────────────┐
│ No suppliers, customers or competitors  │   │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒                 │
│ recorded for NVDA yet.                  │   │ ▒▒▒▒▒▒▒▒▒▒▒▒                       │
│                                         │   │ ▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒▒             │
│ [+ Add relation]  [Paste JSON]          │   └────────────────────────────────────┘
│                                         │   ┌ Relations ─────────────────────────┐
│ Watch points                            │   │ ⚠ Relations could not be loaded.   │
│ Nothing to watch yet.  [+ Add point]    │   │   [Retry]                          │
└─────────────────────────────────────────┘   └────────────────────────────────────┘
</pre>

- **Layout notes** — one `Card` with groups in the fixed order of
  [FR-303](requirements.md#fr-303), each an `h3` with its count and a `ul`; empty groups are not
  drawn. Customers have `h4` segment subheadings in [OQ-303](requirements.md#oq-303) order, "Not
  set" last. A group with more than 8 entries shows the first 8 and **Show all 11** (a `Button`
  link, `aria-expanded`); the choice is kept until the page is left. Watch points are the last
  group and always shown (their own empty line), since the investor adds them on their own.
- **Entry** — the party line, the criticality badge at the end of the first row, then a second
  row: role (suppliers), the segment is the subheading (customers), the note (all kinds; clamped
  to 2 lines with More / Less, `whitespace-pre-line`). Tier-2: "via TSMC, Samsung Electronics"
  (each a party line name) then the relation's note.
- **Entry menu `[⋯]`** — Edit relation, Delete relation; for an outside company: separator, Edit
  company, Link to saved stock…; for a supplier: separator, Add supplier of <name>. Tier-2
  entries: Edit link, Delete link (the ASML → TSMC relation), Edit company / Link for an outside
  company.
- **User flow** — page opens → other cards at once, Relations shows its skeleton → entries.
  Add relation → dialog → saved → the entry appears in its group and takes focus, toast
  "Added TSMC as a supplier". Delete relation → the entry leaves at once, focus to the next entry
  of the group (or the previous, or the group heading, or the section heading when the section
  empties), toast "Removed TSMC as a supplier" with **Undo**; when the sweep removed outside
  companies, the toast adds "ASML was removed too, as it had no other link." Undo → the entries
  are back, focus stays where it is.

### Relation dialog

<pre>
Add                                              Edit (supplier)
┌ Add relation ────────────────────── [×] ┐      ┌ Edit relation ───────────────────── [×] ┐
│ Relation                                │      │ TSMC supplies NVDA                     │
│ (•) Supplier of NVDA                    │      │                                        │
│ ( ) Customer of NVDA                    │      │ What TSMC supplies (optional)          │
│ ( ) Competitor of NVDA                  │      │ [ Wafers + CoWoS packaging          ]  │
│                                         │      │ Criticality                            │
│ Company                                 │      │ [ Very high                      ▾ ]  │
│ [ Search stocks or type a name    ⇕ ]   │      │ Note (optional)                        │
│                                         │      │ ┌────────────────────────────────────┐ │
│ What TSMC supplies (optional)           │      │ │                                    │ │
│ [                                    ]  │      │ └────────────────────────────────────┘ │
│ Criticality                             │      │                               0 / 1000 │
│ [ Not set                         ▾ ]   │      │                 [Cancel]  [Save]       │
│ Note (optional)                         │      └────────────────────────────────────────┘
│ ┌─────────────────────────────────────┐ │
│ └─────────────────────────────────────┘ │      Customer kind: Role label "What NVDA supplies",
│                                0 / 1000 │      plus "Segment" select (Not set, Hyperscaler…).
│                    [Cancel]  [Add]      │      Competitor kind: Note only.
└─────────────────────────────────────────┘

Party combobox open                              New outside company chosen
┌ [ tsm                               ] ┐        │ Company                                 │
│ Saved stocks                          │        │ [ Taiwan Semiconductor  [New]      ⇕ ]  │
│   TSM   Taiwan Semiconductor ADR  US  │        │ Ticker (optional)                       │
│ Outside companies                     │        │ [ 2330.TW                            ]  │
│   TSMC  TSM / 2330.TW                 │        │ Saved as an outside company: it is not  │
│ ───────────────────────────────────── │        │ priced or classified.                   │
│ + Add outside company "tsm"           │
└───────────────────────────────────────┘

Already recorded (409)                           Add supplier of TSMC (from the entry menu)
│ ⚠ This relation is already recorded.  │        ┌ Add supplier of TSMC ─────────── [×] ┐
│   [Edit it]                           │        │ Company   [ Search …          ⇕ ]    │
                                                 │ What it supplies to TSMC (optional)  │
                                                 │ Criticality · Note                   │
                                                 └──────────────────────────────────────┘
</pre>

- **Layout notes** — one `Dialog`, `sm:max-w-lg`, body scrolls inside the dialog on short screens.
  The kind radios come first because they change the labels below; the role label names the
  supplier ("What TSMC supplies" once a company is picked, "What it supplies" before). Segment
  shows only for the Customer kind (a stored segment on another kind is kept untouched). Edit
  shows the sentence "TSMC supplies NVDA" / "AMD competes with NVDA" in place of kind and company
  (they cannot change, [FR-305](requirements.md#fr-305)).
- **User flow** — Enter in a single-line field submits; Enter in the note is a line break.
  **Edit it** closes this dialog and opens the existing relation's edit dialog. Saving an edit
  with nothing changed toasts "No changes to save" and closes. A stock that was deleted meanwhile
  (404) shows "This stock or company no longer exists." and keeps the dialog open.
- **Annotations** — the combobox leaves out the page's stock (and, in Add supplier of X, X
  itself); the Add outside company option appears only when no outside company's name matches the
  typed text ignoring case; picking it shows the Ticker field and the **New** badge. Fields cut at
  their limits on input (code points), as the chain dialog.

### Outside company dialogs

<pre>
┌ Edit company ───────────────────── [×] ┐    ┌ Link CoreWeave to a saved stock ─── [×] ┐
│ Name                                   │    │ Saved stock                             │
│ [ TSMC                              ]  │    │ [ CRWV  CoreWeave  US            ⇕ ]    │
│ Ticker (optional)                      │    │                                         │
│ [ TSM / 2330.TW                     ]  │    │ 2 relations move to CRWV, 1 is merged   │
│ Note (optional)                        │    │ with one CRWV already has, 0 dropped.   │
│ ┌────────────────────────────────────┐ │    │ The outside company CoreWeave is then   │
│ └────────────────────────────────────┘ │    │ deleted. This can't be undone.          │
│ Used in 3 relations.                   │    │                                         │
│                  [Cancel]  [Save]      │    │              [Cancel]  [Link and move]  │
└────────────────────────────────────────┘    └─────────────────────────────────────────┘
</pre>

- **User flow** — Edit company: a taken name shows "Another outside company has this name." on
  the field. Link: picking a stock runs the dry run (spinner in the figures line, the confirm
  button disabled until it answers); confirm → the page re-reads, focus to the moved entry (now a
  stock line), toast "CoreWeave is now linked to CRWV". The picker offers saved stocks only,
  default highlighted the stock whose ticker matches a ticker part of the company, if any.

### Watch points

<pre>
Watch points · 4                                              [+ Add point]
1. TSMC CoWoS capacity -> how many GPUs NVDA can ship                [⋯]
   menu: Edit · Move up · Move down · ─ · Delete

┌ Add watch point ─────────────────── [×] ┐
│ What to watch                           │
│ ┌─────────────────────────────────────┐ │
│ │                                     │ │
│ └─────────────────────────────────────┘ │
│                                 0 / 300 │
│                    [Cancel]  [Add]      │
└─────────────────────────────────────────┘
</pre>

- Numbered `ol`; Move up/down disabled at the ends; a move is announced ("Moved to position 2 of
  4") and focus stays on the moved point's menu button. Delete: no confirmation, toast with Undo,
  focus as for relations. At 20 points, Add point is `aria-disabled` with the tooltip "20 watch
  points is the most allowed."

### Paste JSON dialog

<pre>
Step 1                                          Step 1, error
┌ Paste relations ──────────────────── [×] ┐    │ ⚠ This is not valid JSON: line 12,   │
│ Paste a JSON block in this format:       │    │   column 5. Check for a missing comma.│
│ suppliers, customers, competitors…       │    │ ⚠ Too many entries: 240. The most in │
│ [Show the format]                        │    │   one paste is 200.                  │
│ ┌──────────────────────────────────────┐ │
│ │ {"focal": {"name": "NVIDIA", …       │ │
│ │                                      │ │
│ └──────────────────────────────────────┘ │
│                           4.2 KB / 100 KB│
│                   [Cancel]  [Preview]    │
└──────────────────────────────────────────┘

Step 2
┌ Check 23 entries ─────────────────────────────────────────────── [×] ┐
│ 6 match saved stocks · 14 new outside companies · 2 already recorded │
│ · 1 error. Untick anything you don't want.                           │
│ ⓘ The block is about "NVIDIA" (NVDA); this page is NVDA.             │
│ ⓘ Not used: the key "sources".                                       │
│ ┌ scrolls ─────────────────────────────────────────────────────────┐ │
│ │ Suppliers · 7                                                    │ │
│ │ [✓] TSMC  TSM / 2330.TW        Match: [Saved stock US · TSM  ⇕]  │ │
│ │     ✓ Matches saved stock                                        │ │
│ │ [✓] SK Hynix  000660.KS        Match: [New outside company   ⇕]  │ │
│ │     + New outside company                                        │ │
│ │ [ ] Micron  MU                 = Already recorded (skipped)      │ │
│ │ Tier-2 suppliers · 1                                             │ │
│ │ [✓] ASML  ASML                 Match: [Saved stock US · ASML ⇕]  │ │
│ │     Supplies: [✓ TSMC] [ ] Samsung Electronics [ ] Micron …      │ │
│ │ Customers · 8                                                    │ │
│ │ [✓] Microsoft  MSFT  Hyperscaler  ✓ Matches saved stock          │ │
│ │ [✓] Sovereign AI (governments)  Government  + New outside company│ │
│ │ [ ] X  ⚠ Error: no name                                          │ │
│ │ …                                                                │ │
│ │ Watch points · 4                                     [✓] Add all │ │
│ │ 1. TSMC CoWoS capacity -> …                                      │ │
│ └──────────────────────────────────────────────────────────────────┘ │
│                         [Back]  [Cancel]  [Save 20 relations]        │
└──────────────────────────────────────────────────────────────────────┘

Ambiguous ticker                                 Save failed
│ [✓] PTT  PTT     Which PTT? [Pick… ⇕]   │       │ ⚠ Nothing was saved: <reason>.     │
│     ? Two saved stocks: TH · PTT, US · PTT│      │   [Try again]                      │
</pre>

- **Layout notes** — `Dialog` `sm:max-w-2xl`, full height on phones (`max-h-[100dvh]`), the
  entry list scrolls inside (`max-h-[55dvh]`). Step 2 groups follow the JSON sections in this
  order: Suppliers, Tier-2 suppliers, Customers, Channel partners, Competitors, Watch points.
  Each row: checkbox (named by the entry: "Include TSMC"), party line from the JSON, outcome line
  (icon + text: ✓ Matches saved stock / ✓ Matches outside company / + New outside company /
  ? Needs a choice / = Already recorded / ⚠ Error: reason), and, for rows that will be saved, the
  **Match** combobox (the matched party, other saved stocks, "New outside company").
- **Rules on screen** — Already recorded and Error rows are unticked and their checkbox is
  disabled. An Ambiguous row is unticked until a stock is picked. A tier-2 row lists this paste's
  ticked suppliers and the stock's saved suppliers as checkboxes, pre-ticked by the guess
  ([OQ-304](requirements.md#oq-304)); with none ticked the row shows "Pick at least one supplier
  or untick" and is not counted. The save button counts the relations that will be written
  ("Save 20 relations"; "+ 4 watch points" when Add all is ticked) and is disabled at 0.
- **User flow** — Paste → Preview (spinner on the button) → Step 2, focus on its title. Back
  returns to Step 1 with the text kept. Save → dialog closes, the section re-reads, focus on the
  Relations heading, toast "20 relations added · 14 outside companies created · 4 watch points
  added · 3 skipped". Nothing is written before Save ([FR-314](requirements.md#fr-314)).
- **Show the format** — a `Collapsible` with a short sample (the NVIDIA keys, one entry each) in
  a `pre`, and the meaning of `criticality` and `type` values.

### Delete stock confirmation (changed)

The existing sentence list gains "This also deletes its 21 relations." after the thesis line,
only when the count is above zero; while the relations are loading or failed, nothing is said
(as `thesisCount`).

### Value chains, Graph

<pre>
│ ┌ Chains ─────────┐  [Lanes|Graph]   [◯━ Show relations]                       │
│ │┃AI & Semis    › │ ┌ AI & Semis ─────────────── [+ Add stocks] [Stocks →] [⋯] ┐
│ │ Oil & Gas       │ │ 8 stocks · 5 held · ฿2,451,302.10                        │
│ │                 │ │ ┌ canvas ··························································┐
│ │                 │ │ │ Upstream          Midstream          Downstream           │
│ │                 │ │ │ [ASML]──┐                                                 │
│ │                 │ │ │ [MU]════╪════════▶[NVDA]═══════════▶[MSFT]               │
│ │                 │ │ │ [TSM]═══╝          [AMD] ┄┄┄┄┄┄┄┄ (NVDA)                   │
│ │                 │ │ └···························································┘
│ │                 │ │ → supplies   ┄ competes   thick = very high or high        │
│ │                 │ │ 6 relations shown · 9 lead outside this chain.             │
│ │                 │ │ ▸ Relations in this chain (6)                              │
│ │                 │ │   MU supplies NVDA · HBM · High                            │
│ │                 │ │   TSM supplies NVDA · Wafers + CoWoS · Very high           │
│ │                 │ │   AMD competes with NVDA                                   │
│ │                 │ │   …                                                        │
</pre>

- **Layout notes** — the switch sits right of the view switch in the same toolbar row, only in
  Graph view and from 768 px. When on: arrows on the canvas, then under the canvas a legend line,
  the note line and the `Collapsible` list (closed by default). When off: the v1.1/v2.0 page
  exactly. With no relation among the chain's stocks the canvas is unchanged and the note says
  "No relations between the stocks of this chain. 9 lead outside it." (the second sentence only
  when non-zero).
- **User flow** — flipping the switch writes `rel=1` (or removes it) with `replace`; no request;
  focus stays on the switch. Changing chain, scope, search or filter redraws the arrows for the
  new set. The list items' party names are links to the stock pages.
- **Annotations** — arrowheads point at the customer; `competes` lines have no arrowheads. The
  arrows are drawn under the nodes (z-order) so node text is never covered.

### Value chains, Lanes

<pre>
│ Midstream · 2                                     [+] │
│ ┌ NVDA  NVIDIA            [Held]               [⋯] ┐   │
│ │ 3 suppliers · 1 customer · 1 competitor in this chain│
│ └───────────────────────────────────────────────────┘ │
</pre>

- One extra line inside the existing entry link, only when a count is non-zero, worded with plural
  rules ("1 supplier", "3 suppliers"; Thai has one form). It counts relations with stocks in view
  in the same chain.

## Hi-fi Component Specs

### Stock page, Relations section

#### Layout

- **Wrapper** — `Card` with `CardHeader`: `CardTitle` (h2 "Relations", `tabIndex={-1}`,
  `data-relations-heading`) + count `CardDescription` ("21 relations"), `CardAction`
  `flex flex-wrap gap-2` with Paste JSON (`outline`) then Add relation (default); `CardContent`
  `space-y-6`.
- **Group** — `section aria-labelledby` its `h3` (`text-sm font-medium`, `tabIndex={-1}`,
  `data-relation-group={group}`), then `ul className="divide-y rounded-md border"`.
- **Entry** — `li className="flex items-start gap-2 p-3" data-relation-entry={id}`: a
  `div className="min-w-0 flex-1 space-y-1"` (party line row `flex flex-wrap items-center
  gap-x-2 gap-y-1`, then the detail lines `text-sm text-muted-foreground break-words`), then the
  menu button.
- **Responsive** — below `sm` the `CardAction` buttons are `w-full` and stack (`col-span-full`);
  the criticality badge wraps under the party line; from `sm` it is right-aligned in the first
  row (`ml-auto`).

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Add relation | `Button` | default / sm | `PlusIcon`, `w-full sm:w-auto` | default, hover, focus, `aria-disabled` at 150 relations (tooltip) |
| Paste JSON | `Button` | outline / sm | `ClipboardPasteIcon`, `w-full sm:w-auto` | default, hover, focus |
| Group heading | `h3` | — | `text-sm font-medium`; count `text-muted-foreground tabular-nums` | static, programmatic focus |
| Segment heading | `h4` | — | `px-3 pt-3 text-xs font-medium uppercase tracking-wide text-muted-foreground` (Thai: no `uppercase` effect, fine) | static |
| Party name, stock | `Link` | — | `font-medium underline-offset-4 hover:underline focus-visible:ring-2 ring-ring rounded-sm break-words` | default, hover, focus |
| Party name, company | `span` | — | `font-medium break-words` | static |
| Ticker | `span` | — | `text-sm text-muted-foreground` | static |
| Held | `Badge` | secondary | existing | — |
| Outside | `Badge` | outline | `border-muted-foreground` (3:1 border, as the filter checkboxes) | — |
| Criticality | `Badge` | outline | `ml-auto` from `sm`; icon `aria-hidden`; text "Very high" … | — |
| Note | `p` | — | `whitespace-pre-line line-clamp-2` until More | collapsed, expanded |
| More / Less | `Button` | link / sm | `h-auto p-0`, `aria-expanded` | default, focus |
| Show all N | `Button` | link / sm | `px-3 pb-3`, `aria-expanded` | collapsed, expanded |
| Entry menu button | `DropdownMenuTrigger asChild` + `Button` | ghost / icon-sm | `EllipsisIcon`, `aria-label` "Actions for TSMC as a supplier", `data-relation-menu={id}` | default, hover, focus, open |
| Entry menu | `DropdownMenuContent align="end"` | — | items with `PencilIcon`, `Trash2Icon` (`text-destructive` icon, text `foreground`, not the destructive variant, Stock Lists F-4), `BuildingIcon`, `LinkIcon`, `PlusIcon` | default, highlighted |
| Skeleton | `Skeleton` ×3 | — | container `aria-busy="true"` + `sr-only` "Loading relations" | loading |
| Load error | `Alert` | default | `TriangleAlertIcon text-destructive`; Retry `Button outline sm` | error |
| Empty state | `p` + buttons | — | `text-sm text-muted-foreground` | empty |

#### Accessibility

- **Contrast** — no new colour pairs: `foreground` and `muted-foreground` on `card` (≥ 4.7:1
  light, ≥ 6.9:1 dark, measured before); the Outside badge border uses `muted-foreground` for 3:1.
  To be measured in E2E in both themes and languages.
- **ARIA roles** — the section is the `Card` labelled by its h2; groups are `section`s labelled
  by their h3; entries are list items. Menu button names name the party and its role in this
  page ("Actions for Microsoft as a customer"), so a screen reader's button list is unambiguous.
  Toasts are announced (sonner, `aria-live`).
- **Keyboard navigation** — tab order: Paste JSON, Add relation, then per entry: party link (stocks
  only), More, menu button; Show all; watch points. Focus after each action as in the User flow,
  found after the re-read by `data-*` attributes with the existing `FocusRequest` pattern.

### Relation dialog

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Title | `DialogTitle` | — | "Add relation" / "Edit relation" / "Add supplier of {name}" | — |
| Kind | `Field` + `FieldLabel` "Relation" + `RadioGroup` (3 `RadioGroupItem` with `Label`) | — | `grid gap-2` | default, focus, disabled while saving |
| Sentence (edit) | `DialogDescription` | — | "{from} supplies {to}" / "{a} competes with {b}" | edit only |
| Company | `Field` + `Popover` + `PopoverTrigger asChild` `Button role="combobox"` + `Command` (`shouldFilter={false}`) | outline / default | `w-full justify-between font-normal`, `ChevronsUpDownIcon`; `CommandGroup` "Saved stocks", "Outside companies"; last `CommandItem` `PlusIcon` "Add outside company "{text}"" | default, open, focus, loading (`CommandLoading`), error (`aria-invalid`) |
| New badge | `Badge` | outline | inside the trigger | after Add outside company |
| Ticker (new company) | `Field` + `Input` | default | `autoComplete="off"`; hint `FieldDescription` "Saved as an outside company: it is not priced or classified." | new company only |
| Role | `Field` + `Input` | default | label per kind | default, focus, error |
| Criticality | `Field` + `Select` (Not set, Very high, High, Medium, Low) | default | `w-full sm:w-56` | default, open, focus |
| Segment | `Field` + `Select` (Not set + 8 segments) | default | `w-full sm:w-56` | Customer kind only |
| Note | `Field` + `Textarea` | default | `min-h-24 resize-y`; counter `text-right tabular-nums` linked by `aria-describedby` | default, focus, error |
| Exists | `Alert` + `Button` link "Edit it" | — | `TriangleAlertIcon text-destructive`, body `text-foreground` | 409 |
| Form error | `Alert` | — | as above | 404, network, 5xx, limits |
| Cancel | `Button` | outline | — | default, disabled while saving |
| Add / Save | `Button type="submit"` | default | `Loader2Icon animate-spin motion-reduce:animate-none` | default, loading |

#### Accessibility

- Labelled by its title, described by the sentence in edit; focus starts on the first radio (add),
  in Add supplier of X on the company combobox, in edit on the first field. The combobox
  announces options, group labels and the Add outside company option (cmdk `listbox`); Esc closes
  the list first, then the dialog. Errors are linked to their field with `aria-describedby` and
  `aria-invalid`; a form error takes focus. Focus returns per the User flow (the new or edited
  entry, or the opener when cancelled).

### Outside company dialogs

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Edit company | `Dialog` with Name (`Input`), Ticker (`Input`), Note (`Textarea`), usage line `FieldDescription` | — | `sm:max-w-md` | default, error (name taken), loading |
| Link dialog | `AlertDialog` with a stock combobox (as the party combobox, saved stocks only) and the figures `p aria-live="polite"` | — | `sm:max-w-md` | picking, counting (spinner), ready, error |
| Link and move | `AlertDialogAction` | default (not destructive: nothing is lost) | spinner while saving | disabled until the dry run answers, loading |

- Link uses `AlertDialog` because it cannot be undone; initial focus on the stock combobox, Cancel
  returns focus to the entry menu button.

### Watch points

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| List | `ol` | — | `space-y-1 list-decimal pl-6 marker:text-muted-foreground` | — |
| Point | `li data-watch-point={id}` | — | `flex items-start gap-2`; text `flex-1 break-words whitespace-pre-line` | — |
| Menu | Row action menu | ghost / icon-sm | `aria-label` "Actions for watch point {n}" | default, open; Move items disabled at the ends |
| Add point | `Button` | outline / sm | `PlusIcon` | default, `aria-disabled` at 20 |
| Dialog | `Dialog` + `Textarea` + counter | — | `sm:max-w-md` | as the relation dialog |
| Move announcer | `div aria-live="polite"` | — | `sr-only` | after a move |

### Paste JSON dialog

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Dialog | `Dialog` | — | `sm:max-w-2xl max-h-[100dvh] sm:max-h-[90vh] flex flex-col` | step 1, step 2 |
| Paste box | `Field` + `FieldLabel` "JSON" + `Textarea` | — | `min-h-48 font-mono text-sm`, `spellCheck={false}`; size counter `tabular-nums` | default, focus, error |
| Format help | `Collapsible` + `pre` | — | `max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs` | closed, open |
| Parse error | `Alert` | — | `TriangleAlertIcon text-destructive`, body `text-foreground` | invalid JSON, too large, too many |
| Summary | `DialogDescription` | — | `tabular-nums` | step 2 |
| Notes | `Alert role="status"` | — | `InfoIcon` | focal mismatch, ignored keys |
| Entry list | `div` | — | `flex-1 overflow-y-auto max-h-[55dvh] space-y-4 pr-1` | — |
| Section heading | `h3` | — | `text-sm font-medium` + count | — |
| Row | `div role="group" aria-labelledby` (the entry name) | — | `rounded-md border p-3 space-y-2` | included, excluded, disabled |
| Include | `Checkbox` | — | `aria-label` "Include {name}" | checked, unchecked, disabled |
| Outcome | `span` | — | icon `aria-hidden` + text `text-sm`; Error icon `text-destructive`, text `text-foreground` | 6 outcomes |
| Match | party combobox (stocks + "New outside company") | outline / sm | `w-full sm:w-64`, `aria-label` "Match for {name}" | default, open, needs choice (`aria-invalid` on ambiguous) |
| Tier-2 suppliers | `fieldset` + `legend` "Supplies" + `Checkbox` per supplier | — | `flex flex-wrap gap-x-4 gap-y-2` | none ticked → hint line |
| Add all watch points | `Checkbox` + label | — | — | checked (default), unchecked |
| Back / Cancel | `Button` | outline | — | default |
| Preview / Save N relations | `Button` | default | spinner `motion-reduce:animate-none` | default, loading, disabled (0) |

#### Accessibility

- Step change moves focus to the new title (`tabIndex={-1}`). Each row is a named group, so a
  screen reader hears "TSMC, group" then its checkbox, outcome text and match control. The save
  count lives in the button text, so it is announced on focus; the summary is the dialog
  description. The list scrolls inside the dialog, never the page, at 360 px.

### Value chains, Graph

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Show relations | `Switch` + `Label` | default | `flex items-center gap-2`; `id`/`htmlFor` | off, on, focus; hidden below 768 px |
| Supply arrow | React Flow edge (default bezier, `markerEnd` arrow) | — | `relation-edge.css`: stroke `var(--muted-foreground)` 1.5 px; `.rel-strong` stroke `var(--primary)` 2.5 px; `pointer-events: none` | static |
| Competes line | React Flow edge, no marker | — | `stroke-dasharray: 4 4`, `var(--muted-foreground)` 1.5 px | static |
| Legend | `p` | — | `text-xs text-muted-foreground` with inline SVG samples `aria-hidden`; the text says it all | on only |
| Note | `p role="status"` | — | `text-sm text-muted-foreground tabular-nums` | on only |
| Relations in this chain | `Collapsible` + `CollapsibleTrigger asChild` `Button` + `ul` | ghost / sm | `ChevronRightIcon` rotates `data-[state=open]:rotate-90 motion-reduce:transition-none` | closed, open |

#### Accessibility

- **Contrast** — non-text contrast 3:1 for the lines against `--background` of the canvas:
  `muted-foreground` (≥ 4.5:1, it passes as text) and `primary` (≥ 4.5:1 tuned for AA); the thick
  line is also named in the list ("Very high"), so width is never the only cue. Measured in E2E in
  both themes with `applyTheme`.
- **ARIA** — the canvas keeps its v1.1 description, extended with "Arrows show who supplies whom;
  the list below the graph gives them as text." Edges are not focusable (no new tab stop inside
  the canvas). The switch is a `role="switch"` with `aria-checked` (Radix).

### Value chains, Lanes

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Count line | `span` inside the entry link | — | `block text-xs text-muted-foreground` | only when a count > 0 |

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of system status | A delete can also remove outside companies the investor did not touch | 2 | The toast names them and Undo restores them all ([FR-307](requirements.md#fr-307)) |
| 2 | Match with the real world | "From / to" is abstract; investors think "supplier of NVDA" | 2 | The dialog words the kind from the page's stock; edit shows the sentence "TSMC supplies NVDA" |
| 3 | User control and freedom | Link to saved stock cannot be undone | 2 | `AlertDialog` with the dry-run figures and "This can't be undone" |
| 4 | Consistency and standards | Relations appear on two pages (both parties) | 1 | One record, same menus everywhere; edits change both pages |
| 5 | Error prevention | Duplicates; linking a stock to itself; typos creating a second outside company | 2 | Unique rules, the combobox hides the page's stock, offers existing companies first, Add outside company only when no name matches |
| 6 | Recognition rather than recall | Pasted tickers like `TSM / 2330.TW` | 2 | Preview shows the match per row and lets the investor change it |
| 7 | Flexibility and efficiency | Entering 20+ relations by hand | 2 | Paste JSON with preview; Add supplier of X for tier-2 |
| 8 | Aesthetic and minimalist design | A big stock (NVDA) has 20+ entries | 2 | Groups collapse after 8 with Show all; notes clamp to 2 lines; the Graph arrows are off by default |
| 9 | Help users recover from errors | Invalid JSON pasted from a chat | 2 | Line and column, the text kept, a format sample one click away |
| 10 | Help and documentation | What an outside company is | 1 | The hint under the new company's ticker field |

No issue scores 3 or 4.

### Accessibility Audit

- **WCAG AA** — no new colour pairs for text; the new non-text items (Outside badge border,
  arrows, dashed lines) use `muted-foreground` and `primary`, both above 3:1 on `card` and the
  canvas background in both themes. The delete menu item avoids the tinted destructive variant
  (F-4). To be measured in E2E: the section (filled, empty, error), both dialogs, the paste
  preview with every outcome, the Graph with arrows, light and dark, English and Thai, and at
  360 px.
- **Keyboard flow** — every action is reachable by Tab and works with Enter/Space; menus,
  comboboxes, dialogs and the switch follow Radix and cmdk patterns with the focus targets above.
  Confirmed on the wireframes; to be checked in a keyboard-only E2E spec (no pointer events).
