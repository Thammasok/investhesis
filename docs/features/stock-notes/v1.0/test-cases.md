---
version: 1.0
status: active
date: 2026-12-12
requires: dev-plan.md
---

# Test Cases: Stock Notes

Designed for T-007 and automated in T-008. Sources: [requirements.md](requirements.md) (FR-001..FR-020, NFR-001..NFR-006),
[design.md](design.md), [ux-design.md](ux-design.md) and [dev-plan.md](dev-plan.md). The cases `TC-U-2800..2812`
(domain, editor contract), `TC-A-2800..2817` (API, backup) and `TC-U-2812..2837` (web) are the TDD contracts inside the
dev plan (T-001..T-006): `TC-U-2800..2811` and `TC-A-2800..2817` (T-001..T-003), `TC-U-2812..2837` (T-004..T-006, editor and web). They are **not repeated here**; the first table of "Traceability" maps them. This file adds
`TC-U-2840..2860` (21), `TC-A-2840..2868` (29), `TC-C-2840..2896` (57) and `TC-E-2840..2879` (40), 147 cases. Every test title starts with its id; the same
number with another letter is another case. Priority: P1 smoke or a stated requirement, P2 regression, P3 edge.
`TC-A-2814` and `2815` (the two timing budgets of the plan) stay in the plan; the extra budgets are `TC-A-2864..2866`.

Note on ids: the plan numbers some web unit cases `TC-U-28xx` (2812..2837). This file keeps `TC-U` for pure functions and
domain rules, and `TC-C` for anything rendered in jsdom with `StubApi`, as the sibling slices do.

## Step 0: System under test

| Part | What it is | Boundary and oracle |
|---|---|---|
| Domain | `packages/domain/src/notes.ts` (`NoteDoc`, `isAllowedHref`, `noteText`, `noteExcerpt`, `NOTE_LIMITS`, `NoteInput`, `NotePatch`, `NotePin`), `BackupV11` in `export.ts`, messages | pure; Vitest; no I/O |
| Database | `app.notes`, two indexes, composite FK with cascade, RLS on and no policy, migration `*_notes.sql` | SQL as the owner role; `scripts/notes-integration.test.ts`; drift test |
| API | `modules/notes` (9 routes), `modules/exports` (`BackupV11`), `lib/logger.ts` (secret keys, `q` redaction), OpenAPI | `buildTestApp` on the real database, `appFor(other)`; supabase-mode tokens for auth cases |
| Editor | `features/notes/editor/` (Tiptap chunk, toolbar, link popover, loader, boundary) | jsdom with the ProseMirror shims (T-004); `loadNoteEditor` mocked to count or fail |
| Stock page | `NotesSection`, `NotesPanel`, `NoteSheet`, `NoteView`, `NoteForm`, guard, dialogs, `changeNote`, Delete stock count | `renderApp(path, StubApi)`; `makeStock`, `makeNote` |
| Notes page | `/notes`, `/notes/:noteId`, `notes-model.ts`, `NoteList`, `NoteDetail`, sidebar entry, `shouldRevalidate` | same; `mediaAt(width)` for phone |
| Catalogue | `notes` namespace and the `stocks` sentence (en, th), literal scan | Vitest |
| Whole app | the same through a browser, API and database | Playwright, Chromium, supabase-mode pair, `apiAs` to seed and read back |

Out of the SUT: Tiptap and ProseMirror internals (only the contract with `NoteDoc` and our configuration is tested), Radix
Sheet, Dialog and Popover internals, the thesis log and relations sections (their own slices stay green), the CSV import and
export of stocks (checked only for "unchanged"), the Financials tab.

**Inputs:** a note body (`NoteDoc`), a title, `q`, `stockId`, a pin flag, the address (`/notes/:id?q=&stock=`, `?tab=`),
pasted HTML, link addresses, keyboard and pointer events. **Outputs:** the rows and the shown text, requests sent, focus,
announcements, toasts, files (backup), log lines. **Invariants:** a stored body always passes `NoteDoc`; `body_text` equals
`noteText(body)`; `updated_at` moves only when title or body changes; no title, body, excerpt or search text reaches a log
line or the address (except `q` on `/notes`); an investor reads only their own rows; a note is never rendered as HTML.

## Step 1: Business flow

1. **Write** (UC-001): stock page, Overview, Add note, title and formatted body, Save, read view, row appears.
2. **Read** (UC-002): row, sheet read view, Open in Notes.
3. **Browse** (UC-003): sidebar Notes, list left, note right, search, stock filter, reload on the same note, phone list then detail.
4. **Keep current** (UC-004): edit, pin, delete, Undo (5 s); guard on every way out of a dirty form.
5. **Keep a copy** (UC-005): JSON backup carries notes.
6. Exceptions: notes read fails (other sections work), save fails (text kept), note or stock deleted elsewhere, limits (500 per
   stock, 5,000 per investor), editor chunk fails, session ended, hostile paste.

### Decision table: where a pasted or stored element goes (oracle for `TC-U-2840`, `TC-C-2874`, `TC-E-2860`)

| Element | In the editor (paste) | In a stored body (API) | Rendered |
|---|---|---|---|
| paragraph, h2, h3, bold, italic, strike, inline code, code block, quote, lists, rule, hard break | kept | accepted | as element |
| h1, h4..h6 | not in the schema: text kept (as paragraph or the nearest allowed block, pin the built result) | 400 `body...` | n/a |
| underline, colour, font, `style`, `class`, `id`, `data-*` | dropped, text kept | 400 (unknown mark or key) | n/a |
| image, table, iframe, svg, video, input, form | dropped, text kept (image alone: nothing) | 400 | n/a |
| `<script>`, `<style>` | dropped with content or as text, never executed (pin the built result) | 400 | n/a |
| link `http`, `https`, `mailto` | kept as link mark | accepted | anchor, `target=_blank`, `rel="noopener noreferrer nofollow"` |
| link `javascript:`, `data:`, `ftp:`, relative, `//host` | link dropped, text kept | 400 at `...attrs.href` | n/a (a stored bad link renders as text) |

### State transition of the note form (oracle for `TC-C-2854..2867`)

| From | Event | To | Effect |
|---|---|---|---|
| closed | Add note | new (dirty = false) | sheet opens in the form; editor chunk loads |
| new, clean | Cancel or Esc | closed | no question |
| new or edit, dirty | Cancel, Esc, X, overlay, sidebar link, Back, pick another note | asking | Discard changes dialog; Keep editing returns, Discard leaves |
| edit | Save, nothing changed | read | toast "No changes to save", no request |
| edit or new | Save, invalid | same | problem next to the field, focus on it, text kept |
| edit or new | Save, server failure | same | alert, text kept, Save usable again |
| edit or new | Save ok | read | toast "Note saved", list re-read |
| read | Edit | edit | form filled from the note |
| read | Delete, confirm | closed | toast with Undo 5 s |
| closed after delete | Undo within 5 s | read row restored | same id, dates, pin |

## Step 2: Field specification (boundaries)

