---
version: 1.0
status: approved
date: 2026-12-04
requires: ../../value-chains/v2.0/requirements.md
source: owner request 2026-12-04 ("add relation of stock and show on value chain and stock detail. add/edit/delete stock relation", NVIDIA JSON example), scoped with the owner the same day
---

# Requirements: Stock Relations — suppliers, customers and competitors

Value Chains [v1.0](../../value-chains/v1.0/requirements.md),
[v1.1](../../value-chains/v1.1/requirements.md) and
[v2.0](../../value-chains/v2.0/requirements.md) place stocks in chains and lanes, but they all
left out **links between individual companies** ("Supplier and customer links between stocks").
The v1.1 design review even noted that arrows between stocks would suggest supplier links that are
not stored.

This slice stores those links. The investor records who supplies a stock, who buys from it, who
it sells through and who competes with it, with the role, how critical the link is and a note.
The other end of a link can be a **saved stock** or an **outside company** (a company the app
cannot save as a stock, such as TSMC `2330.TW`, SK Hynix `000660.KS`, or "Sovereign AI" with no
ticker). The stock page shows a stock's relations, including second-hop suppliers (ASML supplies
TSMC, which supplies NVDA). The Graph view of `/chains` can draw the supply arrows between the
stocks of a chain. A JSON block in the owner's format can be pasted to add many relations at once.

Decisions taken with the owner on 2026-12-04:

| Question | Decision |
|---|---|
| The other end of a relation | A saved stock **or** an outside company (name + optional ticker text), saved once per investor and reused across relations |
| Model | **Directed links**: "A supplies B" (with role, criticality, customer segment, note) and "A competes with B" (no direction). A stock's customers are the links where it is the supplier; tier-2 suppliers are found by following two hops, not stored as a separate list |
| On `/chains` | A **Show relations** switch in the Graph view draws supply arrows between stocks of the selected chain; Lanes show a short relation count per stock. Outside companies are not drawn on the chain canvas |
| Bulk entry | **Paste JSON** in the owner's format on the stock page, with a preview before anything is saved; manual add, edit and delete stay |

## Actors

- **Investor** — the signed-in owner of the stocks, outside companies and relations. Every outside
  company, relation and watch point belongs to one investor and is never visible to another.

## Use Cases

### UC-301

**Record a supplier** — On NVDA's page the investor adds TSMC (an outside company, ticker text
`TSM / 2330.TW`) as a supplier with the role "wafers + CoWoS packaging" and criticality Very high.

### UC-302

**Record a customer** — On NVDA's page the investor adds MSFT (a saved stock) as a customer in the
Hyperscaler segment with the note "largest customer (estimate)". MSFT's page then shows NVDA as a
supplier without any extra entry.

### UC-303

