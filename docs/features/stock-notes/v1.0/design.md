---
version: 1.0
status: approved
date: 2026-12-11
requires: requirements.md
---

# System Design: Stock Notes

A stock-scoped data slice modelled on the [Thesis log](../../thesis-log/v1.0/design.md) (module,
streamed section on the stock page, dialogs, Undo) plus one new page, `/notes`, with a list and
detail layout. It adds one table, one API module, one domain file, one web feature folder and one
new library family (Tiptap). Nothing calls outside the app.

## Architecture Overview

```mermaid
flowchart LR
  StockPage["apps/web<br/>stock page, Overview tab<br/>NotesSection + NoteSheet"] -->|"GET /stocks/:id/notes"| API["apps/api<br/>modules/notes"]
  NotesPage["apps/web<br/>/notes, /notes/:noteId<br/>NoteList + NoteDetail"] -->|"GET /notes?q=&stockId="| API
  StockPage -->|"GET /notes/:id, POST, PATCH, PUT pin, DELETE, restore"| API
  NotesPage -->|"GET /notes/:id, PATCH, PUT pin, DELETE, restore"| API
  Editor["note-editor chunk<br/>Tiptap (lazy)"] -.-> StockPage
  Editor -.-> NotesPage
  API --> DB[("app.notes")]
  Exp["modules/exports"] -->|"BackupV11"| DB
  Dom["packages/domain<br/>notes.ts"] --- API
  Dom --- StockPage
  Dom --- NotesPage
```

