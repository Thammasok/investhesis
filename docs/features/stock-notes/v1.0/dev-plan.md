---
version: 1.0
status: active
date: 2026-12-11
requires: design.md
ux-design: ux-design.md
---

# Development Plan: Stock Notes

## Summary

- **Total tasks** — 8
- **Estimated effort** — about 8 days
- **Critical path** — [T-001](#t-001--domain-note-document-schema-text-and-limits) → [T-002](#t-002--migration-and-notes-api) → [T-005](#t-005--web-notes-section-and-note-sheet-on-the-stock-page) → [T-006](#t-006--web-notes-page-and-sidebar-entry) → [T-008](#t-008--automate-tests--stock-notes)

Test ids use `TC-U/A/C/E-28xx`. The existing system is known (the Thesis log is the template for
the module, the streamed section, dialogs and Undo; the chains Graph view for the list and
detail layout), so there is no discovery task.

External dependencies:

- [Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md) T-001 (the Overview tab) is a
  prerequisite of [T-005](#t-005--web-notes-section-and-note-sheet-on-the-stock-page).
- [Financials v1.0](../../financials/v1.0/dev-plan.md) T-005 (`BackupV10`) is a prerequisite of
  [T-003](#t-003--backup-v11-with-notes). If Financials is not there when T-003 starts, stop and
  ask the owner which slice takes which backup number.

T-001, T-002 and T-004 do not wait for either.

## Tasks

### T-001 — Domain: note document schema, text and limits

```yaml
- title: Domain: note document schema, text and limits
- description: >
  In packages/domain add notes.ts per design.md Components and Shapes: NOTE_NODES,
  NOTE_MARKS, LINK_PROTOCOLS and isAllowedHref, the recursive strict NoteDoc Zod schema
  (only the nodes, marks and attributes in Shapes; heading levels 2 and 3; non-empty text
  nodes; codeBlock text without marks; nesting depth at most 20), noteText(doc),
  noteExcerpt(text), NOTE_LIMITS, emptyNoteDoc, the strict NoteInput / NotePatch (title
  trimmed, 1-120 code points, no CR or LF; body NoteDoc plus the 50,000-character text limit
  as note_too_long and the 200 KB JSON limit as note_too_large, measured as UTF-8 bytes of
  JSON.stringify), NotePin, and the Note and NoteSummary types. Messages go in messages.ts.
  Export everything from index.ts. Pure, Zod only, erasable TypeScript.
- agent: software-engineer-backend
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] `NoteDoc` accepts every node and mark of [FR-002](requirements.md#fr-002) and refuses any
      other type, attribute or key, with the issue path pointing at it.
- [ ] `isAllowedHref` accepts `http`, `https` and `mailto` only (case-insensitive scheme) and
      refuses `javascript:`, `data:`, relative and protocol-relative addresses.
- [ ] `noteText` and `noteExcerpt` give the documented plain text and 160-code-point excerpt.
- [ ] `NoteInput` / `NotePatch` enforce every limit of [FR-001](requirements.md#fr-001) with
      the code-point and byte rules above.
- [ ] `pnpm --filter @investhesis/domain test:coverage` stays at or above 95 % lines.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2800
    scenario: A document with every allowed node and mark parses
    given: a doc with h2, h3, paragraph with bold, italic, strike, code and an https link, bullet and ordered lists, blockquote, codeBlock, hardBreak, horizontalRule
    when: NoteDoc.safeParse(doc)
    then: success, the value deep-equals the input
    test_data:
      input: fixture allNodesDoc
      expected: "{ success: true }"
  - id: TC-U-2801
    scenario: Unknown node, mark or attribute is refused with its path
    given: three docs, one with { type: 'image' }, one with mark { type: 'underline' }, one with heading attrs { level: 1 }
    when: NoteDoc.safeParse each
    then: failure; paths content.0.type, content.0.content.0.marks.0.type and content.0.attrs.level
    test_data:
      input: image node, underline mark, heading level 1
      expected: three failures with those paths
  - id: TC-U-2802
    scenario: Extra keys are refused (strict)
    given: a paragraph with an extra key { style: 'color:red' }
    when: NoteDoc.safeParse
    then: failure with path content.0.style
    test_data:
      input: "{ type: 'paragraph', style: 'color:red' }"
      expected: unrecognized key at content.0.style
  - id: TC-U-2803
    scenario: Link schemes
    given: isAllowedHref
    when: called with each address
    then: true for the first three, false for the rest
    test_data:
      input: ["https://ir.adobe.com", "HTTP://x.test", "mailto:ir@adobe.com", "javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "/notes", "//evil.test", "ftp://x.test", " https://x.test"]
      expected: [true, true, true, false, false, false, false, false, false, false]
  - id: TC-U-2804
    scenario: A link mark with a refused href fails the document
    given: a text node with link mark href javascript:alert(1)
    when: NoteDoc.safeParse
    then: failure at content.0.content.0.marks.0.attrs.href
    test_data:
      input: javascript link
      expected: failure with that path
  - id: TC-U-2805
    scenario: Nesting deeper than 20 is refused
    given: 21 nested blockquotes
    when: NoteDoc.safeParse
    then: failure "too deeply nested"; 20 levels succeed
    test_data:
      input: depth 20 and depth 21
      expected: success, failure
  - id: TC-U-2806
    scenario: Plain text of a document
    given: h2 "Highlights", bullet list ["ARR +11%", "Firefly"], paragraph "a" hardBreak "b", horizontalRule, codeBlock "x = 1"
    when: noteText(doc)
    then: blocks joined by newline, hard break as newline, rule as empty line
    test_data:
      input: as given
      expected: "Highlights\nARR +11%\nFirefly\na\nb\n\nx = 1"
  - id: TC-U-2807
    scenario: Excerpt folds white space and cuts at 160 code points
    given: text "  Line one\n\nLine   two  " and a 200-character Thai text
    when: noteExcerpt(text)
    then: "Line one Line two"; the Thai excerpt has 160 code points and no broken surrogate
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2808
    scenario: Title rules
    given: NoteInput with body emptyNoteDoc
    when: parsed with each title
    then: trimmed and accepted, or refused at path title
    test_data:
      input: ["  Q3 call  ", "", "   ", "a\nb", 120 x "ก", 121 x "a"]
      expected: ["Q3 call", fail, fail, fail, ok, fail]
  - id: TC-U-2809
    scenario: Body text and size limits
    given: a doc whose text is 50,000 code points; one with 50,001; one under the text limit but 204,801 bytes of JSON (many link marks)
    when: NoteInput.safeParse
    then: ok; note_too_long at body; note_too_large at body
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2810
    scenario: Patch and pin shapes
    given: NotePatch {} , { title: 'x' }, { body }, { pinned: true }; NotePin { pinned: 'yes' }
    when: parsed
    then: the first three succeed, the fourth fails (unknown key pinned), NotePin fails at pinned
    test_data:
      input: as given
      expected: as given
```

**Notes** — Attribute shapes follow design.md Shapes. [T-004](#t-004--web-tiptap-editor-chunk-toolbar-and-link-popover)'s contract test may add an attribute the installed Tiptap writes; that change comes back to this file, and is never a `passthrough`.

### T-002 — Migration and notes API

```yaml
- title: Migration and notes API
- description: >
  Add supabase/migrations/<ts>_notes.sql (app.notes per design.md Data Model: checks,
  both indexes, composite FK with cascade, RLS on, no policy) and
  apps/api/src/db/schema/notes.ts (covered by schema.drift.test.ts). Add
  modules/notes (notes.routes.ts -> notes.service.ts -> notes.repository.ts, notes-lock.ts)
  serving every route of design.md API Contracts: GET /notes (q, stockId), GET
  /stocks/{stockId}/notes, GET /notes/{id}, POST /stocks/{stockId}/notes, PATCH /notes/{id}
  (write only when something differs), PUT /notes/{id}/pin (updated_at untouched), DELETE
  /notes/{id} ({ snapshot }), POST /notes/restore. Bodies are checked with the domain
  NoteInput / NotePatch / NotePin; body_text = noteText(body) is written with every body.
  Create and restore take the per-investor advisory lock and check both limits (409
  note_limit { scope, limit }). Search escapes %, _ and \. Register the routes in app.ts
  with OpenAPI schemas and bearerAuth. lib/logger.ts: add title, body and excerpt to
  SECRET_KEYS and redact the q query value in the logged url. Add src/modules/notes/ to
  the coverage config at 85 %.
- agent: software-engineer-backend
- depends_on: [T-001]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] `pnpm db:reset` applies the migration; the drift test passes; RLS is on with no policy.
- [ ] Every route answers as in design.md, including 404 for another investor's note or stock.
- [ ] An unchanged PATCH and every pin leave `updated_at` as it was.
- [ ] Limits hold under parallel creates (no 501st note on one stock).
- [ ] No title, body, excerpt or search text reaches a log line.
- [ ] Deleting a stock deletes its notes.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-A-2800
    scenario: Create, read and list a note
    given: investor A with stock ADBE
    when: POST /stocks/{ADBE}/notes { title: 'Q3 earnings call', body: docWithHeading }, then GET /notes/{id}, GET /stocks/{ADBE}/notes, GET /notes
    then: 201 Note with excerpt from body text, pinned false, createdAt = updatedAt; the same note in both lists with stock { ticker: 'ADBE', name, market: 'US' }; total 1
    test_data:
      input: title 'Q3 earnings call'
      expected: "201; items.length 1; total 1"
  - id: TC-A-2801
    scenario: List order is pinned, then last edit, then id
    given: notes n1 (oldest), n2, n3 (newest); n1 pinned
    when: GET /notes
    then: [n1, n3, n2]
    test_data:
      input: as given
      expected: ids in that order
  - id: TC-A-2802
    scenario: Search matches title, body text, ticker and name, case-insensitively, with wildcards escaped
    given: notes "Refinery margins" on PTT (body "GRM recovered"), "Q3 call" on ADBE (body "50% growth")
    when: GET /notes?q= each value
    then: matching ids
    test_data:
      input: ["refinery", "grm", "ptt", "adobe", "50%", "%", "_"]
      expected: [[ptt note], [ptt note], [ptt note], [adbe note], [adbe note], [adbe note], []]
  - id: TC-A-2803
    scenario: Stock filter and total
    given: 2 ADBE notes and 1 PTT note
    when: GET /notes?stockId={PTT}
    then: 1 item, total 3
    test_data:
      input: stockId PTT
      expected: "items 1, total 3"
  - id: TC-A-2804
    scenario: Validation errors
    given: stock ADBE
    when: POST with title '', with body containing an image node, with an extra key, and GET /notes?stockId=abc
    then: 400 validation_failed at title, at body.content.0.type, at the key; 400 at stockId
    test_data:
      input: as given
      expected: four 400 bodies with those paths
  - id: TC-A-2805
    scenario: Edit writes only on a change
    given: a note created at t0, clock at t1
    when: PATCH with the same title and body, then PATCH { title: 'New' }
    then: first answer has updatedAt = t0 and no row write; second has updatedAt t1 and the new title
    test_data:
      input: as given
      expected: "updatedAt t0, then t1"
  - id: TC-A-2806
    scenario: Pin does not count as an edit
    given: a note with createdAt = updatedAt
    when: PUT /notes/{id}/pin { pinned: true } twice, then { pinned: false }
    then: 200 { id, pinned } each time; updatedAt unchanged; GET shows pinned as last sent
    test_data:
      input: as given
      expected: updatedAt unchanged
  - id: TC-A-2807
    scenario: Delete and restore keep everything
    given: a pinned, edited note
    when: DELETE /notes/{id}, then POST /notes/restore { entry: snapshot }, then restore again
    then: 200 { snapshot }; 201 with the same id, title, body, pinned, createdAt, updatedAt; second restore 409 note_exists
    test_data:
      input: as given
      expected: "200, 201, 409"
  - id: TC-A-2808
    scenario: Restore after the stock is deleted
    given: a deleted note's snapshot, then the stock deleted
    when: POST /notes/restore
    then: 404 not_found
    test_data:
      input: as given
      expected: 404
  - id: TC-A-2809
    scenario: Privacy between investors
    given: investor A's stock and note, investor B
    when: B calls every route with A's ids, and GET /notes
    then: 404 not_found on each id route; B's list is empty
    test_data:
      input: as given
      expected: 404s and items []
  - id: TC-A-2810
    scenario: Limits under races
    given: a stock with 499 notes
    when: 5 POSTs in parallel
    then: exactly one 201, four 409 note_limit { scope: 'stock', limit: 500 }; an investor at 5,000 gets scope 'investor'
    test_data:
      input: as given
      expected: "1 x 201, 4 x 409"
  - id: TC-A-2811
    scenario: Stock delete cascades
    given: stock ADBE with 3 notes
    when: DELETE /stocks/{ADBE}
    then: GET /notes has none of them
    test_data:
      input: as given
      expected: items []
  - id: TC-A-2812
    scenario: Nothing private in the logs
    given: a captured log stream
    when: create, edit, search (q=SENTINEL_Q), delete and restore with title SENTINEL_T and body text SENTINEL_B
    then: no log line contains SENTINEL_T, SENTINEL_B or SENTINEL_Q; the url shows q=[redacted]
    test_data:
      input: sentinels
      expected: absent
  - id: TC-A-2813
    scenario: Database checks hold without the API
    given: SQL as the owner role
    when: insert a title of 121 characters, a title with a newline, body_text of 50,001 characters
    then: each fails its check constraint
    test_data:
      input: as given
      expected: check_violation x3
```

**Notes** — Timing tests (TC-A-2814: `GET /notes?q=` p95 under 150 ms with 5,000 notes of about 2,000 characters; TC-A-2815: POST and PATCH p95 under 500 ms) go in `notes.timing.test.ts`, run by the quiet timing pass. If TC-A-2814 misses, add the trigram index from design.md Risks before review.

### T-003 — Backup v11 with notes

```yaml
- title: Backup v11 with notes
- description: >
  In packages/domain/src/export.ts add BackupV11 (BackupV10 plus notes: { id, stockId,
  title, body (NoteDoc), text, pinned, createdAt, updatedAt }[]) and make Backup = V11. In
  modules/exports add listNotesForUser (inside the existing repeatable read, read only
  transaction; order stock id, then updated_at desc) and write formatVersion 11. CSV backup
  and stock CSV export unchanged.
- agent: software-engineer-backend
- depends_on: [T-001, T-002]
- status: backlog
- size: S
```

#### Acceptance criteria

- [ ] `GET /exports/backup.json` validates against `BackupV11` and carries every note without a
      user id ([FR-019](requirements.md#fr-019)).
- [ ] The CSV backup and the stock CSV are byte-identical to before for the same data.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2811
    scenario: BackupV11 schema
    given: a V10 backup plus notes [one note]
    when: BackupV11.safeParse
    then: success; a note with a userId key fails at notes.0.userId; formatVersion 10 fails
    test_data:
      input: as given
      expected: as given
  - id: TC-A-2816
    scenario: Backup carries notes
    given: investor A with 2 notes on ADBE (one pinned) and investor B with 1 note
    when: A GETs /exports/backup.json
    then: formatVersion 11; notes has A's 2 notes only, with text = noteText(body), in the documented order
    test_data:
      input: as given
      expected: "notes.length 2"
  - id: TC-A-2817
    scenario: CSV unchanged
    given: the same data
    when: GET /exports/backup.csv
    then: equal to the pre-slice snapshot for the same stocks
    test_data:
      input: as given
      expected: equal
```

**Notes** — Waits for Financials T-005 (`BackupV10`); see the Summary.

### T-004 — Web: Tiptap editor chunk, toolbar and link popover

```yaml
- title: Web: Tiptap editor chunk, toolbar and link popover
- description: >
  Install @tiptap/react, @tiptap/pm, @tiptap/starter-kit and @tiptap/extensions at the
  latest 3.x, exact versions (check the docs through Context7 first). Add shadcn toggle (fix
  the cn import). In features/notes/editor/: note-editor.tsx (default export, configured as
  design.md NoteEditor: StarterKit with heading levels [2, 3], underline off, link
  openOnClick false, autolink, defaultProtocol https, isAllowedUri isAllowedHref, rel and
  target attributes; Placeholder), editor-toolbar.tsx (role toolbar "Formatting", roving
  tab index, Toggle with aria-pressed, Tooltip with shortcut, undo/redo disabled at the
  history ends), link-popover.tsx, load-editor.ts (the single dynamic import, loadNoteEditor,
  reloadEditor) and an editor boundary (alert + Try again). Props: value NoteDoc,
  onChange(doc), labelledBy, describedBy, invalid. Fence: oxlint no-restricted-imports and a
  fence test so @tiptap/* is imported only under features/notes/editor/. Add the jsdom shims
  ProseMirror needs to src/test/setup.ts with a proof test. Contract test: the editor's
  schema node, mark and attribute names equal NOTE_NODES / NOTE_MARKS and the doc it
  produces passes NoteDoc. Texts in the notes catalogue (en, th). Per ux-design.md "Note
  form and editor".
- agent: react-vite-developer
- depends_on: [T-001]
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] Every button of [FR-002](requirements.md#fr-002) formats text and shows its pressed state.
- [ ] Pasting HTML with an image, a table, a coloured span and `<script>` keeps only allowed
      formatting and the text.
- [ ] A link with a refused scheme cannot be saved from the popover; autolink ignores it.
- [ ] `@tiptap/*` is imported only under `features/notes/editor/`; a build puts it in one
      `note-editor-*` chunk and the entry chunk grows by at most 2 KB gzip.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2812
    scenario: Schema contract with the domain
    given: the configured extensions
    when: getSchema(extensions) is compared with NOTE_NODES / NOTE_MARKS, and editor.getJSON() of a doc using every button passes NoteDoc
    then: same names (no underline, heading levels 2 and 3 only); NoteDoc success
    test_data:
      input: allNodesDoc built through commands
      expected: equal names, success
  - id: TC-U-2813
    scenario: Toolbar toggles and pressed state
    given: the editor with text "ARR" selected
    when: click Bold, then Heading 2
    then: onChange doc has a bold mark then a level-2 heading; Bold and Heading 2 have aria-pressed true
    test_data:
      input: "ARR"
      expected: aria-pressed true on both
  - id: TC-U-2814
    scenario: Paste is cleaned by the schema
    given: an empty editor
    when: paste HTML '<p>Hi <span style="color:red">red</span></p><img src="x"><table><tr><td>cell</td></tr></table><script>x()</script><u>u</u>'
    then: the doc has paragraphs "Hi red", "cell" and "u" without marks other than allowed; no image, table or script node
    test_data:
      input: as given
      expected: NoteDoc success, noteText contains "Hi red" and "cell"
  - id: TC-U-2815
    scenario: Link popover refuses a bad scheme
    given: text selected, popover open
    when: type "javascript:alert(1)" and Save link; then "ir.adobe.com" and Save link
    then: hint in error style and no link mark; then a link mark with href https://ir.adobe.com
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2816
    scenario: Toolbar keyboard (roving focus, no trap)
    given: focus on the title
    when: Tab, ArrowRight x2, End, Tab, Tab (in a paragraph)
    then: first toolbar button, third button, last button, editor, then leaves the editor
    test_data:
      input: as given
      expected: focus order as given
  - id: TC-U-2817
    scenario: Chunk failure shows Try again
    given: loadNoteEditor mocked to reject once
    when: the editor boundary renders, then Try again is clicked
    then: alert "The editor could not be loaded." with Try again; the second load renders the editor
    test_data:
      input: reject once
      expected: editor rendered
  - id: TC-U-2818
    scenario: Import fence
    given: the web sources
    when: the fence test scans imports
    then: '@tiptap/' appears only under src/features/notes/editor/
    test_data:
      input: src tree
      expected: no other importer
```

**Notes** — Thai input: check the editor with an IME composition (no double characters); ProseMirror handles composition, but the toolbar must not steal focus mid-composition.

### T-005 — Web: Notes section and note sheet on the stock page

```yaml
- title: Web: Notes section and note sheet on the stock page
- description: >
  Per ux-design.md "Notes section", "Note sheet", "Note view", "Note form" and "Dialogs".
  Stock detail loader: notes = api.get('/stocks/:id/notes') unawaited and noteReads
  (api-bound get). Detail action routes add-note, edit-note, pin-note, delete-note and
  restore-note to changeNote (note-actions.ts). In features/notes/: NotesSection (Suspense +
  Await keyed per read, skeleton, load error with Retry, empty state, count, View all in
  Notes), NotesPanel (sheet, fetchers, delete dialog, 5000 ms Undo toast, focus requests,
  aria-live, onCount), NoteSheet (read, edit, new, loading, missing), NoteView with
  renderNote (no dangerouslySetInnerHTML; links re-checked with isAllowedHref, target
  _blank, rel noopener noreferrer nofollow), NoteForm (title, lazy editor, NoteInput /
  NotePatch validation, patchBody, keep text on failure), use-unsaved-guard.ts (useBlocker +
  beforeunload) and DiscardChangesDialog. Place the section in the Overview main column under
  Relations (below lg: after Relations, before Thesis). DeleteStockDialog gains noteCount.
  Catalogue notes (en, th) and the stocks delete sentence.
- agent: react-vite-developer
- depends_on: [T-001, T-002, T-004]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] A note can be added, read, edited, pinned, deleted and restored with Undo from the stock
      page ([FR-004](requirements.md#fr-004)-[FR-006](requirements.md#fr-006),
      [FR-012](requirements.md#fr-012)-[FR-016](requirements.md#fr-016)).
- [ ] A notes read failure leaves every other section working, with Retry
      ([FR-017](requirements.md#fr-017)).
- [ ] Leaving a dirty form by any route asks first ([FR-013](requirements.md#fr-013)).
- [ ] Reading a note does not load the editor chunk.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2819
    scenario: Section lists notes in order with count
    given: StubApi GET /stocks/s1/notes -> [pinned "Q3 earnings call" edited, "Valuation notes"]
    when: render /stocks/s1
    then: Notes h2 with count 2; rows in that order; first row named "Q3 earnings call, pinned" and shows "Edited 8 Dec 2026"
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2820
    scenario: Empty and error states
    given: GET /stocks/s1/notes -> [] ; then -> 500 then []
    when: render; click Retry
    then: "No notes yet" with one Add action; alert with Retry, then the empty state; Classification still rendered
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2821
    scenario: Add a note
    given: an empty section, editor loaded
    when: Add the first note, type title "Valuation notes" and body "FCF yield 4.1%", Save
    then: POST /stocks/s1/notes with { title, body } passing NoteDoc; toast "Note saved"; sheet shows read view; list re-read has the row
    test_data:
      input: as given
      expected: one POST
  - id: TC-U-2822
    scenario: Title problem keeps the body
    given: the new-note form with body text
    when: Save with an empty title
    then: no request; "Enter a title" under the title; focus on the title; body text kept
    test_data:
      input: title ""
      expected: no POST
  - id: TC-U-2823
    scenario: Save failure keeps what was typed
    given: POST answers 409 note_limit { scope: 'stock', limit: 500 }, then a network error
    when: Save twice
    then: alert "This stock already has 500 notes."; then the generic network message; title and body unchanged
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2824
    scenario: Read view renders safely and without the editor chunk
    given: a note whose body has a link https://ir.adobe.com and text "<img src=x onerror=alert(1)>"
    when: open the row
    then: the text is shown literally; the link has target _blank and rel "noopener noreferrer nofollow"; loadNoteEditor not called
    test_data:
      input: as given
      expected: "no img element; load count 0"
  - id: TC-U-2825
    scenario: Edit sends only changes; no change sends nothing
    given: an open note
    when: Edit, Save without changes; Edit, change title, Save
    then: toast "No changes to save" and no request; then PATCH { title } only
    test_data:
      input: as given
      expected: one PATCH with only title
  - id: TC-U-2826
    scenario: Pin keeps the date
    given: an open unpinned note
    when: click Pin
    then: PUT /notes/n1/pin { pinned: true }; button aria-pressed true; focus stays on it; toast "Note pinned"
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2827
    scenario: Delete with Undo and focus
    given: three notes, the middle one open
    when: More, Delete, confirm; then Undo within 5 s
    then: DELETE, sheet closes, focus on the next row, toast with Undo; Undo submits restore-note with the snapshot and focus goes to the restored row
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2828
    scenario: Unsaved guard
    given: the edit form with a changed title
    when: press Esc on the sheet; choose Keep editing; click the sidebar Stocks link; choose Discard
    then: Discard changes dialog each time; first keeps the form; second navigates to /stocks
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2829
    scenario: Delete stock names the notes
    given: a stock with 3 notes loaded
    when: open Delete stock
    then: the dialog says "This also deletes its 3 notes."
    test_data:
      input: as given
      expected: as given
```

**Notes** — Keep the form state in `NotesPanel`, not the section: the section remounts on every re-read (`Await` keyed per read), as the thesis and relations sections do.

### T-006 — Web: Notes page and sidebar entry

```yaml
- title: Web: Notes page and sidebar entry
- description: >
  Per ux-design.md "Notes page" and "Sidebar" and design.md Web: notesRoutes(api) with
  /notes (loader GET /notes with q and stock from the address; action changeNote without
  add-note) and the child /notes/:noteId (loader GET /notes/:id; 404 returns { missing: true }),
  shouldRevalidate per design.md (no list re-read when only the note changes), crumb with
  the note title. notes-model.ts: readNotesView, notesSearch (q and stock, replace, bad stock
  dropped with a note). NotesPage: toolbar (search written after 250 ms, stock Select with
  counts, live result line), NoteList (nav "Notes", Links keeping the query,
  aria-current, scroll into view), NoteDetail (h2 focused after a pick, stock link, dates,
  actions, "Not in the current results"), all states, phone layout below md with "All notes".
  Reuse NoteView, NoteForm, the delete dialog, Undo and the unsaved guard (a pick of another
  note also asks). Sidebar: Notes entry after Lists (NotebookTextIcon, common:nav.notes).
  The Notes section's "View all in Notes" and the sheet's "Open in Notes" point here.
- agent: react-vite-developer
- depends_on: [T-005]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] [FR-007](requirements.md#fr-007)-[FR-011](requirements.md#fr-011) hold on `/notes` and
      `/notes/:noteId`, from 360 px up.
- [ ] Picking a note sends only `GET /notes/:id`; changing `q` or `stock` sends only `GET /notes`.
- [ ] Edit, pin, delete and Undo work from the detail pane with the focus rules of ux-design.md.

#### Test cases (TDD contract)

```yaml
unit:
  - id: TC-U-2830
    scenario: Address read and write
    given: readNotesView / notesSearch
    when: read "?q=%20grm%20&stock=s2", "?stock=abc", "?stock=s1&stock=s2"; write { q: '' } on "?q=x&stock=s1"
    then: { q: 'grm', stock: 's2' }; stock null with one note; first stock wins; "stock=s1"
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2831
    scenario: List and pick
    given: StubApi GET /notes -> 3 summaries, GET /notes/n2 -> note
    when: render /notes, click the second item
    then: address /notes/n2; item has aria-current page; detail h2 "Refinery margins" focused; no second GET /notes
    test_data:
      input: as given
      expected: one GET /notes, one GET /notes/n2
  - id: TC-U-2832
    scenario: Search writes after a pause and keeps the open note
    given: /notes/n1 open
    when: type "grm" quickly
    then: one address write ?q=grm after 250 ms; one GET /notes?q=grm; path still /notes/n1; "Not in the current results" when n1 is not returned
    test_data:
      input: "grm"
      expected: one request
  - id: TC-U-2833
    scenario: Stock filter and result line
    given: 12 notes, 3 on PTT
    when: pick PTT in the Stock select
    then: GET /notes?stockId=s-ptt; result line "3 of 12 notes match"; select options "All stocks" then "PTT · PTT PCL (3)"
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2834
    scenario: Empty, no results, not found, no note chosen
    given: GET /notes -> { items: [], total: 0 }; then total 4 with q no match; then /notes/x -> 404; then /notes with items
    when: render each
    then: "No notes yet" with Go to stocks; "No notes match" with Clear; "This note does not exist or was deleted." beside the list; "Pick a note to read it."
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2835
    scenario: Phone layout
    given: matchMedia mediaAt(360)
    when: render /notes?q=grm, pick a note, click All notes
    then: only the list; then only the detail with h1 = note title; back to /notes?q=grm
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2836
    scenario: Picking another note with unsaved edits asks
    given: /notes/n1 in edit with a change
    when: click item n2; Keep editing; click n2; Discard
    then: dialog; still /notes/n1 in edit; then /notes/n2 in read view
    test_data:
      input: as given
      expected: as given
  - id: TC-U-2837
    scenario: Sidebar entry
    given: the app layout
    when: at /notes/n1?q=x
    then: Notes entry after Lists with aria-current page
    test_data:
      input: as given
      expected: as given
```

**Notes** — Add `features/notes/` to `e2e/quick-map.json` (`nt-*`) in T-008. Keep the list's `Link`s carrying the query (`notesSearch`), since `NavLink` would drop it.

### T-007 — Design test cases — Stock Notes

```yaml
- title: Design test cases — Stock Notes
- description: >
  Using the software-tester-design skill, produce structured TC-xxx test cases for every
  FR and NFR of requirements.md at all levels: domain unit boundaries (NoteDoc, limits,
  links), API (happy, errors, auth, privacy, races, logs, timing, backup), database (checks,
  RLS, Data API refusal, migration on populated data), web component (section, sheet, form,
  editor, Notes page, guard, states, Thai), and E2E (flows, keyboard, axe on NT_STATES x
  light, dark, Thai light, Thai dark, 360 px, network requests per action, chunk loads,
  XSS through paste and links, perf on 5,000 notes). Run Steps 0-4. Ids TC-U/A/C/E-28xx
  (from 2840 for the cases not already in this plan). Output
  docs/features/stock-notes/v1.0/test-cases.md.
- agent: software-tester-design
- depends_on: []
- status: backlog
- size: M
```

#### Acceptance criteria

- [ ] SUT definition documented
- [ ] TC-xxx cases cover happy path, boundaries, error paths, and business rules
- [ ] Each TC includes Level, Input, Expected Output, Preconditions, and Mock needed
- [ ] Every FR and NFR maps to at least one TC

**Notes** — Runs in parallel with engineering tasks; depends only on requirements and design.

### T-008 — Automate tests — Stock Notes

```yaml
- title: Automate tests — Stock Notes
- description: >
  Using the software-tester-automation skill, convert the TC-xxx cases of T-007 into
  runnable tests: domain notes.test.ts; API modules/notes/notes.{routes,cases,privacy,
  logging,supabase,atomicity}.test.ts and notes.timing.test.ts; scripts/notes-integration.test.ts
  (RLS, Data API refusal, migration on populated data); web features/notes/*-cases.test.tsx
  with cases-helpers.tsx and a notes-static test (no dangerouslySetInnerHTML, fence, build:
  note-editor chunk only, entry +2 KB gzip at most); E2E e2e/nt-{notes,page,editor,privacy,
  a11y,responsive,keyboard,perf}.spec.ts with e2e/lib/nt.ts (seedNtA, NT_STATES, apiAs
  helpers notes, addNote, patchNote, pinNote, deleteNote, restoreNote); nt-perf in
  FINAL_SPECS. Add the quick-map entry, pnpm test:report:nt (scripts/stock-notes-report.mjs),
  the CLAUDE.md notes, and test-report.md. Run the full Investhesis gate.
- agent: software-tester-automation
- depends_on: [T-001, T-002, T-003, T-004, T-005, T-006, T-007]
- status: backlog
- size: L
```

#### Acceptance criteria

- [ ] All TC-* from T-007 automated and passing (known findings pinned with `test.fail` and a
      finding id, listed in the report)
- [ ] Coverage: `src/modules/notes/` at or above 85 %; `src/features/` stays at or above 70 %;
      domain at or above 95 %
- [ ] Test report produced with pass/fail per TC-id (`docs/features/stock-notes/v1.0/test-report.md`)
- [ ] Full Investhesis gate green on HEAD

**Notes** — Report "T-008 done" with the full test report when all TCs pass.

## Status Legend

| Status | Changed By | Meaning |
|--------|-----------|---------|
| `backlog` | Orchestrator | Ready, waiting to be picked up |
| `doing` | Orchestrator / Agent | Agent actively working |
| `blocked` | Agent | Stuck, needs human intervention |
| `test` | Agent | Dev done, needs testing |
| `review` | Agent / Tester | Human must review before advancing |
| `done` | Human | Approved and complete |