| Field | Rule | Boundary values used |
|---|---|---|
| title | trimmed, 1-120 code points, no CR or LF | `""`, `"   "`, 1, 119, 120, 121, `"a\nb"`, `"a\rb"`, 120 x Thai with combining marks, 120 x astral emoji, 121 x emoji |
| body | `NoteDoc`, may be empty (one empty paragraph), at most 50,000 code points of `noteText`, at most 204,800 bytes of `JSON.stringify` | 0, 49,999, 50,000, 50,001; 204,800 and 204,801 bytes; depth 19, 20, 21 |
| heading level | 2 or 3 | 1, 2, 3, 4, `"2"`, missing |
| link href | `http`, `https`, `mailto`, case-insensitive scheme | see `TC-U-2844` |
| q | trimmed, 1-200 code points; `%`, `_`, `\` literal | 1, 200, 201, whitespace only |
| stockId | uuid | valid own, valid unknown, valid another investor's, `"abc"` |
| notes per stock / investor | 500 / 5,000 | 499, 500, 501; 4,999, 5,000 |
| excerpt | first 160 code points, white space folded | 159, 160, 161 |
| undo window | 5,000 ms | 4,999, 5,000 |
| search pause | 250 ms | 249, 250 |
| phone breakpoint | below 768 px one pane | 767, 768 |

## Step 3: Scenarios and test cases

Mocks: `TC-U` none; `TC-A` the real database through `buildTestApp`; `TC-C` `StubApi` (scripted per route, `"GET /notes"`,
`"GET /notes/:id"`, `"PUT /notes/:id/pin"`...), `loadNoteEditor` mocked only where a row says so, fake timers where a row names a
time; `TC-E` the real stack, `route.fulfill` or `route.abort` only where a row says so.

### Domain and pure web functions (`TC-U-2840..2860`)

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-U-2840 | every node and mark alone, with each optional attribute | one doc per case: `orderedList` with `attrs {start: 3, type: null}`, `bulletList` with no attrs, `codeBlock attrs {language: null}`, link with `target`, `rel`, `class: null`, code mark with bold, bold+italic+strike on one text, `horizontalRule` between lists, nested list in `listItem`, `blockquote` in `blockquote` | each parses and deep-equals its input; `orderedList.start` as a string, `codeBlock.language: 'js'`, link `class: 'x'` fail at the attribute path | FR-002, NFR-004 | P1 |
| TC-U-2841 | heading level boundaries | levels `1, 2, 3, 4, "2", null`, and missing `attrs` | only 2 and 3 pass; others fail at `content.0.attrs.level` (missing at `content.0.attrs`) | FR-002 | P1 |
| TC-U-2842 | structural emptiness | `{type:'doc', content: []}`; bulletList with `content: []`; `listItem` with `content: []`; text node `text: ""`; codeBlock holding a bold text; paragraph with no `content`; `emptyNoteDoc` | the first four and the fifth fail at their paths; the empty paragraph and `emptyNoteDoc` pass | FR-001 | P2 |
| TC-U-2843 | nesting depth by node mix | 19, 20, 21 levels of blockquote; 20 levels of list > listItem pairs; mixed quote and list reaching 21 | 19 and 20 pass; 21 fails "too deeply nested"; the rule counts every container level, whichever mix; a 5,000-level doc fails fast (no stack overflow, under 100 ms) | NFR-004 | P2 |
| TC-U-2844 | link address matrix | `"https://ir.adobe.com/a?b=1#c"`, `"HTTPS://X.TEST"`, `"mailto:"`, `"mailto:a@b.test?subject=x"`, `"java\tscript:alert(1)"`, `"java\nscript:x"`, `"\u0000https://x.test"`, `"https://x.test\u0000"`, `"https:/x.test"`, `"https:x"`, `""`, `"   "`, 5,000-character https URL, `"https://exämple.test"`, `"vbscript:x"`, `"blob:https://x.test/1"`, `"file:///etc/passwd"`, `"tel:+66"` | true for the https forms, `mailto:` forms (empty `mailto:` pinned as the built result); false for the control-character, empty, `vbscript`, `blob`, `file`, `tel` and malformed ones; no exception on any input | FR-003, NFR-004 | P1 |
| TC-U-2845 | title boundaries by code points | `NoteInput` with `emptyNoteDoc`; titles: `"x"`, 120 x `"😀"`, 121 x `"😀"`, 120 x `"ก่"` (240 UTF-16 units each pair counted per code point), `" \tQ3  "`, `"a b"`, `"a\u0085b"`, `"a\r"` | 1 ok; 120 emoji ok; 121 fails; combining pairs counted as 2 code points each (so 60 pairs ok, 61 fail); outer whitespace trimmed; `\r` and `\n` fail; U+2028 and U+0085 follow the database check (CR and LF only), so they pass (pinned: the domain and the CHECK agree) | FR-001 | P1 |
| TC-U-2846 | body text limit | docs whose `noteText` is 49,999, 50,000 and 50,001 code points built from: one paragraph; 2 paragraphs (the joining newline counts); astral characters; hard breaks; a code block | 49,999 and 50,000 ok; 50,001 `note_too_long` at `body`; astral counted once per character; the joiner newline counts toward the limit | FR-001 | P1 |
| TC-U-2847 | stored size limit | docs of exactly 204,800 and 204,801 bytes of `JSON.stringify` (many marks, text under 50,000), and 50,000 Thai characters (3 bytes each) | 204,800 ok; 204,801 `note_too_large`; 50,000 Thai characters are about 150 KB of text and pass; bytes, not characters, decide | FR-001 | P2 |
| TC-U-2848 | `noteText` matrix | nested bullet list in ordered list, blockquote with two paragraphs, code block of 3 lines, doc of only horizontal rules, empty paragraphs between text, marks and links (text only), hard break at the end, emoji, empty doc | blocks joined by `\n`, hard break as `\n`, rule as an empty line, code lines kept, marks and link addresses never in the text; empty doc gives `""`; stable on the allNodes fixture (snapshot) | FR-009, FR-019 | P2 |
| TC-U-2849 | `noteExcerpt` boundaries | texts of 159, 160, 161 code points; 161 emoji; `""`; `"\n \t"`; Thai with combining marks cut exactly at 160 | 159 and 160 unchanged; 161 cut to 160 with no broken surrogate; blank gives `""`; white space folded to single spaces and trimmed; no ellipsis added by the domain | FR-004, FR-007 | P2 |
| TC-U-2850 | `NoteInput` required keys and types | `{}`, `{title}`, `{body}`, `{title: 5, body}`, `{title, body: null}`, `{title, body: "<p>x</p>"}`, `{title, body, extra: 1}`, `{title, body, pinned: true}` | each fails at its path (`title`, `body`, `extra`, `pinned`); a string body (HTML) is refused at `body` | FR-001, NFR-004 | P1 |
| TC-U-2851 | `NotePatch` matrix | `{}`, `{title:'x'}`, `{body}`, `{title, body}`, `{title:''}`, `{title:'  '}`, `{body: emptyNoteDoc}`, `{title: undefined}`, `{id: 'x'}`, `{stockId: 's'}`, `{pinned: true}` | the first four and the `emptyNoteDoc` body pass, with the title trimmed; empty or blank title fails at `title`; `id`, `stockId`, `pinned` are unknown keys | FR-012, FR-014 | P1 |
| TC-U-2852 | `NotePin` | `{pinned:true}`, `{pinned:false}`, `{}`, `{pinned:1}`, `{pinned:'true'}`, `{pinned:null}`, `{pinned:true, x:1}` | the first two pass; the rest fail at `pinned` or `x` | FR-014 | P2 |
| TC-U-2853 | `BackupV11` extras | V10 plus `notes: []`; a note missing `text`; a note with `body` of a bad node; `notes` absent; `formatVersion: 11` with `notes` rows having `userId` or `body_text`; `Backup` type | empty array passes; missing `text`, bad `body`, absent `notes`, `userId`, `body_text` fail at the right path; the `Backup` alias parses a V11 and refuses V10 | FR-019 | P1 |
| TC-U-2854 | constants and purity | `NOTE_LIMITS`, `NOTE_NODES`, `NOTE_MARKS`; source scan of `notes.ts` | limits equal 120, 50,000, 204,800, 500, 5,000; nodes and marks exactly the FR-002 set (no `underline`, no `image`); imports only Zod and sibling files with `.ts` endings; no `enum`, `namespace`, parameter properties; domain coverage at or above 95 % | FR-001, FR-002 | P2 |
| TC-U-2855 | messages catalogue | every note issue message in `messages.ts` (`note_too_long`, `note_too_large`, title rules, nesting, href) | each is in the one map; the web `ruleOf` inverts each to a rule and parameters; `validationText` words each in English and Thai with no English left in Thai | FR-018, FR-020 | P2 |
| TC-U-2856 | `changeNote` result mapping | `note-actions.ts` with a scripted client per intent `add, edit, pin, delete, restore`; answers 400 (title path, body path with `note_too_long`, `note_too_large`), 404, 409 `note_limit` scope `stock` and `investor`, 409 `note_exists`, 500, 503, status 0 `network_error`, 401, an unknown intent | `{ ok:false, problem }` with the title problem, the body problem, the "no longer exists" text (404), the limit text by scope, the generic text for 5xx and network, `note_exists` treated as already restored; a 401 returns nothing (the client handles it); an unknown intent is a programmer error that throws; the API `detail` is never shown | FR-018 | P1 |
| TC-U-2857 | address reader and writer extras | `readNotesView` on `?q=%20grm%20&stock=S2` (upper-case id), `?q=` (empty), `?q=a&q=b`, `?stock=`, `?utm_source=x`, a 201-character `q`; `notesSearch` with `{q:'x'}` on `?stock=s1&utm=1`, with `{stock:null}`, with both empty | `q` trimmed (first wins); empty `q` is absent; stock ids compared as typed (unknown id gives the single note of `TC-U-2830`); unknown names ignored silently and kept on write; a 201-character `q` is cut to 200 code points; empty values are removed from the address; the writer never emits a path | FR-008, FR-009 | P2 |
| TC-U-2858 | the "Edited" rule and dates | `edited(createdAt, updatedAt)` and `formatInstantDay` with `2026-12-07T18:30:00Z` vs `2026-12-07T18:30:00Z` (equal), `+1 ms`, `+1 s`; the same instant in `Asia/Bangkok` and `UTC` | equal gives not edited and the created date; any later `updatedAt` is edited; the day shown follows the helper's built zone rule (a note saved 01:00 Bangkok on 8 Dec shows 8 Dec, not 7 Dec); Thai shows CE year and Thai month name | FR-004, FR-012 | P1 |
| TC-U-2859 | `renderNote` element mapping | the allNodes fixture, heading base level 3 | h2 becomes `h3`, h3 becomes `h4`; `ul`, `ol start`, `blockquote`, `pre > code` (no marks inside), `hr`, `strong`, `em`, `s`, `code`, `br`; no `dangerouslySetInnerHTML` prop anywhere in the tree; a link mark with a refused href renders as plain text; a 20-level doc renders; keys unique | FR-002, FR-003, NFR-004 | P1 |
| TC-U-2860 | dirty detection | `isDirty(saved, form)` with: identical; title with added trailing space; title changed and changed back; body with the same JSON but other key order; body with a trailing empty paragraph added; new note with nothing typed; new note with a title only | identical, trimmed-equal, same-JSON-other-order and untouched new note are clean; a real change is dirty; a title typed then removed is clean; an added empty paragraph is dirty (pinned) | FR-013 | P1 |

### Database and API (`TC-A-2840..2866`)

`buildTestApp(userId)`, `appFor(otherId)`, `seedStock`, `seedNote` (new helper in `apps/api/test/notes.ts`: `seedNote`, `seedManyNotes`,
`allNodesDoc`). Each file uses its own random user ids.

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-A-2840 | body round trip and `body_text` | POST with `allNodesDoc`, a Thai-only doc, a doc with 20-level nesting; GET `/notes/{id}`; SQL read of `body_text` | the body returned deep-equals the body sent (key order aside); `body_text` equals `noteText(body)`; Thai text intact | FR-001, FR-002, NFR-004 | P1 |
| TC-A-2841 | POST validation matrix | stock ADBE; titles `""`, `"   "`, 120, 121, `"a\nb"`; bodies with an `image` node, an `underline` mark, a `javascript:` link, depth 21, 50,001 characters, 204,801 bytes; extra key; `title` as a number; body as an HTML string; stock id `"abc"` in the path | 400 `validation_failed` with the path (`title`, `body.content.0.type`, `body.content.0.content.0.marks.0.attrs.href`, `body` with `note_too_long` or `note_too_large`, the extra key); 120 characters accepted; path id `"abc"` is 400; nothing written for any failure (row count unchanged) | FR-001, FR-002, FR-003, NFR-004 | P1 |
| TC-A-2842 | request shape errors | POST with no body, with `text/plain`, with invalid JSON, with a 2 MB body, with `null` | 400 or 413 as the framework answers, problem body with `requestId`, never 500, nothing written; body limit is above 200 KB + envelope and below the server limit (pinned) | NFR-004 | P2 |
| TC-A-2843 | PATCH matrix | existing note; `{title}`, `{body}`, `{title, body}`, `{}`, `{title:'  Q3  '}` equal to stored `Q3`, the same body with another key order, `{title:''}`, `{body: image}`, `{pinned:true}`, `{stockId}` | valid ones 200; trimmed-equal title and same-semantics body write nothing (`updatedAt` unchanged); `{}` is a no-op 200; invalid ones 400 and the stored note is unchanged; `pinned` and `stockId` are unknown keys 400; `body_text` recomputed when the body changes | FR-012 | P1 |
| TC-A-2844 | an edit reorders, a pin does not | notes n1 (oldest), n2, n3 unpinned, n4 pinned; PATCH n1 title; PUT pin n2 true then false | after the edit n1 is first among unpinned and n4 stays first; after the pin toggles `updatedAt` of n2 is unchanged and the order of the others is unchanged | FR-004, FR-012, FR-014 | P1 |
| TC-A-2845 | pin matrix | `{pinned:true}` twice, `{pinned:false}`, `{pinned:'yes'}`, `{}`, unknown id, another investor's id | 200 `{ id, pinned }` idempotent; 400 for the bad bodies; 404 for the unknown and the other's id; `updatedAt` and `body` unchanged every time | FR-014 | P1 |
| TC-A-2846 | delete and restore edge cases | DELETE twice; restore with a tampered snapshot (bad body, title 121, extra key, `pinned: 'x'`, missing id, `updatedAt` before `createdAt`); restore with `stock` key changed; restore of the id of a live note; restore of another investor's note id | second DELETE 404; tampered snapshots 400 with paths prefixed `entry.` (`updatedAt` before `createdAt` pinned as 400 or accepted per the built rule); the `stock` key is ignored; live id 409 `note_exists`; another investor's id collides on the primary key and answers 409 `note_exists` with no data of that note in the body | FR-015 | P1 |
| TC-A-2847 | restore keeps what delete returned | a note pinned and edited, with `createdAt` 2026-12-04 and `updatedAt` 2026-12-08; DELETE; restore the snapshot | 201 with the same id, title, body, pinned, `createdAt`, `updatedAt` to the millisecond; edited mark intact; back in lists in the same place | FR-015 | P1 |
| TC-A-2848 | limit boundaries | stock A with 499 notes then POST (500th ok), POST (501st); stock B with 1 note; investor with 4,999 across 20 stocks then POST, POST; delete one at the limit then POST | 500th and 5,000th succeed; the next gets 409 `note_limit` with `scope` `stock` (500) or `investor` (5,000) and `limit`; stock B is unaffected by A's limit; after a delete one more fits; stock scope is reported when both apply | FR-001 | P1 |
| TC-A-2849 | restore respects the limits | stock at 500 (snapshot of a deleted 501st kept aside); investor at 5,000 | restore answers 409 `note_limit` with the scope; at 499 it succeeds | FR-001, FR-015 | P2 |
| TC-A-2850 | races | 5 parallel creates at 499; 3 parallel restores of the same snapshot; create and restore in parallel at 499; PATCH and DELETE of the same note in parallel; two PATCHes with different titles | one 201 and the rest 409 `note_limit`; one 201 and two 409 `note_exists`; exactly one of create and restore wins at the limit; PATCH vs DELETE ends 200 then 404 or 404, never 500 and no row left half written; the last PATCH wins and the row is one of the two titles | FR-001, FR-012 | P1 |
| TC-A-2851 | atomicity with injected faults | repository seam throws after the insert in create, in restore, in PATCH after computing `body_text`; the advisory lock path | 500 problem body; no note row, no changed row; the next request works (lock released); no partial `body_text` | FR-001 | P2 |
| TC-A-2852 | list ordering and ties | notes with equal `updated_at` (same millisecond), pinned and unpinned, 2 investors; `GET /notes` and `GET /stocks/{id}/notes` | pinned first, then `updated_at` desc, then `id` desc, the same in both lists; another investor's notes absent; stable between calls | FR-004, FR-007 | P1 |
| TC-A-2853 | summary shape | one note with a 400-character body | `NoteSummary` has `id, stockId, stock {ticker, name, market}, title, excerpt, pinned, createdAt, updatedAt`; no `body`; excerpt at most 160 code points; ISO times; no `bodyText`, no `userId` | FR-004, FR-007 | P1 |
| TC-A-2854 | search matrix | notes in English, Thai ("กำไรสุทธิ"), accented, with `%`, `_`, `\` in text; q: `ARR`, `arr`, `ปี`, `กำไร`, `\`, `"` , `'`, `;--`, `%`, `_`, `50%`, a q of 200 and 201 characters, `"   "`, `"a%"` | case-insensitive matches on title, `body_text`, ticker and name; Thai substring matches; wildcards and backslash are literal (`%` matches only notes containing `%`); quotes and SQL text are data (no 500, no injection); 200 ok; 201 and blank are 400; `total` unchanged by `q` | FR-009, NFR-004 | P1 |
| TC-A-2855 | stock filter and its limits | `stockId` of an own stock with no notes, an unknown uuid, another investor's stock, `abc`; with and without `q` | own empty stock: items `[]`, `total` unchanged; unknown and another investor's stock: items `[]`, `total` own count (no 404, no leak); `abc` 400; `q` and `stockId` combine with AND | FR-009 | P1 |
| TC-A-2856 | the stock's list | `GET /stocks/{id}/notes` for a stock with 0, 1 and 500 notes; unknown stock; another investor's stock | `{ items }` in order; 0 gives `[]`; 500 gives all 500 in one response (no paging); 404 `not_found` for the last two | FR-004 | P1 |
| TC-A-2857 | authentication on every route | each of the 9 note routes and `backup.json` with no token, a malformed token, an expired token, a token for another audience, an anonymous token | 401 `unauthenticated` with `WWW-Authenticate: Bearer` and `requestId`; no data; a JWKS outage with no key is 503 `auth_unavailable`; OpenAPI declares `bearerAuth` on all 9 | NFR-003 | P1 |
| TC-A-2858 | privacy across investors | A's stock, notes and ids; B calls GET one, PATCH, PUT pin, DELETE, restore with A's snapshot, POST on A's stock, GET `/stocks/{A's}/notes`, `GET /notes?q=<A's title>`, `GET /notes?stockId=<A's>`, backup | every id route 404 `not_found` (same body as an unknown id); POST on A's stock 404; B's lists never contain A's rows and `total` is B's own; B's search finds nothing of A's; B's backup has none of A's notes; restore of A's snapshot into B's own stock creates B's copy with no link to A | NFR-003 | P1 |
| TC-A-2859 | nothing private in the logs, every path | log stream; sentinels `SENTINEL_T`, `SENTINEL_B`, `SENTINEL_Q`; run create, edit, search, delete, restore, and the failures: 400 (sentinel in the title field), 409 limit, 404, an injected 500 with the sentinel in the SQL parameters, a pg check violation | no line contains a sentinel in any field (`title`, `body`, `excerpt`, `text`, `err.detail`, `err.where`, `url`); `url` shows `q=[redacted]` (and `q=` empty stays redacted); request id present; the redaction applies to a non-notes route that takes `?q=` too | NFR-003 | P1 |
| TC-A-2860 | stored text is inert | POST with title `<script>alert(1)</script>` and body text `<img src=x onerror=alert(1)>`; GET | stored and returned verbatim as JSON strings; `content-type: application/json`; `x-content-type-options: nosniff`; `cache-control: no-store`; no HTML escaping or rewriting on write | NFR-004 | P1 |
| TC-A-2861 | database checks without the API | SQL as owner: title 120 / 121 / `""` / `E'a\nb'` / `E'a\rb'`; `body_text` 50,000 / 50,001; `body` of 204,800 / 204,801 bytes; `body` null; `title` null; stock of another user in the composite FK; duplicate `(id, user_id)`; defaults (`pinned` false, times set) | 120, 50,000 and 204,800 pass; the others fail with `check_violation` (23514), `not_null_violation` (23502), `foreign_key_violation` (23503) or `unique_violation` (23505) as named; defaults apply; `updated_at` is not touched by a trigger | FR-001, NFR-003 | P1 |
| TC-A-2862 | exposure, RLS and migration (`scripts/notes-integration.test.ts`) | local stack; the migration over a database holding stocks, lists, theses, financials, relations and notes-less data; the Data API with the anon and a user key | `app.notes` has RLS on and no policy; the Data API refuses read and write (no rows, error status); `authenticated` and `anon` hold no privilege; the migration leaves every other table's row counts unchanged; both indexes exist with the columns of design.md; migration timestamp sorts after `20261212000000_financials.sql`; `pnpm db:reset` applies cleanly twice (second run is a no-op for the notes file) | NFR-003 | P1 |
| TC-A-2863 | cascade and neighbours | stock with 3 notes and another stock with 2; delete the first stock; delete one note | the 3 notes are gone from every list and the backup; the other stock's notes remain; deleting a note leaves the stock; deleting a user's data (test `cleanup`) leaves no orphan note rows | FR-016 | P1 |
| TC-A-2864 | timing: list and one note (`notes.timing.test.ts`, quiet pass) | 5,000 notes of about 2,000 characters over 50 stocks | `GET /notes` p95 and `GET /notes/{id}` p95 are logged; budgets (derived from NFR-001's 1 s list and 300 ms open): list under 400 ms, one note under 100 ms | NFR-001 | P2 |
| TC-A-2865 | timing: stock filter and the stock's list | same data | `GET /notes?stockId=` p95 under 150 ms (derived from the 300 ms filter budget); `GET /stocks/{id}/notes` with 500 notes p95 under 200 ms | NFR-001 | P2 |
| TC-A-2866 | timing: search and write extremes | same data; `q` that matches nothing, matches about 5% of the notes, a Thai `q`, and `q` that matches every note (that one returns the whole list, so it has the 400 ms list budget); POST and PATCH at the 50,000-character and 200 KB bodies | `GET /notes?q=` p95 under 150 ms for each q except the match-all one (under 400 ms); POST and PATCH p95 under 500 ms even at the largest allowed body; the `EXPLAIN` of the unfiltered list uses `notes_user_order` | NFR-001 | P2 |
| TC-A-2867 | backup: ordering, size, snapshot | investor with notes on 3 stocks, equal times; one note of 200 KB; a note created while the export runs (as `exports.snapshot.test.ts`) | `notes` ordered by stock id then `updated_at` desc then id; each row has exactly `id, stockId, title, body, text, pinned, createdAt, updatedAt`; the 200 KB note is present whole; a note committed mid-export is absent (repeatable read); `formatVersion` 11; the file parses with `BackupV11`; no title or body in the logs | FR-019, NFR-003 | P1 |
| TC-A-2868 | backup with no notes, CSV and import unchanged | investor with stocks and no notes; the same data before the slice (snapshot files); a stock CSV with a `notes` column imported | `notes: []`; `backup.csv` and the stock CSV export are byte-equal to the snapshots (26 columns, no notes column); the import treats `notes` as an unknown column (warning as for any unknown name) and creates no note | FR-019 | P1 |

### Web component (`TC-C-2840..2890`)

`renderApp(path, stub)`, `makeStock`, `makeNote`, `makeNoteSummary` (new in `features/notes/cases-helpers.tsx`, with `ntA` =
dataset NT-A and `noteServer`, a stub that answers the note routes like the API). The editor is the real one unless a row says
`editor mocked`. jsdom has no layout: widths come from `mediaAt`. Timing rows use fake timers.

#### Notes section and sheet on the stock page

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2840 | row content and name | NT-A, `/stocks/s1`: pinned note edited, an unedited note, a note with an empty body, a note with a 400-character body | title, pin slot with sr-only "pinned", date (`Edited 8 Dec 2026` or the creation date), excerpt (two lines, no HTML), the row name is title + "pinned" + date and `aria-describedby` the excerpt; the empty-body row shows no excerpt line; the count badge reads 4 with sr-only "notes" | FR-004 | P1 |
| TC-C-2841 | order and re-read order | server returns pinned first; then a pin toggle makes a re-read return a new order | the section renders exactly the server's order (no local re-sort) and follows the new order after the re-read | FR-004 | P2 |
| TC-C-2842 | empty state | `GET /stocks/s1/notes` -> `[]` | "No notes yet", the stock named in the text, exactly one "Add the first note" (the header Add is hidden), count 0; Add opens the sheet in the new form | FR-006 | P1 |
| TC-C-2843 | loading state | the notes promise pending | skeleton with `aria-busy`; Classification, Value chains, Relations, Thesis all rendered; Add note present or disabled as built (pin); Delete stock names no note count while pending | FR-017 | P1 |
| TC-C-2844 | load failure | the notes promise rejects with 500 and with a network error; then Retry succeeds; then Retry fails again | `role="alert"` "Notes could not be loaded." with Retry, never `RouteError`; Retry revalidates once and shows the list; a second failure shows the alert again; all other sections stay; the section is not a tab stop trap | FR-017 | P1 |
| TC-C-2845 | placement | `mediaAt(1280)` and `mediaAt(768)` | at 1280 the Notes card is in the main column after Relations, with Lists and Thesis in the side column; at 768 the order is Classification, Value chains, Relations, Notes, Lists, Thesis; one Notes heading each time; on `?tab=transactions` the card is in the inactive Overview panel and still mounted | FR-004 | P1 |
| TC-C-2846 | open a note: sheet read view | click a row (`editor mocked`, load count 0) | sheet (right from `sm`) with the stock line, h2 title, created and edited dates, actions Edit, Pin, Open in Notes, More; body rendered by `NoteView`; focus inside the sheet; `GET /notes/n1` sent once; the editor chunk not loaded | FR-005, NFR-002 | P1 |
| TC-C-2847 | sheet loading and missing | `GET /notes/n1` pending, then 404 | while pending the header shows the row title and a three-line skeleton; on 404 "This note no longer exists." with Close, and the list re-reads once | FR-005, FR-018 | P2 |
| TC-C-2848 | Open in Notes link | open a note | the link `href` is `/notes/n1` and is a client link (no reload); following it with a clean form does not ask; the section's View all link is `/notes?stock=s1` | FR-005 | P1 |
| TC-C-2849 | sheet close and focus | open, press Esc, repeat with the X, repeat with the overlay | the sheet closes; focus returns to the row of the open note (found by `data-note-row` after a re-read) | NFR-005 | P1 |
| TC-C-2850 | note view renders every element | the allNodes fixture opened in the sheet | h3/h4 inside the sheet's h2, lists, quote, `pre > code`, rule, `strong`, `em`, `s`, inline `code`, link; a code block wider than the sheet scrolls itself (`overflow-x-auto`); empty body shows "No text in this note."; a 2,000-character unbroken word wraps (`break-words`) | FR-002, NFR-006 | P2 |

#### Safe rendering (NFR-004)

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2851 | hostile stored content shown as text | notes whose title is `<img src=x onerror=alert(1)>`, whose body has text `<script>window.__x=1</script>`, and a stored link mark with `javascript:alert(1)`, `data:text/html,x`, `/relative`, `//evil.test` | in the row, sheet, delete dialog, toast, `document.title` and breadcrumb the title is text; no `img`, `script`, `iframe` or `style` element exists inside the note; `window.__x` undefined; the bad links render as plain text, not `a`; no `onerror` attribute anywhere | NFR-004 | P1 |
| TC-C-2852 | good links | stored links `https://ir.adobe.com`, `mailto:ir@adobe.com`, `HTTP://X.TEST` | `a` with the exact href, `target="_blank"`, `rel="noopener noreferrer nofollow"`, sr-only "(opens in a new tab)"; clicking does not navigate the app | FR-003 | P1 |
| TC-C-2853 | static scan | sources of `src/features/notes/` | no `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `generateHTML`, `DOMParser`, markdown or sanitiser library; `@tiptap/*` imported by value only under `editor/` (fence, oxlint rule present in config); `note-editor.tsx` is the only default-export importer; no network call outside the api client | NFR-004, NFR-002 | P1 |

#### Add, save and the form

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2854 | add a note | empty section, real editor; Add, title `"  Valuation notes "`, body "FCF yield 4.1%", Save | one POST `/stocks/s1/notes` with exactly `{ title: 'Valuation notes', body }` (trimmed, no other keys, body passes `NoteDoc`); toast "Note saved"; the sheet shows the read view of the saved note; the list re-reads once and shows the row; at most one `GET /notes/:id` | FR-001 | P1 |
| TC-C-2855 | title field rules | the form: type 99, 100, 120 characters; paste 130 characters; paste text with a newline; Thai 100 characters with combining marks; Save with `""` and with `"   "` | counter hidden at 99, `100 / 120` from 100; input stops at 120 code points (a pasted 130 is cut); a pasted newline is flattened to a space or removed (pin); the counter counts code points; empty and blank: no request, "Enter a title" under the title, `aria-invalid`, `aria-describedby`, focus on the title, body kept; typing clears the problem | FR-001, FR-018 | P1 |
| TC-C-2856 | body size problems | body of 50,000 characters and of 50,001 (set through the editor commands); a body of about 205 KB of marks | 50,000 saves; 50,001 and the large body show the body problem under the editor (`aria-describedby` on the editable area), no request, focus in the editor, title kept | FR-001, FR-018 | P1 |
| TC-C-2857 | empty body | title only, no body text | saves `{ title, body: { type: 'doc', content: [{ type: 'paragraph' }] } }`; the read view says "No text in this note."; the list row has no excerpt | FR-001 | P2 |
| TC-C-2858 | server failures keep the text | Save answered by 400 (title path), 400 (body path), 404 (stock gone), 409 `note_limit` stock, 409 `note_limit` investor, 500, network error | each shows its message (title problem under the title, body problem under the editor, the rest in an `Alert` above the buttons; limit worded by scope with the number; 404 "This note or stock no longer exists."; generic for 500 and network); title and body unchanged; Save usable again; the API `detail` never shown | FR-018 | P1 |
| TC-C-2859 | double press and slow save | Save pressed twice quickly; the POST pending | one POST; Save is `aria-disabled` with a spinner (`motion-reduce:animate-none`); fields stay editable; on success one toast | FR-001 | P1 |
| TC-C-2860 | edit sends only changes | open note, Edit: (a) Save unchanged, (b) change the title, (c) change the body only, (d) change both, (e) title with a space added at the end, (f) title changed and changed back | (a), (e), (f) toast "No changes to save", no request, no Edited mark; (b) PATCH `{ title }`; (c) PATCH `{ body }`; (d) both; read view shows the new text and "Edited" when the answer's `updatedAt` is later than `createdAt`; an answer with the same `updatedAt` shows no Edited mark | FR-012 | P1 |
| TC-C-2861 | edit of a note that is gone | Save answers 404 | "This note or stock no longer exists." in an alert, text kept in the form, the list re-reads; Close works | FR-018 | P2 |
| TC-C-2862 | body round trip through the editor | a stored `allNodesDoc` and a Thai doc loaded into the editor with no user input | `editor.getJSON()` deep-equals the stored body (no attribute added or dropped), so an unchanged form is clean and sends nothing; if Tiptap adds an attribute the case fails and T-001's schema is updated | FR-012 | P1 |

#### Pin, delete, undo, guard, focus

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2863 | pin states and failure | unpinned note; press Pin; then a pin answered 500; then a pin while another is pending | `PUT /notes/n1/pin { pinned: true }`; `aria-pressed` true and the label becomes Unpin; toast "Note pinned"; no Edited mark and the date unchanged; a failed pin reverts the button and raises a toast; while pending the button is `aria-disabled`; focus stays on the button throughout | FR-014 | P1 |
| TC-C-2864 | delete dialog and Undo window | fake timers; open note, More, Delete note; Cancel; again, confirm | the dialog names the title; Cancel returns focus to More; confirm sends `DELETE /notes/n1`, closes the sheet and raises a toast with Undo; at 4,999 ms Undo restores (`restore-note` with exactly the snapshot DELETE returned); at 5,000 ms the toast is gone and Undo cannot be pressed; the restored row is in the list again with its pin and date | FR-015 | P1 |
| TC-C-2865 | delete failures | DELETE answers 404, 500, network | 404: treated as already gone with a neutral message and a re-read; 500 and network: message, note still shown, no Undo toast | FR-015, FR-018 | P2 |
| TC-C-2866 | focus after each action | stock page with 3 notes; save an edit; pin; delete the middle, the last, the only note; Undo; close the sheet | after save the open note's title; after pin the pin button; after delete the next row (else the previous, else the Notes h2); after Undo the restored row; after close the row; `aria-live` announces save, pin, delete, Undo | NFR-005, FR-015 | P1 |
| TC-C-2867 | unsaved guard on every exit | dirty edit form (changed title) and dirty new note: Esc, X, overlay click, Cancel, sidebar link, `router.navigate(-1)`, Open in Notes (not shown while editing), window `beforeunload` | each of the first six shows Discard changes; Keep editing leaves everything as it was; Discard leaves (navigates or closes); `beforeunload` sets `returnValue` while dirty; a clean form, a saved form and a form dirtied then restored never ask and never set `beforeunload`; no blocker remains after Discard or after Save | FR-013 | P1 |
| TC-C-2868 | Delete stock counts | stocks with 0, 1 and 3 notes; notes pending; notes failed; on each tab | 0: no sentence; 1: "This also deletes its 1 note."; 3: "...3 notes."; pending or failed: no note sentence; the sentence follows the thesis and relation sentences; the same on every tab (panels stay mounted) | FR-016 | P1 |
| TC-C-2869 | state survives a tab switch | open the sheet in edit with typed text, switch tab through the router, come back; delete a note then switch tab, press Undo | the sheet, form text and focus are kept (panels are mounted); Undo restores once and does not move focus into a hidden panel | FR-004, FR-015 | P2 |

#### Editor, toolbar, link popover, paste

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2870 | the 14 toolbar buttons | for each of H2, H3, Bold, Italic, Strike, Bullet, Numbered, Quote, Inline code, Code block, Link, Rule, Undo, Redo: select text or place the cursor and press it, then press again | the JSON shows the node or mark; the second press removes it (for toggles); `aria-pressed` follows `editor.isActive`; H2 then H3 moves the heading level (H2 off); Undo and Redo are disabled at the history ends; Rule inserts a rule; no button other than these 14 exists | FR-002 | P1 |
| TC-C-2871 | names, tooltips, shortcuts | hover and focus each button; platform Windows and Mac | `aria-label` and a tooltip with the name and shortcut ("Bold (Ctrl+B)", "Bold (⌘B)"); a tooltip shows on keyboard focus too; names in Thai under `renderInThai` | FR-002, FR-020 | P2 |
| TC-C-2872 | keyboard shortcuts in the editor | Ctrl or Cmd +B, +I, +Shift+S, +E, Alt+2, Alt+3, +Shift+7, +Shift+8, +K, +Z, +Shift+Z | each applies its format; Ctrl+K opens the link popover; Esc closes it and returns focus to the editor; Tab inside a list indents, Tab elsewhere leaves the editor (no trap) | FR-002, NFR-005 | P1 |
| TC-C-2873 | roving toolbar and attributes | focus into the toolbar; ArrowRight, ArrowLeft, Home, End; Shift+Tab | one tab stop; arrows wrap or stop as the pattern says (pin the built behaviour); Home and End reach the ends; `role="toolbar"` named "Formatting" with `aria-controls` the editor; the editable area has `role="textbox"`, `aria-multiline`, `aria-labelledby` the body label, `aria-describedby` the body problem when there is one | NFR-005 | P1 |
| TC-C-2874 | paste matrix | paste HTML rows of the decision table above: image only, table, `span style=color`, `font`, `u`, `h1`, `h4`, `iframe`, `svg`, `input`, `style` block, `script`, `a href=javascript:`, `a href=https`, nested lists, a list inside a quote, 60,000 plain characters, text with `\r\n`, a very deep nested `div` tree (1,000) | the built document contains only allowed nodes and marks and always passes `NoteDoc`; text of dropped elements is kept (image alone leaves nothing); `javascript:` links lose the link and keep the text; the https link is kept; 60,000 characters paste and then show the body problem; 1,000 nested `div` does not hang (under 1 s) or exceed depth (flattened) | FR-002, FR-003, NFR-004 | P1 |
| TC-C-2875 | autolink | type `https://ir.adobe.com `, `javascript:alert(1) `, `www.adobe.com `, `mailto:a@b.test `, `ftp://x.test ` | `https` and `mailto` become link marks; `javascript:` and `ftp:` do not; bare `www.` follows the configured `defaultProtocol` (https) | FR-003 | P2 |
| TC-C-2876 | link popover matrix | selection and Save link with: `ir.adobe.com`, `https://x.test`, `HTTP://X.TEST`, `mailto:a@b.test`, `javascript:alert(1)`, `data:text/html,x`, `ftp://x.test`, `""`, `"   "`, 2,000-character https; edit an existing link (prefilled); Remove link; cursor in a link with no selection; selection of several words and of a bold word | no-scheme gets `https://`; the five valid ones add a link mark with that exact href; the refused ones show the hint in the error style (`aria-describedby`) and no link mark; empty does nothing; edit changes the href only; Remove drops the mark and keeps the text; the link mark keeps other marks on the text; Esc closes and returns focus | FR-002, FR-003 | P1 |
| TC-C-2877 | editor loading and failure | `loadNoteEditor` mocked: pending, rejects once, rejects twice; Save pressed while it fails | skeleton toolbar and box while pending; failure shows the title field kept, an alert "The editor could not be loaded." and Try again; Try again imports again (fresh lazy); a second failure shows the alert again; Save with no editor loaded cannot send an empty body over the user's stored body (edit mode sends nothing) | FR-017, NFR-002 | P1 |
| TC-C-2878 | chunk loads | count `loadNoteEditor` across: open a note to read, open the Notes page and read, press Edit, cancel and Edit again, Add note | reading loads 0 times; the first form loads once; later forms reuse the module (no second load) | NFR-002 | P1 |
| TC-C-2879 | IME composition | dispatch `compositionstart`, interim updates, `compositionend` with Thai "สวัสดี" in the editor and in the title; press a toolbar button mid-composition | no doubled or lost characters; the toolbar button does not steal focus from the editable area during composition; the form is dirty only after the composition ends | NFR-005, FR-020 | P2 |

#### Notes page

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2880 | page and list content | `/notes` with NT-A (12 summaries across ADBE and PTT) | h1 "Notes", nav "Notes", items in the served order with title, pin, ticker and name, date, excerpt; result line "12 notes" (`aria-live="polite"`); skeleton of 6 rows while loading; failure shows an alert with Retry in place of the list; one `GET /notes` | FR-007, FR-017 | P1 |
| TC-C-2881 | revalidation matrix (requests per action) | `/notes/n1` open; actions: pick n2; type `q`; change the stock; clear; Pin; Save an edit; Delete; Retry after a failure; click the sidebar Notes link; open `/stocks/s1` Notes View all | pick: only `GET /notes/n2`; `q` or stock: only `GET /notes` (child not re-read, `/me` not re-read); pin, save, delete: the list and the open note re-read; Retry: both; no request ever carries note text in the URL except `q` | NFR-001, FR-009 | P1 |
| TC-C-2882 | search box timing | fake timers; type "grm" one key at a time every 50 ms; then pause 249 ms and 250 ms; paste a whitespace-only value; Clear button; `maxLength` 200 | no write before 250 ms after the last key; exactly one write at 250 ms; the write uses `replace` (history length unchanged); whitespace-only writes no `q`; Clear removes `q` and returns focus to the box; a spinner shows while the list re-reads; the result line announces the new count | FR-009, NFR-001 | P1 |
| TC-C-2883 | stock filter | NT-A; pick PTT; pick "All stocks"; `?stock=` of a stock with no notes | one `GET /notes?stockId=...`; result line "3 of 12 notes match"; options "All stocks" then stocks that have notes by ticker, each "PTT · PTT PCL (3)"; the filter is written with `replace`; a stock id with no notes is shown as a note and dropped (`TC-U-2830`) | FR-009 | P1 |
| TC-C-2884 | the open note survives a filter | `/notes/n1?q=` ; set `q` that n1 matches; then one that it does not; then a stock that excludes it; then Clear | n1 stays open in all cases; when it does not match the pane shows "Not in the current results" and the list shows the matches; after Clear the message is gone; picking another note keeps `q` and `stock` in the address (list links carry the query) | FR-009 | P1 |
| TC-C-2885 | detail pane | click item n2 | address `/notes/n2?...` (push); `aria-current="page"` on n2 only; h2 focused with `preventScroll`; stock link to `/stocks/s2`; dates and Edited mark; skeleton only inside the pane while loading (the list never blanks); the open item scrolled into view with `block: 'nearest'` | FR-007, NFR-005 | P1 |
| TC-C-2886 | states of the page | `total 0`; `total 4` with no match for `q=margin&stock=PTT`; `/notes/x` answered 404; `/notes` with items; Clear in no-results | "No notes yet" with the sentence about stock pages and Go to stocks linking `/stocks` (no Add action here); "No notes match “margin” for PTT." with Clear search and stock (`role="status"`), which removes both parameters and keeps focus on the box; not found shows "This note does not exist or was deleted." beside the list (`role="status"`, no `RouteError`); "Pick a note to read it." | FR-008, FR-010 | P1 |
| TC-C-2887 | edit, pin and delete from the pane | `/notes/n2` with neighbours | Edit swaps the pane to the form in place; Save returns to the read view with h2 focused; pin as the sheet; Delete confirms, toasts Undo, moves the address and focus to the neighbour (else `/notes` and the h1), keeping `q` and `stock`; Undo restores and focuses the restored item; with a single note the empty state shows | FR-012, FR-014, FR-015 | P1 |
| TC-C-2888 | unsaved guard on a pick | `/notes/n1` dirty; click n2, `router.navigate('/notes/n2')`, change `q` | picking n2 or navigating asks; Keep editing keeps `/notes/n1` and the form; Discard goes to n2 in read view; a change of `q` or stock while dirty asks too (pinned); clean never asks | FR-013 | P1 |
| TC-C-2889 | phone layout and breakpoint | `mediaAt(767)`, `mediaAt(768)`, `mediaAt(360)`: `/notes?q=grm`, pick a note, All notes, reload on `/notes/n1` | 767 and 360 show one pane (list at `/notes`, detail at `/notes/:id` with the title as h1 and breadcrumb `Notes › title`); the hidden list is not in the DOM (not only CSS); All notes returns to `/notes?q=grm`; 768 shows both panes; the address names the note throughout | FR-011, NFR-006 | P1 |
| TC-C-2890 | sidebar and breadcrumb | app layout at `/notes`, `/notes/n1?q=x`, `/stocks/s1`; Thai; phone sheet | Notes after Lists, `aria-current="page"` on `/notes` and below (query kept in the link target is not required), not on `/stocks/s1`; Thai label "บันทึก"; tapping on a phone closes the sidebar sheet; the crumb is `Notes` or `Notes › title`; the tab title is the note title on the detail route | FR-007 | P1 |

#### Cross-cutting (component level)

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-C-2891 | Thai in every screen | `renderInThai`: section filled, empty, error; sheet read, edit, new; toolbar and tooltips; link popover; delete, discard, delete-stock dialogs; Notes page filled, none chosen, no notes, no results, not found; result line; toasts | every text, `aria-label` and tooltip is Thai; `expectNoEnglish` passes with the note's own title and text exempt; plurals (`_other` only in Thai); dates in Thai with CE years; the note's own text is rendered as typed in both languages | FR-020 | P1 |
| TC-C-2892 | catalogue and literal scan | en and th `notes` modules and the `stocks` sentence; `literal-scan` | same key shape in both; every `_one` has an `_other`; the scan finds no literal in `features/notes/` (allowlist unchanged, ceiling 30); the typed keys compile (`types.fixture.ts`) | FR-020 | P1 |
| TC-C-2893 | language switch in place | edit form with typed title and body; switch to Thai and back | the form keeps text, cursor and dirty state; toolbar and tooltips re-word; no request except the settings save | FR-020 | P2 |
| TC-C-2894 | timing in jsdom (a `TIMING_FILES` file) | `/notes` with 5,000 summaries; the stock page with 500 | first paint of the list under 1 s and one render pass for a pick (logged, budget generous for jsdom); DOM size logged (finding if all 5,000 links are mounted, see G-3) | NFR-001 | P2 |
| TC-C-2895 | build and chunks (`notes-static`, runs `vite build`) | production build into a temp folder | the Tiptap and ProseMirror code is only in a `note-editor-*` chunk; the notes route chunks do not statically import it; the entry chunk is at most 2,048 B gzip above the pre-slice figure recorded in the test; the entry stays under the existing 135,000 B gzip budget of TC-C-1142 and the catalogue ceiling of 60 kB (see G-4); no outside URL in the chunks except the allow-listed ones | NFR-002 | P1 |
| TC-C-2896 | pinned dependency | `apps/web/package.json` | the four `@tiptap/*` packages are exact versions (no `^` or `~`) and share one version; `shadcn toggle` imports `@/lib/utils` | NFR-002 | P3 |

### End to end (`TC-E-2840..2884`)

Dataset NT-A through `seedNtA()`; every test signs in its own user (never the mock pair, so no `@serial`). Helpers in
`e2e/lib/nt.ts`: `openNote`, `noteRow`, `sheetOf`, `editorOf` (types into ProseMirror, `insertText` for long text), `tool(name)`,
`notesApi` (`notes`, `addNote`, `patchNote`, `pinNote`, `deleteNote`, `restoreNote`, `backupJson`), `NT_STATES`, `CHUNK_URL`.
After a click wait for the real signal (the address through `expect.poll`, `aria-pressed`, the dialog leaving the page).

| ID | Scenario | Preconditions and input | Expected output | Covers | P |
|---|---|---|---|---|---|
| TC-E-2840 | the whole story on the stock page | ADBE with no notes: Add the first note, title and formatted body, Save, read, Edit, Pin, Delete, Undo | each step reflected on screen and in `apiAs(...).notes()`; the row appears; Edited shows after the edit; pin moves the row first without changing dates; Undo brings back the same id | UC-001, UC-002, UC-004, FR-001, FR-004 | P1 |
| TC-E-2841 | rich text round trip | type through the toolbar and the shortcuts every format of FR-002, Save, reload, open; Edit and Save without a change | the read view shows h3, h4 (levels 2 and 3 inside the sheet), `ul`, `ol`, `blockquote`, `pre`, `hr`, bold, italic, strike, code and a link; the API body passes `NoteDoc`; Edit then Save says "No changes to save" and `updatedAt` is unchanged (no attribute drift) | FR-002, FR-012 | P1 |
| TC-E-2842 | section states | filled; empty user; `route.fulfill` 500 on `/notes` of the stock; delay then fulfil; Retry | order pinned first; "No notes yet" with one Add; the alert with Retry while Classification, Value chains, Relations, Lists, Thesis stay; skeleton while delayed; Retry loads the list | FR-004, FR-006, FR-017 | P1 |
| TC-E-2843 | sheet behaviour | open a row at 1280 and at 360 px; Esc; Open in Notes | right sheet at 1280, full-height bottom sheet at 360; Esc closes and focus returns to the row; Open in Notes lands on `/notes/<id>` with that note open | FR-005 | P1 |
| TC-E-2844 | title and empty-body cases | save a 120-character title; paste 130 into the title; empty title; title only | the title stops at 120; empty shows the problem and focus; a title-only note saves and reads "No text in this note." | FR-001 | P2 |
| TC-E-2845 | body size boundaries | `insertText` 50,000 and 50,001 characters into the editor | 50,000 saves (API shows it); 50,001 shows the body problem and sends no request | FR-001 | P2 |
| TC-E-2846 | limits | 500 notes seeded on ADBE through the API; then 4,999 across stocks by SQL; Add and Save | "This stock already has 500 notes." then "You already have 5,000 notes." in the alert; text kept; deleting one lets the next save succeed | FR-001, FR-018 | P2 |
| TC-E-2847 | failed save keeps the text | `route.abort` on POST, then unroute and Save again; slow POST (3 s) and a double click | alert and text kept; the retry creates exactly one note in the API; the double click creates one note | FR-018 | P1 |
| TC-E-2848 | note deleted elsewhere | open a note in edit, delete it through the API, Save | "This note or stock no longer exists." and the text stays; Close then shows the list without it | FR-018 | P2 |
| TC-E-2849 | unsaved guard in a browser | dirty form: Esc, sidebar link, browser Back, reload (`page.on('dialog')` for `beforeunload`), pick another note on `/notes`; Keep editing then Discard | the Discard changes dialog for the in-app exits, the browser's prompt for reload; Keep editing leaves the text; Discard leaves; a clean form exits without asking | FR-013 | P1 |
| TC-E-2850 | delete and Undo timing | delete, wait 3 s, Undo; delete again and wait past 5 s; Undo after a tab switch | the first Undo restores (API id, title, body, pin, `createdAt`, `updatedAt` equal to before); after 5 s the toast and Undo are gone; Undo after the switch still restores | FR-015 | P1 |
| TC-E-2851 | pin is not an edit | pin and unpin from the sheet and from `/notes` | `updatedAt` in the API is unchanged, no Edited mark appears, order follows pin state, survives reload | FR-014 | P1 |
| TC-E-2852 | Edited mark | create, edit the title, edit with no change | no mark after create; mark with the new date after the edit; none added by a no-change save | FR-012 | P2 |
| TC-E-2853 | delete stock | ADBE with 3 notes: More, Delete, read the dialog, Cancel, then confirm | "This also deletes its 3 notes." (after the thesis and relation sentences); Cancel returns focus to More; confirm removes the notes (API `/notes` has none of them) | FR-016 | P1 |
| TC-E-2854 | two panes | NT-I (60 notes): open `/notes`, pick items, Back, Forward, reload on a note; scroll the list then pick | the list shows pinned first then newest; a pick pushes `/notes/<id>`; Back returns to the previous note; reload shows the same note; the list scroll position is kept after a pick; the open item is in view | FR-007, FR-008 | P1 |
| TC-E-2855 | search | NT-A and NT-H (Thai): type a title word, a body word, a ticker, a stock name, upper and lower case, a Thai word, `%`, `_`; pause | one `GET /notes?q=` after the pause for each; the right notes shown; `%` and `_` match literally; the result line updates; the open note stays and shows the not-in-results line when excluded; Clear restores | FR-009 | P1 |
| TC-E-2856 | stock filter and combination | pick a stock, then add a search, then Clear | address `?stock=<id>&q=`; the result line "N of M notes match"; the select counts; Clear removes both and the list is full | FR-009, FR-010 | P1 |
| TC-E-2857 | address errors and sharing | `/notes/<random uuid>`, another investor's note id, `?stock=abc`, `?utm_source=x`; the same link in a second context of the same user | the not-found message beside the list for both ids (same text, no hint that the other note exists); the bad stock noted and dropped without rewriting the address; unknown names ignored; the shared link opens the same note | FR-008, NFR-003 | P1 |
| TC-E-2858 | network per action | `page.on('request')` after load on `/notes` | pick: one `GET /notes/:id`; search and stock: one `GET /notes`; pin and save: the write plus the re-reads only; no `/me` re-read on a query change; zero `/api/` requests on a tab switch of the stock page; no request carries note text outside `q` | NFR-001, NFR-003 | P1 |
| TC-E-2859 | editor chunk | watch script requests: read in the sheet and on `/notes`; first Edit; second Edit; `route.abort` on the chunk then Try again | no `note-editor` chunk and no Tiptap in the entry until Edit; the chunk loads once; the failure shows the alert with the title kept and Try again loads it after `unroute` | NFR-002 | P1 |
| TC-E-2860 | XSS through paste | paste HTML with `<script>`, `<img onerror>`, `<svg onload>`, `<iframe>`, `<style>`, `javascript:` link, table, colours; save, reload, view in sheet and on `/notes` | `page.on('dialog')` never fires; `window.__pwned` undefined; no `script`, `img`, `svg`, `iframe`, `style` inside the note; no request to another origin; the stored body passes `NoteDoc` and keeps the text | FR-002, FR-003, NFR-004 | P1 |
| TC-E-2861 | hostile data through the API | seed (NT-E) a note whose title is `<img src=x onerror=...>`, whose body text is `<script>`; a `javascript:` link is refused by the API (400) | the title is literal text in the section, sheet, `/notes` list, detail, breadcrumb, delete dialog and tab title; nothing runs | NFR-004 | P1 |
| TC-E-2862 | links in a real browser | a note with an https link and a mailto link; click the https link; add a link through the popover; try `javascript:` | the click opens a new tab (`popup` event) with `window.opener` null and `rel` as required; the app tab stays; the popover refuses `javascript:`; the saved link works | FR-003 | P1 |
| TC-E-2863 | privacy | users A and B; sentinel title, body and `q` (NT-F); B opens A's note URL; B searches A's words | B sees the not-found message and no row; the address, `localStorage`, `sessionStorage` and every `/api/` URL (except `q`) hold no note text; `zz-api-logs` and the dev server log (without `[vite]` lines) hold no sentinel; every request goes to the app's own origins | NFR-003 | P1 |
| TC-E-2864 | backup | NT-A: download the JSON backup from `/import-export`; parse | `formatVersion` 11; every note with `id, stockId, title, body, text, pinned, createdAt, updatedAt` and no user id; the CSV backup has the same headers as before | FR-019, UC-005 | P1 |
| TC-E-2865 | Thai and language switch | switch to Thai on the stock page and on `/notes`, with the editor open; type Thai through `Input.imeSetComposition` (CDP) | texts Thai, toolbar names and tooltips Thai; the typed text and dirty state kept; no doubled characters; the note's own text unchanged; the address unchanged; Thai search finds Thai notes | FR-020 | P1 |
| TC-E-2866 | axe, light | each state of `NT_STATES` (below), `stateTests` | no violation | NFR-005 | P1 |
| TC-E-2867 | axe, dark | same states | no violation | NFR-005 | P1 |
| TC-E-2868 | axe, Thai light | same states, language switched in place | no violation | NFR-005, FR-020 | P1 |
| TC-E-2869 | axe, Thai dark | same states | no violation | NFR-005, FR-020 | P1 |
| TC-E-2870 | measured contrast | light and dark: toggle on-state icon against the card (3:1), placeholder (4.5:1), pin icon, open item bar, not-in-results line, link and inline code in a note (4.5:1); `applyTheme` first | each at or above its ratio (axe's `color-contrast` is left out of the walkers by the owner's decision of 2026-12-07, so this measures it directly; a failing pair is a finding pinned with `test.fail`) | NFR-005 | P2 |
| TC-E-2871 | no sideways scroll | each `NT_STATES` entry at 360, 768 (sidebar open) and 1280 px, English and Thai; a title of 120 unbroken characters, a 2,000-character URL in a note, a wide code block | `scrollWidth <= clientWidth` for the page; the toolbar wraps; the code block scrolls inside itself; long words wrap; two panes at 768 and above, one below | NFR-006 | P1 |
| TC-E-2872 | keyboard only | `trackPointer`: stock page Add note, type, toolbar, editor, Cancel, Save; Notes page search, clear, select, items, detail actions; link popover with Esc | the order is title, toolbar (one stop, arrows, Home, End), editor, Cancel, Save; Tab leaves the editor; Enter opens an item and the h2 gets focus; after Save, delete and Undo focus lands as in the rules; the pointer never moved | NFR-005 | P1 |
| TC-E-2873 | announcements and names | accessibility snapshot of the section, list and detail; a pin, save, delete | rows are named title, "pinned", date; the open item has `aria-current`; the result line and the panel line change text with each action (`aria-live` polite); toasts appear | NFR-005 | P2 |
| TC-E-2874 | performance: list and open | NT-C (5,000 notes of about 2,000 characters, SQL seeded), 10 runs (`nt-perf`, `FINAL_SPECS`, alone with `--no-deps`) | p95 of "list shown" under 1 s; p95 of opening a note from the list under 300 ms; the figures logged | NFR-001 | P2 |
| TC-E-2875 | performance: search and filter | NT-C; 20 searches (stop typing to list updated), 20 stock changes, `GET /notes?q=` request durations | p95 search under 500 ms after the stop; p95 filter under 300 ms; API request p95 under 150 ms; the save of a note p95 under 500 ms | NFR-001 | P2 |
| TC-E-2876 | phone flow | 360 px: list, search, pick, detail (h1 is the title), All notes, reload on the detail, rotate across 768 | `q` and stock kept across Back; the reload shows the same note; crossing 768 keeps the address and the open note | FR-011, NFR-006 | P1 |
| TC-E-2877 | links between the pages | stock page: View all in Notes; the sheet's Open in Notes; sidebar Notes; sidebar active state | `/notes?stock=<id>` with the filter applied; `/notes/<id>` with that note open; Notes active on `/notes` and `/notes/<id>`; the crumb ends with the note title | FR-005, FR-007 | P1 |
| TC-E-2878 | resilience | `context.setOffline(true)` during a save, then online; a 401 on save | the offline save shows the network alert and keeps the text; the retry works once online; a 401 refreshes the token once and retries, or signs out through the app's path (pin the built behaviour) | FR-018 | P3 |
| TC-E-2879 | existing specs still pass | the `st-`, `sl-`, `tl-`, `sr-`, `fin-`, `dt-` specs and the sidebar and backup tests | green after the edits listed under "Existing tests that change" | all | P1 |

#### `NT_STATES` (axe, overflow, Thai; each state runs in light, dark, Thai light, Thai dark)

| State | How it is entered |
|---|---|
| section-filled | `/stocks/:id`, notes present |
| section-empty | a stock with no notes |
| section-error | `route.fulfill` 500 on the stock's notes |
| sheet-read | click a row |
| sheet-edit | sheet, Edit (modal) |
| sheet-new | Add note (modal) |
| link-popover | edit form, toolbar Link |
| discard-dialog | dirty form, Esc |
| delete-dialog | More, Delete |
| delete-stock-dialog | stock with notes, More, Delete stock |
| notes-open | `/notes/:id` |
| notes-none-chosen | `/notes` at 1280 |
| notes-no-notes | a user with no notes |
| notes-no-results | `?q=zzzz` |
| notes-not-found | `/notes/<random uuid>` |
| notes-editing | `/notes/:id`, Edit |
| notes-phone-list | `/notes` at 360 |
| notes-phone-detail | `/notes/:id` at 360 |

Writing states (`sheet-new`, `notes-editing` after a save, delete states) are marked `fresh: true`.

## Step 4: Test data

| Dataset | Content | Used by |
|---|---|---|
| NT-A | one investor; ADBE (US, "Adobe Inc.") with notes "Q3 earnings call" (pinned, edited 8 Dec 2026, created 4 Dec), "Competitive map vs Canva" (2 Dec), "Valuation notes" (20 Nov, body "FCF yield 4.1%"); PTT (TH, "PTT PCL") with "Refinery margins" (30 Nov, pinned, "GRM recovered"); KO with none; 12 notes in total across stocks for the list cases | most `TC-C`, `TC-E-2840..2858` |
| NT-B | an investor with one stock and no notes | empty states |
| NT-C | 5,000 notes of about 2,000 characters over 50 stocks, SQL seeded | `TC-A-2864..2866`, `TC-C-2894`, `TC-E-2874`, `2875` |
| NT-D | a stock with 499 notes; an investor with 4,999 | `TC-A-2848`, `2849`, `TC-E-2846` |
| NT-E | hostile text: titles and bodies with `<script>`, `<img onerror>`, `javascript:` and `data:` links (the API refuses the links; the text cases are stored) | `TC-A-2860`, `TC-C-2851`, `TC-E-2860`, `2861` |
| NT-F | two investors A and B, sentinels `SENTINEL_T`, `SENTINEL_B`, `SENTINEL_Q` | `TC-A-2858`, `2859`, `TC-E-2863` |
| NT-G | `allNodesDoc`: h2, h3, paragraph with bold, italic, strike, code and a link, bullet and ordered lists (nested), blockquote, code block, hard break, rule | domain, `TC-A-2840`, `TC-C-2850`, `2862`, `TC-E-2841` |
| NT-H | Thai notes: title "งบไตรมาสที่ 3", body with "กำไรสุทธิ" and tone and combining marks, 120-code-point titles | `TC-A-2854`, `TC-C-2855`, `2879`, `TC-E-2855`, `2865` |
| NT-I | 60 short notes for scrolling and order, equal `updated_at` for 5 of them | `TC-A-2852`, `TC-E-2854` |

## Boundaries (acceptance criterion of T-007)

Boundary values are set out in Step 2 and used by `TC-U-2841..2849`, `TC-A-2841`, `2848`, `2854`, `TC-C-2855`, `2856`,
`2864`, `2882`, `2889`. Equivalence classes: link scheme (allowed, refused, malformed), pasted element (allowed, dropped,
unsafe), note state (unpinned, pinned, edited, not edited), investor (owner, other, none), list size (0, 1, many, at the limit).

## Traceability

### Dev-plan cases (not repeated here)

| Case | Where | Covers |
|---|---|---|
| TC-U-2800..2810 | T-001 domain: nodes, attributes, links, depth, text, excerpt, title, limits, patch and pin | FR-001, FR-002, FR-003, NFR-004 |
| TC-U-2811 | T-003 `BackupV11` schema | FR-019 |
| TC-U-2812..2818 | T-004 editor: schema contract, toolbar, paste, link popover, keyboard, chunk failure, import fence | FR-002, FR-003, NFR-002, NFR-004, NFR-005 |
| TC-U-2819..2829 | T-005 section, states, add, title problem, save failure, safe read, edit, pin, delete, guard, delete stock | FR-001, FR-004..FR-006, FR-012..FR-018 |
| TC-U-2830..2837 | T-006 address, list and pick, search, stock filter, states, phone, guard on a pick, sidebar | FR-007..FR-011, FR-013 |
| TC-A-2800..2813 | T-002 create, order, search, filter, validation, edit, pin, delete, restore, privacy, limits, cascade, logs, database checks | FR-001, FR-004, FR-007, FR-009, FR-012, FR-014..FR-016, NFR-003 |
| TC-A-2814, 2815 | T-002 timing (search p95 150 ms; write p95 500 ms) | NFR-001 |
| TC-A-2816, 2817 | T-003 backup carries notes; CSV unchanged | FR-019 |

### Requirements to cases

| Requirement | Cases |
|---|---|
| FR-001 | TC-U-2845, 2846, 2847, 2850; TC-A-2840, 2841, 2848, 2861; TC-C-2854, 2855, 2856, 2857, 2859; TC-E-2840, 2844, 2845, 2846; plan TC-U-2808, 2809, TC-A-2800, 2804, 2810 |
| FR-002 | TC-U-2840, 2841, 2854, 2859; TC-A-2840, 2841; TC-C-2850, 2870, 2871, 2872, 2874; TC-E-2841, 2860; plan TC-U-2800, 2801, 2802, 2812, 2813, 2814 |
| FR-003 | TC-U-2844, 2859; TC-A-2841; TC-C-2852, 2874, 2875, 2876; TC-E-2860, 2862; plan TC-U-2803, 2804, 2815 |
| FR-004 | TC-U-2849, 2858; TC-A-2844, 2852, 2853, 2856; TC-C-2840, 2841, 2845, 2869; TC-E-2840, 2842; plan TC-A-2801, TC-U-2819 |
| FR-005 | TC-C-2846, 2847, 2848; TC-E-2843, 2877; plan TC-U-2824 |
| FR-006 | TC-C-2842; TC-E-2842; plan TC-U-2820 |
| FR-007 | TC-U-2849; TC-A-2852, 2853; TC-C-2880, 2885, 2890; TC-E-2854, 2877; plan TC-U-2831, 2837 |
| FR-008 | TC-U-2857; TC-C-2886; TC-E-2854, 2857; plan TC-U-2830, 2834 |
| FR-009 | TC-U-2848, 2857; TC-A-2854, 2855; TC-C-2881, 2882, 2883, 2884; TC-E-2855, 2856; plan TC-A-2802, 2803, TC-U-2832, 2833 |
| FR-010 | TC-C-2886; TC-E-2856; plan TC-U-2834 |
| FR-011 | TC-C-2889; TC-E-2876; plan TC-U-2835 |
| FR-012 | TC-U-2851, 2858; TC-A-2843, 2844; TC-C-2860, 2862, 2887; TC-E-2841, 2852; plan TC-A-2805, TC-U-2825 |
| FR-013 | TC-U-2860; TC-C-2867, 2888; TC-E-2849; plan TC-U-2828, 2836 |
| FR-014 | TC-U-2852, 2851; TC-A-2844, 2845; TC-C-2863, 2887; TC-E-2851; plan TC-A-2806, TC-U-2826 |
| FR-015 | TC-A-2846, 2847, 2849; TC-C-2864, 2865, 2866, 2869, 2887; TC-E-2850; plan TC-A-2807, 2808, TC-U-2827 |
| FR-016 | TC-A-2863; TC-C-2868; TC-E-2853; plan TC-A-2811, TC-U-2829 |
| FR-017 | TC-C-2843, 2844, 2877, 2880; TC-E-2842; plan TC-U-2820, 2817 |
| FR-018 | TC-U-2855, 2856; TC-C-2847, 2855, 2858, 2861, 2865; TC-E-2846, 2847, 2848, 2878; plan TC-U-2822, 2823 |
| FR-019 | TC-U-2853, 2848; TC-A-2867, 2868; TC-E-2864; plan TC-U-2811, TC-A-2816, 2817 |
| FR-020 | TC-U-2855; TC-C-2871, 2879, 2891, 2892, 2893; TC-E-2865, 2868, 2869 |
| NFR-001 | TC-A-2864, 2865, 2866; TC-C-2881, 2882, 2894; TC-E-2858, 2874, 2875; plan TC-A-2814, 2815 |
| NFR-002 | TC-C-2846, 2853, 2877, 2878, 2895, 2896; TC-E-2859; plan TC-U-2818 |
| NFR-003 | TC-A-2857, 2858, 2859, 2861, 2862, 2867; TC-E-2857, 2858, 2863; plan TC-A-2809, 2812 |
| NFR-004 | TC-U-2840, 2842, 2843, 2844, 2850, 2859; TC-A-2840, 2841, 2842, 2854, 2860; TC-C-2851, 2853, 2874; TC-E-2860, 2861; plan TC-U-2801, 2802, 2804, TC-A-2804 |
| NFR-005 | TC-C-2849, 2866, 2872, 2873, 2879; TC-E-2866, 2867, 2868, 2869, 2870, 2872, 2873; plan TC-U-2816 |
| NFR-006 | TC-C-2850, 2889; TC-E-2871, 2876 |
| UC-001..UC-005 | TC-E-2840 (UC-001, 002, 004), TC-E-2854..2856 (UC-003), TC-E-2864 (UC-005) |

Every FR-001..FR-020 and NFR-001..NFR-006 has at least one case at the level that proves it. Every case has its Level in
its id, its input and expected output in its row, its preconditions in the row or its dataset, and the mock it names
(`StubApi` for `TC-C`, the real database for `TC-A`, `seedNtA` and `apiAs` for `TC-E`).

## Coverage matrix

| Test area | Domain (U) | API and DB (A) | Component (C) | E2E (E) | Covered |
|---|---|---|---|---|---|
| Happy path (add, read, edit, pin, delete, undo) | 2851, 2852 | 2840, 2847 | 2854, 2860, 2863, 2864 | 2840, 2841 | yes |
| Validation and boundaries | 2841..2847, 2850 | 2841, 2842, 2843, 2848, 2861 | 2855, 2856, 2857 | 2844, 2845, 2846 | yes |
| Rich-text schema and paste | 2840, 2842, 2843 | 2840, 2841 | 2870..2876 | 2841, 2860 | yes |
| Links | 2844 | 2841 | 2852, 2875, 2876 | 2862 | yes |
| Search and filters | 2857 | 2854, 2855 | 2881..2884 | 2855, 2856 | yes |
| State transitions (form, guard, undo) | 2860 | 2846, 2847 | 2860, 2864, 2867, 2888 | 2849, 2850 | yes |
| Notes page navigation and address | 2857 | n/a | 2880, 2885, 2886, 2889, 2890 | 2854, 2857, 2876, 2877 | yes |
| Empty, loading, error states | n/a | n/a | 2842, 2843, 2844, 2877, 2880, 2886 | 2842, 2848 | yes |
| Auth and privacy | n/a | 2857, 2858, 2859, 2862 | n/a | 2857, 2863 | yes |
| Security (XSS, injection, log leakage) | 2844, 2859 | 2854, 2859, 2860 | 2851, 2853, 2874 | 2860, 2861, 2862 | yes |
| Races, atomicity, limits | n/a | 2848..2851 | 2859 | 2846, 2847 | yes |
| Backup | 2853 | 2867, 2868 | n/a | 2864 | yes |
| Cascade and migration | n/a | 2861, 2862, 2863 | 2868 | 2853 | yes |
| i18n | 2855 | n/a | 2871, 2891, 2892, 2893 | 2865, 2868, 2869 | yes |
| Accessibility | n/a | n/a | 2849, 2866, 2872, 2873 | 2866..2873 | yes |
| Responsive | n/a | n/a | 2850, 2889 | 2871, 2876 | yes |
| Performance | n/a | 2864, 2865, 2866 | 2894 | 2874, 2875 | yes |
| Bundle and chunks | n/a | n/a | 2853, 2878, 2895, 2896 | 2859 | yes |
| Contract tests (Pact) | n/a | n/a | n/a | n/a | no: no events, no outside service; the contract that matters (editor schema against `NoteDoc`) is `TC-U-2812` and `TC-C-2862` |

## Existing tests that change (found while designing)

| Test or file | Change |
|---|---|
| `stock-tabs-cases.test.tsx` TC-C-2723, 2724 | the Overview heading list and the order below `lg` gain Notes (Classification, Value chains, Relations, Notes, Lists, Thesis) |
| `e2e/st-*.spec.ts`, `ST_STATES` | Overview now holds a Notes section; axe and overflow walkers see it (their user has no notes: the empty state) |
| TC-E-123 (`sl-lists`) and any keyboard spec that counts Overview tab stops | one more section (Add note, rows) in the Overview tab order |
| sidebar tests (`nav-items`, layout, crumb, mobile close) | a seventh entry after Lists |
| `export.test.ts` and every `formatVersion: 10` expectation (`exports.*`, `financials` backup cases, `fin-*` specs, `scripts/*-integration`) | the backup is V11: `formatVersion: 11` and `notes: []` |
| `lib/logger.test.ts` | adds `title`, `body`, `excerpt` and the `q` redaction cases |
| `delete-stock-dialog` tests (thesis, relations) | the sentence order gains notes; counts loading and failed |
| `literal-allowlist`, `build-cases` (catalogue ceiling 60 kB, entry 135,000 B gzip) | see G-4 |
| `e2e/quick-map.json`, `scripts/stock-notes-report.mjs`, `package.json` script `test:report:nt` | new (T-008) |

## Gaps and risks

- **G-1** The stock select's counts (`ADBE · Adobe Inc. (3)`, `TC-C-2883`) need every stock's note count while `GET /notes`
  answers the filtered list. design.md does not say where the options come from when `q` narrows the list. The built
  behaviour is the oracle (counts over the unfiltered total, or over the current result); decide before T-006 is reviewed.
- **G-2** Paste of `<h1>`, `<h4>` and `<script>` content: the schema drops the node but the exact text kept (paragraph or
  heading 2) is a Tiptap result, so `TC-C-2874` pins the built result and `TC-E-2860` only requires "safe and the text kept".
- **G-3** `/notes` renders one link per note. With 5,000 notes the DOM holds 5,000 items and no paging or virtualisation is
  specified; NFR-001 (list shown within 1 s) may fail in a real browser. `TC-C-2894` and `TC-E-2874` measure it and a miss is a
  finding for the owner (virtualise or cap the first page).
- **G-4** The notes catalogues (en, th) and the new `nav` text enter the entry chunk. The 2 KB gzip budget of NFR-002 and the
  existing 135,000 B entry budget and 60 kB catalogue ceiling (owner decisions of 2026-12-12) may not hold together;
  `TC-C-2895` measures against the pre-slice figure and a miss needs an owner decision, not a looser test.
- **G-5** The unsaved guard on a change of `q` or stock while the form is dirty (`TC-C-2888`) is not in the requirements
  (FR-013 lists "picking another note, following a link or browser navigation"). Pinned as the built behaviour; confirm with the
  owner.
- **G-6** A restore whose id belongs to another investor answers 409 `note_exists` (primary key), which tells the caller that
  the id exists elsewhere. The id is a random uuid the caller already knew from their own snapshot, so the risk is low;
  `TC-A-2846` pins it with "no data in the body".
- **G-7** Axe's `color-contrast` is not run by the walkers (owner decision 2026-12-07); `TC-E-2870` measures the new pairs
  directly so the editor toolbar is not left unchecked.
- **G-8** The migration on populated data is proved by `TC-A-2862`; a browser walk through a migrated database is not
  automated, as in the sibling slices.
- **G-9** Thai IME composition in a real browser (`TC-E-2865`) depends on CDP `Input.imeSetComposition`; if Chromium in the
  runner does not honour it, the check stays at component level (`TC-C-2879`) and the gap is reported.