Tiptap runs only in the browser and only for editing. The API never imports it: it checks a note's
body against a strict Zod schema of the same nodes and marks ([ADR-002](#key-decisions)), and the
web shows saved notes through a small React renderer, so reading needs no editor chunk
([ADR-003](#key-decisions)).

## Components

| Component | Responsibility |
|-----------|----------------|
| `packages/domain/src/notes.ts` | `NOTE_NODES` and `NOTE_MARKS` (the allowed editor schema of [FR-002](requirements.md#fr-002)), `LINK_PROTOCOLS` (`http`, `https`, `mailto`) and `isAllowedHref`, the recursive strict `NoteDoc` Zod schema, `noteText(doc)` (plain text: blocks joined by `\n`, hard breaks as `\n`), `noteExcerpt(text)` (first 160 code points, white space folded), `NOTE_LIMITS` (title 120, text 50,000, stored 200 KB, 500 per stock, 5,000 per investor), `NoteInput` / `NotePatch` (strict; title trimmed, no line breaks; body checked by `NoteDoc` and both size limits), `NotePin`, the `Note` and `NoteSummary` types, `emptyNoteDoc` |
| `packages/domain/src/export.ts` | `BackupV11` (`BackupV10` plus `notes`), `Backup` = V11 |
| Migration `*_notes.sql` | `app.notes` (below), its indexes, RLS on and no policy |
| `apps/api/src/db/schema/notes.ts` | Drizzle typing, covered by `schema.drift.test.ts` |
| `apps/api/src/modules/notes/` | `notes.routes.ts` -> `notes.service.ts` -> `notes.repository.ts`; `notes-lock.ts` (a per-investor advisory lock for create and restore, so the two count limits hold under races) |
| `modules/stocks` | `DELETE /stocks/{id}` is unchanged (the FK cascade removes notes); `GET /stocks/{id}/notes` lives in `modules/notes` |
| `modules/exports` | `listNotesForUser` feeds `BackupV11` inside the existing `repeatable read` transaction; the CSV backup is unchanged |
| `lib/logger.ts` | Adds `title`, `body` and `excerpt` to `SECRET_KEYS` (`text` and `note` are already there), and the request serializer replaces the value of a `q` query parameter with `[redacted]` in `url` ([NFR-003](requirements.md#nfr-003)) |
| `apps/web/src/features/notes/` | Below ([Web](#web)) |
| Sidebar | `nav-items.ts` gains `{ to: '/notes', label: 'notes', icon: NotebookTextIcon }` after Lists; `common:nav.notes` (en, th) |

## Data Model

```
app.notes
  id          uuid pk default gen_random_uuid()
  user_id     uuid not null
  stock_id    uuid not null
  title       text not null check (char_length(title) between 1 and 120
                                   and title !~ '[\r\n]')
  body        jsonb not null                 -- Tiptap / ProseMirror document, checked by NoteDoc
  body_text   text not null check (char_length(body_text) <= 50000)
                                             -- noteText(body), written by the API with body
  pinned      boolean not null default false
  created_at  timestamptz not null default now()
  updated_at  timestamptz not null default now()
  unique (id, user_id)
  foreign key (stock_id, user_id) references app.stocks (id, user_id) on delete cascade
  check (octet_length(body::text) <= 204800)

index notes_user_order       on app.notes (user_id, pinned desc, updated_at desc, id desc)
index notes_user_stock_order on app.notes (user_id, stock_id, pinned desc, updated_at desc, id desc)

alter table app.notes enable row level security;   -- no policy: only the API's owner role reads it
```

- `updated_at` moves only when the title or body changes ([FR-012](requirements.md#fr-012)); a pin
  writes `pinned` alone ([FR-014](requirements.md#fr-014)). "Edited" is `updated_at > created_at`.
- `body_text` is derived, never sent by the client; it serves search, the excerpt and the backup.
- There is no `pg_trgm` index in v1.0: search is scoped to one investor's at most 5,000 rows and
  measured by a timing test ([NFR-001](requirements.md#nfr-001)). If the test misses its budget,
  a trigram GIN index on `title || ' ' || body_text` is the planned fix (see
  [Risks](#risks-and-notes-for-the-plan)).

## Shapes

```ts
// The stored body (ADR-001). Allowed nodes and marks only; every other type, attribute or key fails.
type NoteDoc = { type: 'doc'; content: BlockNode[] }       // at least one block
type BlockNode =
  | { type: 'paragraph'; content?: InlineNode[] }
  | { type: 'heading'; attrs: { level: 2 | 3 }; content?: InlineNode[] }
  | { type: 'bulletList' | 'orderedList'; attrs?: { start?: number; type?: null }; content: ListItem[] }
  | { type: 'blockquote'; content: BlockNode[] }
  | { type: 'codeBlock'; attrs?: { language: null }; content?: TextNode[] }  // text without marks
  | { type: 'horizontalRule' }
type ListItem = { type: 'listItem'; content: BlockNode[] }
type InlineNode = TextNode | { type: 'hardBreak' }
type TextNode = { type: 'text'; text: string; marks?: Mark[] }   // text non-empty
type Mark =
  | { type: 'bold' | 'italic' | 'strike' | 'code' }
  | { type: 'link'; attrs: { href: string; target?: string | null; rel?: string | null; class?: null } }
// Nesting depth is capped at 20; a link href must pass isAllowedHref.

type NoteSummary = {
  id: string; stockId: string
  stock: { ticker: string; name: string; market: 'US' | 'TH' }
  title: string; excerpt: string; pinned: boolean
  createdAt: string; updatedAt: string          // ISO times; edited = updatedAt > createdAt
}
type Note = NoteSummary & { body: NoteDoc }
```

The exact attribute set Tiptap writes for each node is pinned by a contract test that builds the
web editor's schema and compares its node, mark and attribute names with `NOTE_NODES` and
`NOTE_MARKS` ([ADR-002](#key-decisions)). If the installed Tiptap version writes an attribute not
listed above, the domain schema gains it in T-001 rather than the editor dropping it.

## API Contracts

All routes need a bearer token, scope every query by `identity.userId`, answer another investor's
stock or note as `404 not_found`, and return problem bodies as RFC 7807 with `requestId`. No route
logs a title, body, excerpt or search text.

### List every note

- **Method / Path** — `GET /notes?q=<text>&stockId=<uuid>`
- **Request** — `q` optional, trimmed, 1-200 code points, matched case-insensitively against
  `title`, `body_text`, the stock's ticker and name (`ILIKE`, with `%`, `_` and `\` escaped);
  `stockId` optional. Both absent = every note.
- **Response 200** — `{ items: NoteSummary[], total: number }`, pinned first, then `updated_at`
  desc, then `id` desc. `total` is the investor's note count before `q` and `stockId`.
- **Errors** — 400 `validation_failed` (bad `stockId`, `q` too long).

### List a stock's notes

- **Method / Path** — `GET /stocks/{stockId}/notes`
- **Response 200** — `{ items: NoteSummary[] }`, same order.
- **Errors** — 404 `not_found`.

### Read one note

- **Method / Path** — `GET /notes/{id}`
- **Response 200** — `Note`.
- **Errors** — 404 `not_found`.

### Create

- **Method / Path** — `POST /stocks/{stockId}/notes`
- **Request** — `{ title: string, body: NoteDoc }` (`NoteInput`; unknown keys 400 with the key as
  path).
- **Response 201** — `Note`.
- **Errors** — 400 `validation_failed` (paths `title`, `body`, `body.content.3...`; size: `body`
  with `note_too_long` or `note_too_large`), 404 `not_found` (stock), 409 `note_limit`
  `{ scope: 'stock' | 'investor', limit }`.

### Edit

- **Method / Path** — `PATCH /notes/{id}`
- **Request** — `NotePatch`: `title` and/or `body`; `{}` is a no-op.
- **Response 200** — `Note`. When nothing differs from the stored note, nothing is written and
  `updatedAt` is unchanged.
- **Errors** — 400 `validation_failed`, 404 `not_found`.

### Pin

- **Method / Path** — `PUT /notes/{id}/pin`
- **Request** — `{ pinned: boolean }` (idempotent).
- **Response 200** — `{ id, pinned }`; `updated_at` untouched.
- **Errors** — 400, 404.

### Delete and restore

- **Method / Path** — `DELETE /notes/{id}` -> `200 { snapshot: Note }`.
- **Method / Path** — `POST /notes/restore` with `{ entry: Note }` (the snapshot, `stock` ignored)
  -> `201 Note` with the same id, pin, times and edited mark ([FR-015](requirements.md#fr-015)).
- **Errors** — 400 (paths prefixed `entry.`), 404 `not_found` (the stock is gone),
  409 `note_exists` (the id is already present), 409 `note_limit`.

### Existing routes changed

- `GET /exports/backup.json` is `BackupV11` (`formatVersion: 11`): `notes: { id, stockId, title,
  body, text, pinned, createdAt, updatedAt }[]` ordered by stock id then `updated_at` desc; no user
  id ([FR-019](requirements.md#fr-019)). CSV backup, stock CSV export and the import are unchanged.
- `/openapi.json` documents the routes above with `bearerAuth`.

## Web

### Routes and data

| Route | Loader | Action |
|---|---|---|
| `/stocks/:id` (existing) | adds `notes: api.get('/stocks/:id/notes')` **unawaited** (streamed, like theses and relations) and `noteReads: { get(id) }` (api-bound, as `relationReads`) | `createStockDetailAction` routes `add-note`, `edit-note`, `pin-note`, `delete-note`, `restore-note` to `changeNote` (`note-actions.ts`) |
| `/notes` (new, `notesRoutes(api)`, lazy) | `GET /notes` with `q` and `stock` from the address, awaited | the same five intents but `add-note` (`changeNote`) |
| `/notes/:noteId` (child of `/notes`) | `GET /notes/:id`; a 404 returns `{ missing: true }` (not `RouteError`), so the list stays and the page shows the not-found note of [FR-008](requirements.md#fr-008) | — (the parent action serves it) |

- Address on `/notes`: the path names the open note; `q` (search) and `stock` (stock id) are query
  parameters written with `replace` and kept when a note is picked. `readNotesView(params)` and
  `notesSearch(params, change)` (`notes-model.ts`) read and write them; a bad `stock` is dropped
  with one note, as the filter pages do.
- `shouldRevalidate` of `/notes`: re-read on a submit, a `revalidate()`, or a change of `q` or
  `stock`; **not** when only the picked note changes. The child re-reads only when its `noteId`
  changes or on a submit. The `app` route's own rule already skips `/me` for query-only changes.
- Search is sent by the loader, so the box writes `q` after a 250 ms pause; a request in flight is
  cancelled by the router when the next one starts.

### Components (`features/notes/`)

| Component | Responsibility |
|---|---|
| `NotesSection` | Stock page, Overview main column under Relations ([OQ-2](requirements.md#oq-2)): `Suspense` + `Await` keyed per read, `NotesSkeleton`, `NotesLoadError` (Retry = revalidate), the count, Add note, the empty state; renders `NoteListItems` with `variant="stock"`. Remounts on every re-read, so state lives in `NotesPanel` |
| `NotesPanel` | Owns the sheet, fetchers, delete dialog, Undo toast (5000 ms, submits `restore-note` with the snapshot), focus requests and the `aria-live` announcer; passes `onCount` up for `DeleteStockDialog` ("This also deletes its N notes") |
| `NoteSheet` | Right `Sheet` (`sm:max-w-2xl`, bottom-full below `sm`) that opens a note: fetches `noteReads.get(id)` and shows `NoteView` with Edit, Pin, Delete and "Open in Notes" (`/notes/<id>`); Edit swaps to `NoteForm` in the same sheet. Add note opens it straight in `NoteForm` |
| `NotesPage` (`views/notes.tsx`) | Two panes from `md` (`grid-cols-[minmax(16rem,22rem)_1fr]`, each scrolls on its own); below `md` the list alone at `/notes` and the detail alone at `/notes/:id` with a Back link that keeps `q` and `stock` ([FR-011](requirements.md#fr-011)). Toolbar: search box, stock `Select` ("All stocks" + stocks that have notes), result line |
| `NoteList` / `NoteListItems` | A `nav` "Notes" with a list of `Link`s (`aria-current="page"` on the open one): title, pin icon, ticker and name (on `/notes`), last-edit date, excerpt (two lines, clamped). Arrow-key movement is not added: Tab moves through links, as the chains list does |
| `NoteDetail` | `/notes/:noteId` pane: title as h2 (focused after a pick), stock link, dates and Edited mark, `NoteView`, actions (Edit, Pin, Delete); Edit swaps to `NoteForm` in place |
| `NoteView` | `renderNote(doc)` (`note-render.tsx`): maps `NoteDoc` to React elements (`h2`/`h3` become `h3`/`h4` inside the pane's heading level, `ul`, `ol`, `blockquote`, `pre > code`, `hr`, `strong`, `em`, `s`, `code`, `a`). Links get `target="_blank" rel="noopener noreferrer nofollow"` and are re-checked with `isAllowedHref` (a bad one renders as text). No `dangerouslySetInnerHTML` (a static test scans the folder) |
| `NoteForm` | Title `Input` (120, `maxLength`), the lazy `NoteEditor`, Save and Cancel; validates with `NoteInput` / `NotePatch` before sending; keeps what was typed on any failure ([FR-018](requirements.md#fr-018)); `patchBody` sends only changed fields, and nothing (toast "No changes to save") when unchanged |
| `NoteEditor` (`editor/note-editor.tsx`, default export) | The one importer of `@tiptap/*`: `useEditor({ immediatelyRender: false, extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, underline: false, link: { openOnClick: false, autolink: true, defaultProtocol: 'https', protocols: ['mailto'], isAllowedUri: isAllowedHref, HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' } } }), Placeholder] })`, `EditorContent` with `aria-labelledby` the body label and `aria-multiline`. Pasted HTML is parsed by the schema, so anything not in it is dropped and its text kept ([FR-002](requirements.md#fr-002)) |
| `EditorToolbar` | `role="toolbar"` named "Formatting", roving tab index, `Toggle` buttons with `aria-pressed` from `editor.isActive`, `Tooltip` with the shortcut; Link opens a `Popover` (address field, Save, Remove) checked with `isAllowedHref` |
| `editor/load-editor.ts` | The single dynamic import (`loadNoteEditor`), so tests can mock it; a failed chunk shows the title field, an alert and Try again (`reloadEditor`, a fresh `lazy`), as the chain graph does |
| `use-unsaved-guard.ts` | `useBlocker` while the form is dirty (any navigation whose path, or on `/notes` whose note, changes), plus `beforeunload` for reloads; the sheet's close and the Cancel button ask through the same `DiscardChangesDialog` (Keep editing / Discard) ([FR-013](requirements.md#fr-013)) |
| `note-actions.ts` | `changeNote(api, intent, payload)` -> `NoteActionResult` by intent: 404 "This note or stock no longer exists.", 409 `note_limit` worded by scope, 400 mapped to the title or body problem, network and 5xx generic |
| Catalogue `notes` (en, th) | Every screen text, toolbar names and tooltips, problems, toasts; the `stocks` catalogue gains the delete-stock sentence |

Focus after an action follows the thesis and relations rules: after a save the open note's title;
after a pin the pin button; after a delete the neighbour in the list (found when the dialog opened),
else the list heading; after Undo the restored note's list item.

## Key Decisions

| Decision | Options Considered | Chosen | Rationale |
|----------|-------------------|--------|-----------|
| ADR-001: Body storage format | HTML string; Markdown; Tiptap JSON in `jsonb` | Tiptap / ProseMirror JSON in `jsonb`, plus a derived `body_text` | JSON can be checked node by node against an allow list and rendered without HTML parsing ([NFR-004](requirements.md#nfr-004)); HTML would need a sanitiser on every read; Markdown loses round-trip fidelity with the editor. `body_text` makes search, excerpts and the backup cheap |
| ADR-002: Server-side check of the body | Import `@tiptap/core` / ProseMirror in the API and call `Node.fromJSON(...).check()`; a domain Zod schema | Strict recursive Zod `NoteDoc` in `@investhesis/domain`, shared by web and API, with a web contract test against the editor's real schema | Keeps editor packages out of the API and the domain (domain depends only on Zod); one rule set validates in the form and at the API; the contract test catches drift on a Tiptap upgrade |
| ADR-003: How saved notes are shown | Tiptap with `editable: false`; `generateHTML` + `innerHTML`; own React renderer | Own React renderer `renderNote` over `NoteDoc` | Reading needs no editor chunk (only editing loads Tiptap, [NFR-002](requirements.md#nfr-002)); no raw HTML anywhere; heading levels fit the page outline |
| ADR-004: Where search runs on `/notes` | Load every note's full text and filter in the browser (as the stock filters do); server `ILIKE` | Server: `GET /notes?q=` from the route loader, 250 ms after typing stops | 5,000 notes of up to 50,000 characters is too much to ship to the browser; the list endpoint sends summaries (excerpt only). This means a search sends a request, unlike the other filter pages, and the 200 ms keystroke budget of [NFR-001](requirements.md#nfr-001) is restated below |
| ADR-005: Note in the address | `?note=<id>` query; `/notes/:noteId` child route | Child route `/notes/:noteId` | The detail has its own loader and pending state; a 404 is local to the pane; list and detail re-read independently |
| ADR-006: Reading a note on the stock page | Expand inline in the section; dialog; right sheet | Right `Sheet` (bottom sheet below `sm`) | Long rich text needs height; the stock page and its tab stay put ([FR-005](requirements.md#fr-005)); the same sheet hosts editing |
| ADR-007: Pin and edited marker | Pin through `PATCH` (moves `updated_at`); separate `PUT /notes/{id}/pin` | `PUT /notes/{id}/pin`, like the favorite star | [FR-014](requirements.md#fr-014): a pin is not an edit and must not reorder notes by date |
| ADR-008: Search text in logs | Search via POST body; redact the query string | Redact `q` in the logged `url` for every route | Keeps `GET` (cacheable, linkable loader) and meets [NFR-003](requirements.md#nfr-003); one serializer change covers future search routes |
| ADR-009: Tiptap packages | `@tiptap/react` + `@tiptap/pm` + `@tiptap/starter-kit` (v3, which includes Link) + `@tiptap/extensions` (Placeholder); Tiptap UI components | The four packages, exact version, no Tiptap UI kit | StarterKit v3 already holds every mark and node of [FR-002](requirements.md#fr-002) (Underline turned off); the toolbar is built from the app's shadcn `Toggle`, `Tooltip` and `Popover`, so it follows the theme and i18n |

### Restated NFR-001 (approved by the owner, 2026-12-11)

Because search is server-side ([ADR-004](#key-decisions)), "a search keystroke updates the list
within 200 ms" becomes: **the list updates within 500 ms (p95) after the investor stops typing**
(250 ms pause plus the request), and `GET /notes?q=` answers within 150 ms (p95) at the API with
5,000 notes of about 2,000 characters each. Changing the stock filter updates the list within
300 ms (p95). The other NFR-001 figures are unchanged.

## Dependencies

- **`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extensions`** (latest 3.x at
  T-004, exact) — the editor; imported only under `features/notes/editor/` (oxlint
  `no-restricted-imports`, a fence test as for Recharts and React Flow).
- **React Router `useBlocker`** (already installed, v8) — the unsaved-changes guard.
- **shadcn `toggle`, `tooltip`, `popover`, `sheet`** — already installed except `toggle` (add it,
  then fix the `cn` import as `CLAUDE.md` describes).
- **Stock Detail Tabs v1.0** — the Overview tab; **Financials v1.0** — `BackupV10`, which this
  slice extends.

## Risks and notes for the plan

- **Ordering with Financials.** `BackupV11` assumes `BackupV10` has landed. If Notes ships first,
  T-002 takes the next free number and Financials renumbers; the plan names the dependency.
- **Search speed.** `ILIKE '%q%'` scans the investor's rows. The API timing test (5,000 notes)
  decides; if p95 is over 150 ms, add `create extension if not exists pg_trgm` and a GIN trigram
  index in the same migration slot before T-003 is reviewed.
- **Tiptap attribute drift.** StarterKit's exact attributes (for example `orderedList.type`,
  `codeBlock.language`, link `class`) are checked by the contract test in T-004; T-001's schema is
  updated to match the installed version, never loosened to `passthrough`.
- **jsdom.** ProseMirror needs `getClientRects`, `elementFromPoint` and `Range` measurement in
  jsdom; T-004 adds the shims to `src/test/setup.ts` with a proof test, as React Flow's were.
- **Entry chunk.** The sidebar entry and the routes are lazy; only `nav-items.ts` and catalogue
  texts reach the entry chunk (catalogues are bundled there, so the 2 KB budget of
  [NFR-002](requirements.md#nfr-002) covers them).
