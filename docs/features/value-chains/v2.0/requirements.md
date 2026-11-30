---
version: 2.0
status: approved
date: 2026-11-30
requires: ../v1.1/requirements.md
source: owner request 2026-11-30 ("i want to add value chain add/edit feature"), scoped with the owner the same day
---

# Requirements: Value Chains — Managed chains and membership editing

Value Chains [v1.0](../v1.0/requirements.md) (released as v0.7.0) and the Graph view
[v1.1](../v1.1/requirements.md) (released as v0.9.0) derive chains from one free-text
`value_chain` name and one position on each stock. The only edit on `/chains` is a rename, and a
stock's chain and position change only through the stock edit form.

This slice makes chains **things the investor manages**: a chain is saved on its own (a name, a
description, a place in the investor's order) and can exist before any stock is in it. A stock can
sit in **several chains**, each with its own position. On `/chains` the investor creates, edits,
orders and deletes chains, and adds, moves and removes stocks through menus and dialogs. The stock
form, the stock page, import, export, filters and concentration follow the new model.

It answers the brief's open question "Is a free-text value-chain name enough, or should chains be
a managed list with ordered stages?" (owner, 2026-11-30): **a managed list**. Ordered **custom
stages** per chain are the next slice (v2.1). In this slice every chain keeps the fixed areas
Upstream, Midstream, Downstream, Integrated and No position.

Decisions taken with the owner on 2026-11-30:

| Question | Decision |
|---|---|
| What "add/edit" covers | Managed chains table **and** editing membership from `/chains` |
| Chains per stock | Many; one position per stock per chain |
| Chain fields | Name, description, manual order (custom stages in v2.1) |
| Moving a stock between lanes | Menus and dialogs; no drag and drop |
| Unknown chain name on a stock save or import | The chain is created |
| Deleting a chain that has stocks | Stocks are unassigned from it, with a 5 s Undo |
| Slicing | v2.0 = this document; v2.1 = custom stages |
| Integrated and No position under custom stages (v2.1) | Kept as built-in areas |
| CSV | `value_chain` + `value_chain_position` kept; new list column `value_chains` |
| Concentration lenses | Value chain: multi-value. Value chain position: grouped as `Chain › Position` |

## Actors

- **Investor** — the signed-in owner of the stocks and chains. Every chain and membership belongs
  to one investor and is never visible to another.

## Use Cases

### UC-201

**Create a chain** — The investor creates a chain with a name and an optional description, for
example "EV Batteries", before adding any stock to it, then adds stocks to its lanes.

### UC-202

**Edit a chain** — The investor changes a chain's name or description. Renaming a chain to the
name of another chain merges the two.

### UC-203

**Order chains** — The investor puts the chains in the order they think about them (for example
the largest exposure first, or upstream industries before consumer ones), and `/chains` keeps that
order.

### UC-204

**Delete a chain** — The investor deletes a chain they no longer follow. Its stocks stay saved and
lose only that chain.

### UC-205

**Add stocks to a chain** — From a chain on `/chains`, the investor picks one or more of their
saved stocks and puts them in a lane.

### UC-206

**Move or remove a stock** — From a stock's entry in a chain, the investor moves it to another
lane of that chain or takes it out of the chain.

### UC-207

**Place one stock in several chains** — The investor records that a stock works in more than one
chain (for example NVDA upstream in "AI & Semis" and midstream in "Gaming"), from the stock form or
from `/chains`, and sees all of its chains on the stock page.

### UC-208

**Move chains in and out of files** — The investor imports stocks whose files carry chain names
and positions (including the prototype's CSV) and exports stocks with all their chains.

## Functional Requirements

### FR-201

The system SHALL store **chains** per investor. A chain has a **name** (trimmed, 1 to 60 code
points, the v1.0 rule), an optional **description** (trimmed, up to 500 code points, line breaks
kept, empty means none) and a **place in the investor's order**. Two chains of one investor SHALL
NOT have names that are equal ignoring case and surrounding spaces (the domain's `chainKey`). An
investor has at most 200 chains ([OQ-207](#oq-207)).

### FR-202

The system SHALL store **memberships**: a stock is in zero or more chains, at most once per chain,
and each membership has one **position**: `Upstream`, `Midstream`, `Downstream`, `Integrated` or
no position. A stock is in at most 20 chains ([OQ-207](#oq-207)). Deleting a stock deletes its
memberships; the chains stay.

### FR-203

The system SHALL convert existing data once, when the slice is installed:

- each investor's distinct chain names, compared with `chainKey`, become one chain each, named with
  the spelling that titles it on `/chains` today (the earliest-created stock's,
  [v1.0 OQ-4](../v1.0/requirements.md#oq-4)), with no description;
- the chains are ordered as `/chains` shows them today for all stocks (most stocks first, then by
  title);
- each stock with a chain name becomes a member of that chain with its stored position (`None`
  and not set both become no position);
- stocks with a position but no chain name are not possible (the v1.0 rule `chainNeedsName`), so
  nothing is lost.

After the conversion, `/chains` and `/concentration` SHALL show the same chains, lanes, counts and
values as before for the same stocks; only the chain order may differ where v1.0 ordered by stocks
in view.

### FR-204

The system SHALL show on `/chains` the investor's chains in **their saved order**, in both the
Lanes and the Graph view (the Graph chain list included). With no scope narrowing, search or
filter, every chain is shown, including chains with no stocks (an empty chain shows its lanes with
"No stocks" and an **Add stocks** action). With any scope, search or filter active, a chain with
no stock in view is hidden, and the page says how many chains are hidden
([OQ-201](#oq-201)). The lanes, counts, Held marks, values and shares of
[v1.0 FR-002..FR-005](../v1.0/requirements.md#fr-002) are unchanged, computed per chain over the
stocks in view; a stock in several chains counts in each of them.

### FR-205

The system SHALL let the investor **create a chain** from a **New chain** action on `/chains`
(page header, and the empty state of [FR-215](#fr-215)), with a dialog asking for the name and the
description. A name equal to an existing chain's (ignoring case) SHALL be refused with a message
naming that chain; creating never merges. The new chain goes to the end of the order, and focus
moves to its heading.

### FR-206

The system SHALL let the investor **edit a chain** (name and description) from the chain's menu
in both views, replacing the v1.0 Rename dialog. Rules of
[v1.0 FR-009..FR-011](../v1.0/requirements.md#fr-009) still hold for the name: a case-only change
is a plain rename, and a name equal to another chain's is a **merge** that the dialog names, with
both chains' stock counts, and the investor confirms. A merge SHALL:

- keep the target chain (the one whose name was typed) with the name as typed and its place in
  the order;
- keep the target's description, or the edited chain's when the target has none
  ([OQ-203](#oq-203));
- move every membership of the edited chain to the target; for a stock in both, keep the
  target's position ([OQ-202](#oq-202)), and the dialog says how many stocks are in both;
- delete the edited chain;
- apply all or nothing.

A rename or edit of a chain that no longer exists answers as not found and the page says the chain
is gone.

### FR-207

The system SHALL let the investor **order chains** with **Move up** and **Move down** in each
chain's menu (Lanes and Graph), disabled at the ends. The order is saved for the investor, is the
same in both views, and focus stays on the moved chain's menu button. Hidden chains
([FR-204](#fr-204)) keep their place.

### FR-208

The system SHALL let the investor **delete a chain** from its menu. A confirmation dialog names
the chain and says how many stocks will leave it ("They stay saved; only this chain is removed
from them"). Deleting removes the chain and its memberships, nothing else, and raises a toast with
**Undo** for 5 seconds that restores the chain (same name, description and place in the order) and
every membership with its position. If another chain has taken the name meanwhile, Undo fails with
a message and nothing changes. After a delete, focus moves to the next chain's heading, or to the
page heading when none is left.

### FR-209

The system SHALL let the investor **add stocks to a chain** from an **Add stocks** action on the
chain and an **Add** action on each area (Upstream, Midstream, Downstream, Integrated, No
position; the area's action presets the position). The dialog SHALL offer every saved stock of
the investor that is not already in the chain, whatever the page's scope and filters
([OQ-204](#oq-204)), searchable by ticker and name, with multiple selection (up to 200 at once) and
a position select. Saving adds them all or none and re-reads the page; a toast says how many were
added, with Undo for 5 seconds.

### FR-210

The system SHALL give each stock entry in a Lanes area a menu with **Move to** each other area
of the same chain and **Remove from chain**. Moving changes that membership's position only.
Removing deletes that one membership and raises a toast with Undo for 5 seconds. Both are
keyboard operable, and after the change focus goes to the stock's entry in its new area, or to the
area heading it left after a remove.

### FR-211

In the Graph view, the system SHALL offer the chain-level actions above the canvas (Add stocks,
Edit, Move up, Move down, Delete) and keep the nodes as links to the stock page, with no per-node
menu ([OQ-205](#oq-205)). After a change the canvas redraws from the re-read data and keeps the
selected chain (by id, [FR-218](#fr-218)), or selects the merge target or the next chain.

### FR-212

The system SHALL replace the stock form's value-chain name and position fields with a **Value
chains** section: one row per membership (a chain picker and a position select), **Add chain** to
add a row and a remove button per row. The picker lists the investor's chains by name and offers
**Create "<typed name>"** when no chain matches the typed name ignoring case; the chain is created
when the stock is saved. One chain may appear in only one row; the position defaults to no
position. Create and edit save the stock and its memberships together; edit sends the memberships
only when they changed.

### FR-213

The system SHALL show on the stock page a **Value chains** block listing each chain of the stock
with its position, in the investor's chain order, each linked to that chain on `/chains`
(`/chains?view=graph&chain=<id>`, which falls back to Lanes below `md` as in
[v1.1 FR-113](../v1.1/requirements.md#fr-113)), or "Not in any chain" with a link to edit the
stock.

### FR-214

The system SHALL accept chains on import ([OQ-209](#oq-209)):

- the existing `value_chain` + `value_chain_position` columns as one membership (the prototype's
  CSV imports as before);
- a new `value_chains` column holding `Chain > Position` pairs separated by `;` (`AI & Semis >
  Upstream; Gaming > Midstream`); a pair without `>` is a chain with no position;
- both on one row: the union, with `value_chains` winning when the same chain appears twice;
- a chain name that matches no chain of the investor (ignoring case) creates the chain at the end
  of the order; the preview lists the chains that will be created;
- an unknown position, a name over 60 code points or more than 20 chains on a row makes the row an
  error row with the reason;
- in update mode, a non-empty chain cell replaces the stock's whole set of memberships (the
  multi-value rule of Stock Lists); empty cells leave them alone.

The import template gains the `value_chains` column after `value_chain_position`.

### FR-215

The system SHALL show these states on `/chains`, in addition to
[v1.0 FR-012](../v1.0/requirements.md#fr-012):

| State | Shown |
|---|---|
| No chains saved, stocks saved | Empty state explaining chains, with **New chain** and a link to the stocks with no chain |
| Chains saved, no stocks saved | The chains, each empty with **Add stocks** disabled and a link to add or import stocks |
| Scope, search or filter hides every chain | The filter result line and Clear all, as on `/stocks` |
| A create, edit, order, add, move, remove or delete fails | The dialog stays open with what was entered (or, for menu actions, a toast) and says what went wrong; nothing is half saved |

[FR-006 of v1.0](../v1.0/requirements.md#fr-006) (count and link of stocks in no chain) stays.

### FR-216

The system SHALL export chains:

- the stock CSV export and the CSV backup gain a `value_chains` column in the `Chain > Position;
  …` form, chains in the investor's order; the `value_chain` and `value_chain_position` columns
  carry the stock's first chain in that order, so older readers keep working;
- the JSON backup becomes format version 3 (`BackupV3`): a `chains` array (id, name, description,
  order, created and updated times) and each stock's memberships (chain id and position); the
  stocks no longer carry `valueChain` and `valueChainPosition`.

### FR-217

The system SHALL group and filter by chains as follows:

- the **Value chain** lens and filter are **multi-value**: a stock counts in each of its chains
  (with the existing multi-value note on `/concentration`), grouped by chain, titled with the
  chain's name; a stock in no chain is "Not set";
- the **Value chain position** lens and filter group by `Chain › Position` (for example
  `AI & Semis › Upstream`); a membership with no position is `Chain › No position`; a stock in no
  chain is "Not set". This grouping stays valid when v2.1 adds custom stages;
- the filter sheet lists the chains in the investor's order; the address keeps one value per pick
  as today ([OQ-208](#oq-208) for addresses saved before this slice).

### FR-218

The system SHALL identify a chain in addresses by its **id**: `chain=<id>` in the Graph view and
the `valueChain` filter value. An address saved before this slice that names a chain by its
`chainKey` SHALL still select or filter that chain while a chain with that key exists
([OQ-208](#oq-208)); otherwise the v1.1 "not in this view" note and fallback apply.

### FR-219

The system SHALL keep the brief's note that classifications are the investor's own judgment
([v1.0 FR-013](../v1.0/requirements.md#fr-013)), and word every new label, message, toast and
dialog in English and Thai (i18n v2.0), with chain names and descriptions shown as typed in both
languages.

## Non-Functional Requirements

### NFR-201

**Performance** — Creating, editing, ordering or deleting a chain, and adding up to 200 stocks,
moving or removing a stock, each respond within 500 ms (API p95, local Supabase, one investor with
200 chains, 500 stocks and 2,000 memberships). A merge of two chains of 200 stocks each meets the
same bar.

### NFR-202

**Performance** — With 200 stocks in 20 chains and 400 memberships, changing the scope, a filter
or the search on `/chains` or `/concentration` regroups within 200 ms in the browser and sends
**no request** (v1.0 [NFR-001](../v1.0/requirements.md#nfr-001)); a change through the actions of
this slice re-reads the page's data once.

### NFR-203

**Integrity** — Every write of this slice is all or nothing, including a merge, a delete with its
memberships, a stock save with its memberships and an import with the chains it creates. Two
concurrent writes never leave two chains with the same `chainKey`, a stock twice in one chain, or
a gap or duplicate in the order that changes what the investor sees.

### NFR-204

**Migration** — The conversion of [FR-203](#fr-203) runs in one transaction on populated data, is
proven by a test that compares `/chains` groups and `/concentration` value-chain groups before and
after on a seeded dataset, and leaves no stock with a chain name that is not a membership.

### NFR-205

**Security** — Every chain and membership route needs a signed-in investor and reads or changes
only that investor's rows (brief NFR-003); a chain id or stock id of another investor answers
`404`, and a membership can never join one investor's stock to another investor's chain. The new
tables are in the `app` schema with RLS on and no policy, like the other tables.

### NFR-206

**Privacy** — Chain names and descriptions are the investor's own text and are never written to
logs or sent to a third party; shares, cost and the exchange rate keep the redaction rules of
Holdings and Concentration (brief NFR-004).

### NFR-207

**Accessibility** — WCAG 2.1 AA in light and dark themes, in English and Thai (brief NFR-008):
every new action is a named button or menu item reachable by keyboard; dialogs trap and return
focus as stated in each FR; Undo toasts are announced; the position of a stock is text, never
colour alone; the chain picker of [FR-212](#fr-212) is a combobox with its options announced.

### NFR-208

**Usability** — On a 360 px wide phone every action of this slice works without horizontal
scrolling, dialogs fit the screen, and the add-stocks list scrolls inside the dialog (brief
FR-015).

## Constraints

- Schema changes are Supabase CLI migrations in `supabase/migrations/`
  ([Stock Lists ADR-001](../../stock-lists/v1.0/design.md#key-decisions)); Drizzle typings are
  hand-written and checked by the drift test.
- The API is the only thing that touches the database; the web uses the bearer-token API client.
- Shared rules (name rules, `chainKey`, grouping, the `value_chains` cell format, positions) live
  in `@investhesis/domain`, so the web, the API and the import agree.
- The data model SHALL let v2.1 add custom stages per chain without moving memberships to another
  table again.
- React Flow stays behind the v1.1 import fence and lazy chunk; this slice adds no new
  dependency to the entry chunk.
- The prototype's CSV (one `value_chain` and one `value_chain_position` per row) must import
  unchanged (brief constraint).

## Out of Scope

- Custom, renamed or reordered stages per chain (v2.1).
- Drag and drop of stocks or chains; per-node menus on the Graph canvas ([OQ-205](#oq-205)).
- Supplier and customer links between stocks, chain-level thesis notes, chain colours or icons.
- Undo of an edit or a merge (renaming back undoes a plain rename; the merge confirmation says it
  cannot be split), as in [v1.0 OQ-5](../v1.0/requirements.md#oq-5).
- Restoring from a backup file.
- Sharing chains between investors or shipping preset chains.
- Threshold flags on `/chains`.

## Open Questions

### OQ-201

With a scope, search or filter active, are chains with no stock in view shown? **Proposed:** no;
the page says "N chains have no stocks in this view" so the investor knows they exist, and every
chain is shown when nothing narrows the view. Alternative: always show every chain, empty ones
collapsed.

**Resolved 2026-11-30:** as proposed.

### OQ-202

In a merge, which position does a stock in both chains keep? **Proposed:** the target chain's
(the name typed), and the merge dialog says how many stocks are in both. Alternative: ask per
stock, which makes the dialog long for big chains.

**Resolved 2026-11-30:** as proposed.

### OQ-203

In a merge, which description is kept? **Proposed:** the target's, or the edited chain's when the
target has none. Alternative: join both with a blank line.

**Resolved 2026-11-30:** as proposed.

### OQ-204

Which stocks does Add stocks offer? **Proposed:** every saved stock not already in the chain,
ignoring the page's scope and filters, with Held stocks marked. Alternative: only the stocks in
the current view.

**Resolved 2026-11-30:** as proposed.

### OQ-205

Can stocks be moved or removed from the Graph canvas? **Proposed:** no; the Graph view gets the
chain-level actions only, nodes stay links (v1.1 kept the canvas read-only), and moves happen in
Lanes or the stock form. Alternative: a menu on each node, which needs a second focus stop per
node and a new canvas interaction pattern.

**Resolved 2026-11-30:** as proposed.

### OQ-206

Should Remove from chain and Add stocks raise Undo toasts (as delete does)? **Proposed:** yes, 5 s,
as thesis delete and list membership. Alternative: no Undo for adds, since removing undoes them.

**Resolved 2026-11-30:** as proposed.

### OQ-207

Limits: 200 chains per investor, 20 chains per stock, 500 code points per description, 200
stocks per add. **Proposed:** as listed. Alternative: no limits beyond the 1,000-row import cap.

**Resolved 2026-11-30:** as proposed.

### OQ-208

Addresses saved before this slice carry chain names (`valueChain=AI%20%26%20Semis`) or keys
(`chain=ai & semis`). **Proposed:** keep reading them by `chainKey` while a chain with that key
exists ([FR-218](#fr-218)); write ids from now on. Alternative: drop old addresses, which shows the
"not in this view" note for old bookmarks.

**Resolved 2026-11-30:** as proposed.

### OQ-209

When a row has both the old columns and `value_chains`, and they name the same chain with
different positions, which wins? **Proposed:** `value_chains`, with a warning on the row.
Alternative: an error row.

**Resolved 2026-11-30:** as proposed.