**Record a competitor** — The investor records that AMD competes with NVDA ("direct GPU
competitor"); both stocks' pages show it.

### UC-304

**See second-hop suppliers** — The investor records that ASML supplies TSMC. NVDA's page shows
ASML under tier-2 suppliers, "via TSMC".

### UC-305

**Edit or delete a relation** — The investor changes a relation's role, criticality, segment or
note, or deletes it, with Undo.

### UC-306

**See relations in a chain** — On `/chains`, Graph view, chain "AI & Semis", the investor turns on
Show relations and sees arrows from the suppliers to their customers among the chain's stocks,
with the most critical links stressed.

### UC-307

**Paste a research block** — The investor pastes a JSON block (from their notes or an AI chat) in
the NVIDIA format onto NVDA's page, reviews which entries match saved stocks, which become outside
companies and which are already recorded, then saves them in one step.

### UC-308

**Promote an outside company** — The investor later saves FN (Fabrinet) as a stock. They link the
outside company "Fabrinet" to the saved stock, and every relation of Fabrinet now points to the
stock.

### UC-309

**Keep watch points** — The investor keeps a short list of things to watch per stock ("TSMC CoWoS
capacity → how many GPUs NVDA can ship"), edits and reorders it.

## Functional Requirements

### FR-301

The system SHALL store **outside companies** per investor. An outside company has a **name**
(trimmed, 1 to 120 code points) and an optional **ticker text** (trimmed, up to 40 code points,
any characters, for example `TSM / 2330.TW`; empty means none) and an optional **note** (up to
1,000 code points). Two outside companies of one investor SHALL NOT have names equal ignoring case
and surrounding spaces. An outside company is never a stock: it has no market, lenses, holding,
list or chain.

### FR-302

The system SHALL store **relations** between two **parties** of one investor, where a party is a
saved stock or an outside company. A relation has a **kind**:

- **supplies** — directed, from the supplier to the customer. Optional fields: **role** (what is
  supplied, trimmed, up to 200 code points), **criticality** (`very_high`, `high`, `medium`,
  `low`; [OQ-302](#oq-302)), **customer segment** (one of the fixed list of
  [OQ-303](#oq-303)) and **note** (up to 1,000 code points, line breaks kept).
- **competes** — undirected. Optional **note** (up to 1,000 code points).

A relation SHALL NOT join a party to itself. There is at most one `supplies` relation per ordered
pair and at most one `competes` relation per unordered pair (A competes with B is the same relation
as B competes with A). A pair may have a `supplies` relation each way and a `competes` relation at
the same time (a customer that also makes its own chips, as in the example). At least one end of
every relation SHALL be a saved stock, except a `supplies` relation whose customer is an outside
company that itself supplies a saved stock (the tier-2 case of [FR-306](#fr-306)). Limits per
[OQ-301](#oq-301).

### FR-303

The stock page (`/stocks/:id`) SHALL show a **Relations** section with these groups, each hidden
when empty, and an empty state with **Add relation** and **Paste JSON** when the stock has none:

- **Suppliers** — parties that supply this stock, ordered by criticality (very high first, not set
  last) then name;
- **Customers** — parties this stock supplies, grouped by segment in the order of
  [OQ-303](#oq-303) ("Not set" last), then by name;
- **Competitors** — parties that compete with this stock, by name;
- **Tier-2 suppliers** — see [FR-306](#fr-306);
- **Watch points** — see [FR-311](#fr-311).

Each entry shows the party's name, its ticker (a saved stock's market ticker, or the outside
company's ticker text), a **Held** mark when the party is a held stock, the role, the criticality
as text (never colour alone), the segment and the note. A saved stock's name links to its page; an
outside company is plain text with an "Outside company" mark. The section loads without blocking
the rest of the page and fails on its own with a Retry, like the Thesis section.

### FR-304

The system SHALL let the investor **add a relation** from the stock page with a dialog that asks
for:

1. the kind, worded from this stock's point of view: **Supplier of this stock**, **Customer of
   this stock** or **Competitor**;
2. the other party: one combobox that searches saved stocks (by ticker and name) and outside
   companies (by name and ticker text), and offers **Add outside company "<typed text>"** when no
   outside company has that name (the new company's ticker text can be typed in the same dialog);
3. the optional fields of the kind ([FR-302](#fr-302)): role, criticality and segment for a supply
   relation, the note for both.

The stock itself is not offered as the other party. A relation that already exists answers with
the message "This relation is already recorded" and an **Edit it** action that opens the existing
one. On success the dialog closes, a toast confirms, the new entry is on screen and takes focus.

### FR-305

The system SHALL let the investor **edit** a relation's optional fields and **delete** a relation
from its entry's menu on any page that shows it. Editing does not change the parties or the kind
(delete and add again for that). Delete asks no confirmation and raises a toast with **Undo** for
5 s that restores the relation as it was (same id and fields). A relation edited or deleted on one
stock's page is changed for both parties.

### FR-306

The stock page SHALL show **tier-2 suppliers**: every party that supplies one of this stock's
suppliers and does not itself supply this stock directly, with "via <supplier>" naming each
supplier it reaches through (several are joined, for example "via TSMC, Samsung Electronics"). The
list is computed when read, never stored, and goes two hops only. A tier-2 entry has the menu of
its own relation (edit and delete the link between the tier-2 party and the supplier).

From a supplier's entry, **Add supplier of <name>** opens the add dialog of [FR-304](#fr-304) with
that supplier fixed as the customer, which is how the investor records ASML supplies TSMC when
TSMC is an outside company.

### FR-307

The system SHALL let the investor **edit an outside company** (name, ticker text, note) from the
menu of any entry that shows it. A name equal to another outside company's name (ignoring case and
surrounding spaces) is refused with "Another outside company has this name". An outside company
exists only while it has a relation with a saved stock: when a delete (of a relation or a stock)
leaves an outside company with no relation to any saved stock, the company is deleted with its
remaining relations (for example ASML's link to TSMC when TSMC loses its last stock), and Undo of
that relation restores all of them ([OQ-305](#oq-305)).

### FR-308

The system SHALL let the investor **link an outside company to a saved stock** from its entry's
menu (**Link to saved stock…**, a picker of saved stocks). Every relation of the outside company
moves to the stock in one step; a relation that would duplicate one the stock already has (same
kind and other party) is merged, keeping the stock's own fields and filling empty fields from the
moved relation; a relation that would join the stock to itself is dropped. The outside company is
then deleted. The confirmation says how many relations move, merge and drop, and the action has no
Undo.

### FR-309

Deleting a stock SHALL delete its relations (the other parties stay, and an outside company left
with no relation is deleted per [FR-307](#fr-307)). The delete confirmation SHALL say "This also
deletes its N relations" when N is above zero, as it already does for thesis entries.

### FR-310

In the **Graph view** of `/chains` ([v1.1](../../value-chains/v1.1/requirements.md)), the system
SHALL offer a **Show relations** switch beside the view switch, off by default, kept in the
address as `rel=1` (written with `replace`, like `view` and `chain`). When on, the canvas draws an
arrow from supplier to customer for every `supplies` relation whose **two ends are stocks shown in
the selected chain** (after scope, search and filters), and a dashed line without arrowheads for
every `competes` relation between two such stocks. Arrows for very high and high criticality are
thicker than medium, low and not set; criticality is also named in the arrow's text alternative.
Outside companies are not drawn. A note under the canvas says "N relations shown, M relations of
these stocks lead outside this chain". Turning the switch on or off, and every change of scope,
search or filter, sends **no request** (the relations are read with the page data).

The canvas stays read-only: arrows cannot be dragged, selected or edited there. A **Relations in
this chain** list (a disclosure under the canvas) gives every drawn arrow as text, "<supplier>
supplies <customer> · <role> · <criticality>", each party a link to its stock page, so the
information does not depend on seeing the canvas.

### FR-311

The system SHALL store **watch points** per stock: an ordered list of short texts (trimmed, 1 to
300 code points each, at most 20 per stock), shown in the Relations section with **Add**,
**Edit**, **Move up**, **Move down** and **Delete** (delete with a 5 s Undo). Watch points are not
relations and are not drawn on any graph ([OQ-306](#oq-306)).

### FR-312

In the **Lanes view** of `/chains`, each stock entry SHALL show, when non-zero, a short line
counting its relations with other stocks in view in that chain, for example "2 suppliers · 1
customer in this chain". The line is text and not a link.

### FR-313

The stock page SHALL offer **Paste JSON** in the Relations section. The investor pastes text in
the format of the owner's NVIDIA example (the keys `focal`, `suppliers`, `tier2_suppliers`,
`customers`, `channel_partners_server_oem`, `competitors_or_substitutes`, `edges_to_watch`; each
entry with `name`, `ticker` and the optional `role`, `criticality`, `type`, `note`, `relation`).
The mapping is:

| JSON | Becomes |
|---|---|
| `suppliers[]` | supplies relation, entry → this stock; `role`, `criticality` |
| `customers[]` | supplies relation, this stock → entry; `type` → segment ([OQ-303](#oq-303)), `note` |
| `channel_partners_server_oem[]` | supplies relation, this stock → entry, segment `oem_channel` |
| `competitors_or_substitutes[]` | competes relation; `relation` → note |
| `tier2_suppliers[]` | supplies relation, entry → one of this stock's suppliers ([OQ-304](#oq-304)); `relation` → note |
| `edges_to_watch[]` | watch points, appended in order |
| `focal` | checked against this stock; a different ticker is a warning, not an error |

Unknown keys and unknown entry fields are ignored and named once in the preview. Text over 100 KB,
invalid JSON, or more than 200 entries in all is refused with a message that names the problem
(for JSON, the line and column).

### FR-314

Before saving, the paste SHALL show a **preview** that lists every entry with what will happen to
it:

- **Matches saved stock <ticker>** — a ticker part (the `ticker` text split on `/`, `,` and spaces,
  then normalised with `normaliseTicker`; a `.BK` suffix means market TH) equals exactly one saved
  stock's ticker; when it equals two (the same ticker in US and TH), the entry asks which, with a
  select;
- **Matches outside company <name>** — no saved stock matched and an outside company has the same
  name (ignoring case) or the same ticker text;
- **New outside company** — neither matched; it is created with the entry's `name` and `ticker`;
- **Already recorded** — the same relation exists; it is skipped, and fields are **not** changed;
- **Error** — the entry has no name, a field breaks a rule of [FR-302](#fr-302), or it would join
  this stock to itself; it is skipped, with the reason.

The investor can untick any entry and change a match (pick another saved stock or force a new
outside company). **Save N relations** writes all the ticked entries and the watch points in one
step (all or nothing) and reports "N relations added, M outside companies created, K watch points
added, S skipped". Nothing is written before that button.

### FR-315

The JSON backup (`GET /exports/backup.json`) SHALL carry outside companies, relations and watch
points, as `formatVersion: 4` (`BackupV4` = `BackupV3` of Value Chains v2.0 plus
`outsideCompanies`, `relations` and `watchPoints`, with the ids of the parties). The CSV export and the stock CSV import are unchanged
([OQ-307](#oq-307)).

### FR-316

Every new text of this slice SHALL exist in English and Thai (i18n v2.0 catalogues). The kinds,
criticality levels and segments are shown through catalogue labels; their stored values are the
canonical keys of [FR-302](#fr-302) and [OQ-303](#oq-303) in both languages. Texts typed by the
investor (names, roles, notes, watch points) are stored and shown as typed, in any language.

## Non-Functional Requirements

### NFR-301

**Performance** — Reading a stock's relations (with tier-2 and watch points), and adding, editing,
deleting or restoring one relation, each respond within 300 ms (API p95, local Supabase, one
investor with 500 stocks, 500 outside companies and 2,000 relations, the stock having 100 direct
relations). Saving a paste of 200 entries responds within 1 s.

### NFR-302

**Performance** — On `/chains`, Graph view, with a chain of 60 stocks and 300 relations among
them, turning Show relations on draws the arrows within 300 ms in a real browser, and changing the
switch, scope, search or filter sends no request (v1.0 [NFR-001](../../value-chains/v1.0/requirements.md#nfr-001)).
The relations code adds nothing to the entry chunk beyond the switch and the address reading; the
drawing lives in the lazy graph chunk.

### NFR-303

**Integrity** — Every write is all or nothing: a paste, a link to a saved stock with its merges,
a delete with the outside company it orphans, and its Undo. Two concurrent writes never create two
outside companies with the same name key, two `supplies` relations for one ordered pair or two
`competes` relations for one unordered pair, or a relation whose ends belong to different
investors.

### NFR-304

**Security** — Every route needs a signed-in investor and reads or changes only that investor's
rows (brief NFR-003); an id of another investor's stock, outside company or relation answers
`404`. The database refuses a relation that joins rows of two investors. The new tables are in the
`app` schema with RLS on and no policy.

### NFR-305

**Privacy** — Company names, roles, notes and watch points are the investor's own research and
are never written to logs (added to the logger's redaction keys) or sent to a third party. The
paste is parsed in the browser and by the API only; no outbound request is made.

### NFR-306

**Accessibility** — WCAG 2.1 AA in light and dark themes, in English and Thai (brief NFR-008).
Every action is a named button or menu item reachable by keyboard; dialogs trap and return focus;
Undo toasts are announced; criticality, kind and the outside-company mark are text, never colour
or line style alone; the arrows on the canvas have the text alternative of [FR-310](#fr-310); the
party combobox announces its options and the "Add outside company" option.

### NFR-307

**Usability** — On a 360 px wide phone the Relations section, its dialogs and the paste preview
work without horizontal scrolling; the preview list scrolls inside its dialog. Below 768 px the
Graph view already falls back to Lanes ([v1.1](../../value-chains/v1.1/requirements.md)), so the
switch is hidden there and `rel=1` stays in the address.

## Constraints

- Starts after Value Chains v2.0 is done (its T-010 drops the old chain columns this slice must not
  depend on) and after the carried F-VC-4, F-VC-5 and HF-8 fixes the owner ordered after test-speed
  v1.0.
- Schema changes are Supabase CLI migrations in `supabase/migrations/`; Drizzle typings are
  hand-written and checked by the drift test.
- The API is the only thing that touches the database; the web uses the bearer-token API client.
- Shared rules (field limits, criticality and segment keys, ticker matching, the paste format and
  its mapping, tier-2 computing) live in `@investhesis/domain`, so the web preview and the API save
  agree.
- React Flow stays behind the v1.1 import fence (`chain-graph.tsx`, `stage-group-node.tsx`,
  `stock-node.tsx`, plus any new edge component in the same folder) and the lazy chunk.
- Markets stay US and TH (brief): an outside company is never priced, looked up or classified.

## Out of Scope

- A network page centred on one stock (ego graph) or a whole-portfolio relation graph; drawing
  outside companies on the chain canvas.
- Relations in concentration, filters (for example "stocks that supply MSFT") or the CSV export
  and import.
- Revenue shares, contract values, dates or sources on a relation; relation history.
- Third hops and beyond.
- Looking up companies or relations from a data provider or an AI; parsing the `relation` text of
  tier-2 entries beyond the match of [OQ-304](#oq-304).
- A page to list or manage all outside companies.
- Restoring from a backup file.
- Copying a stock's relations out as JSON (a candidate for v1.1).

## Open Questions

### OQ-301

Limits. **Proposed:** 500 outside companies and 3,000 relations per investor, 150 relations per
party, 20 watch points per stock, 200 entries per paste. Alternative: no limits beyond the paste
size.

**Resolved 2026-12-04:** as proposed.

### OQ-302

Criticality scale. **Proposed:** four levels `very_high`, `high`, `medium`, `low`, plus not set
(the example uses three of them). Alternative: three levels to match the example only.

**Resolved 2026-12-04:** as proposed.

### OQ-303

Customer segments. **Proposed:** a fixed list, in this order: `hyperscaler`, `cloud`, `neocloud`,
`enterprise`, `consumer`, `government`, `oem_channel`, `other`. A pasted `type` outside the list
becomes `other`, and its text is added at the start of the note ("type: …"). Alternative: free
text with suggestions, which groups badly and has no Thai label.

**Resolved 2026-12-04:** as proposed.

### OQ-304

How a pasted tier-2 entry finds the supplier it supplies. **Proposed:** the preview pre-selects
every supplier of this paste or of this stock whose name or ticker part appears in the entry's
`relation` text (ASML's "…to TSMC/Samsung…" selects TSMC and Samsung Electronics, one relation
each); the investor can change the selection; an entry with none selected is skipped. Alternative:
store tier-2 entries as direct suppliers of this stock with a "tier-2" flag, which breaks the
two-hop model.

**Resolved 2026-12-04:** as proposed.

### OQ-305

Deleting an outside company's last relation. **Proposed:** the company is deleted with it, and
Undo restores both, so no orphan companies pile up and no management page is needed.
Alternative: keep orphans and add a page to manage outside companies.

**Resolved 2026-12-04:** as proposed.

### OQ-306

Watch points. **Proposed:** a simple ordered text list per stock, as in [FR-311](#fr-311).
Alternatives: save each `edges_to_watch` line as a thesis entry of type Update, or leave them out
of the paste.

**Resolved 2026-12-04:** as proposed.

### OQ-307

Backup and files. **Proposed:** the JSON backup carries the new data ([FR-315](#fr-315)) so the
brief's "full export" stays true; the stock CSV stays as it is. Alternative: also a relations CSV
export and import.

**Resolved 2026-12-04:** as proposed.
