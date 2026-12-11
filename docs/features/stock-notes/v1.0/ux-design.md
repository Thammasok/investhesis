---
version: 1.0
status: approved
date: 2026-12-11
requires: design.md
---

# UX/UI Design: Stock Notes

This slice reuses existing patterns and adds no colour token:

- The stock page section (card, count, skeleton, load error with Retry, empty state, delete
  confirmation, 5 s Undo toast, focus rules) follows the Thesis section
  ([Thesis log ux-design](../../thesis-log/v1.0/ux-design.md#hi-fi-component-specs)).
- The list and detail layout of `/notes` follows the chains Graph view (`ChainList` beside the
  selected chain's card: a `nav`, `aria-current`, a left bar on the open item).
- The toolbar (search box, select, result line) follows `FilterToolbar`; the stock select follows
  `ScopeSelect`.
- The editor chunk failure follows `GraphBoundary` (alert, Try again).

`.claude/design/` holds no mockup, so every new screen and state is specified here. Every text
comes from the `notes` catalogue in English and Thai ([FR-020](requirements.md#fr-020)); a note's
own title and text are shown as typed. Example data: ADBE and PTT.

## Screens in Scope

- **Notes section** — `/stocks/:id` Overview tab, main column under Relations (below `lg`: after
  Relations, before Thesis). List of the stock's notes, Add note, empty, loading, error.
- **Note sheet** — opened from the Notes section: read view, edit form, new note form.
- **Notes page** — `/notes` and `/notes/:noteId`: list on the left, open note on the right; no note
  chosen, empty (no notes at all), no results, note not found, loading, error; phone layout.
- **Note form and editor** — shared by the sheet and the Notes page: title, toolbar, link popover,
  editor chunk failure, validation and save errors.
- **Dialogs** — Delete note, Discard changes; the Delete stock dialog's new sentence.
- **Sidebar** — new Notes entry after Lists.

## Lo-fi Wireframes

### Notes section (stock page, filled, `lg`)

```text
┌ Overview ───────────────────────────────────────────────┬─────────────────────┐
│ [Classification card]                                   │ [Lists card]        │
│ [Value chains card]                                     │                     │
│ [Relations card]                                        │ [Thesis card]       │
│ ┌ Notes  3 ───────────────────────────── [+ Add note] ┐ │                     │
│ │ 📌 Q3 earnings call                     Edited 8 Dec │ │                     │
│ │    Digital Media ARR up 11%; Firefly usage doubled… │ │                     │
│ │ ─────────────────────────────────────────────────── │ │                     │
│ │    Competitive map vs Canva               2 Dec 2026 │ │                     │
│ │    Canva wins SMB; Adobe holds enterprise…          │ │                     │
│ │ ─────────────────────────────────────────────────── │ │                     │
│ │    Valuation notes                       20 Nov 2026 │ │                     │
│ │    FCF yield 4.1% at 52-week low…                   │ │                     │
│ │                               [View all in Notes →] │ │                     │
│ └─────────────────────────────────────────────────────┘ │                     │
└─────────────────────────────────────────────────────────┴─────────────────────┘
```

- **Layout notes** — Each row is one button-like link that opens the note sheet. Pin icon in a
  fixed-width slot so titles line up. Date on the right: "Edited 8 Dec 2026" when edited, else the
  creation date. Excerpt clamped to two lines. Every note is listed (no pages: at most 500, and
  rows are light); "View all in Notes" opens `/notes?stock=<id>`.
- **User flow** — Add note → sheet in new-note form → Save → sheet shows the saved note in read
  view, the list re-reads and the new row appears. Click a row → sheet in read view.
- **Annotations** — The count beside the title is the stock's total. The row's accessible name is
  the title, then "pinned" when pinned, then the date (excerpt is `aria-describedby`).

### Notes section states

```text
Empty                                   Loading                    Error
┌ Notes ───────────────── [+ Add note]┐ ┌ Notes ───────────────┐ ┌ Notes ─────────────────────┐
│        (NotebookPen icon)           │ │ ▓▓▓▓▓▓▓▓▓▓      ▓▓▓▓ │ │ ⚠ Notes could not be loaded.│
│        No notes yet                 │ │ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓     │ │   [Retry]                   │
│  Keep research, call notes and      │ │ ▓▓▓▓▓▓▓▓        ▓▓▓▓ │ └────────────────────────────┘
│  ideas about ADBE here.             │ │ ▓▓▓▓▓▓▓▓▓▓▓▓         │
│        [+ Add the first note]       │ └──────────────────────┘
└─────────────────────────────────────┘
```

- The empty state's button is the only Add action (the header's button is hidden then, as the
  list page does), so the name appears once.

### Note sheet — read view

```text
                                   ┌──────────────────────────────────────────── [×] ┐
                                   │ ADBE · Adobe Inc.                               │
                                   │ Q3 earnings call                          (h2)  │
                                   │ Created 4 Dec 2026 · Edited 8 Dec 2026          │
                                   │ [✎ Edit] [📌 Unpin] [Open in Notes ↗] [⋯ Delete]│
                                   │ ─────────────────────────────────────────────── │
                                   │ Highlights                                (h3)  │
                                   │ • Digital Media ARR **+11%**                    │
                                   │ • Firefly generations doubled q/q               │
                                   │ > "We are not seeing share loss" — CEO          │
                                   │ Read the transcript (link)                      │
                                   │                         (scrolls inside sheet)  │
                                   └─────────────────────────────────────────────────┘
```

- **Layout notes** — Right `Sheet`, 42rem from `sm`; bottom sheet at full height below `sm`. The
  header (stock, title, dates, actions) stays fixed; the body scrolls.
- **User flow** — Edit → the same sheet swaps to the form (title and body filled). Unpin/Pin →
  toggles in place with a toast "Note pinned" / "Note unpinned". Delete → confirm dialog → sheet
  closes, list re-reads, toast with Undo. Open in Notes → navigates to `/notes/<id>` (the guard
  does not ask: nothing is being edited).
- **Annotations** — The sheet's title is the note title; while the note loads, the header shows the
  row's title and the body a three-line skeleton. A 404 on open shows "This note no longer exists."
  with Close, and the list re-reads.

### Note form (sheet or Notes page)

```text
┌──────────────────────────────────────────────────────────────┐
│ Title *                                                       │
│ [ Q3 earnings call                                         ]  │
│                                                   18 / 120    │
│ Note                                                          │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ [↶][↷] │ [H2][H3] │ [B][I][S][<>] │ [•][1.][❝][{ }][—] │[🔗]│ │  ← toolbar, wraps
│ ├──────────────────────────────────────────────────────────┤ │
│ │ Highlights                                               │ │
│ │ • Digital Media ARR +11%|                                │ │  ← min-h 16rem,
│ │                                                          │ │     grows, then scrolls
│ └──────────────────────────────────────────────────────────┘ │
│ (problem line under the body when the note is too long)      │
│                                         [Cancel]  [Save note] │
└──────────────────────────────────────────────────────────────┘

Link popover (from 🔗 or Ctrl/Cmd+K)        Editor failed to load
┌ Link ─────────────────────────────┐       ┌──────────────────────────────────────┐
│ Address                           │       │ ⚠ The editor could not be loaded.    │
│ [ https://…                    ]  │       │   Your title is kept. [Try again]    │
│ Use an http, https or mailto link │       └──────────────────────────────────────┘
│ [Remove link]          [Save link]│
└───────────────────────────────────┘
```

- **Layout notes** — The counter shows from 100 characters. Save stays enabled; validation runs on
  Save and moves focus to the first problem. While saving: Save shows a spinner
  (`motion-reduce:animate-none`) with `aria-disabled`, fields stay editable.
- **User flow** — Save success → read view (sheet) or detail (Notes page), toast "Note saved".
  Failure → problem shown, text kept: title problem under the title, body size problem under the
  editor, limit/network/server as an `Alert` above the buttons. Cancel with changes → Discard
  changes dialog; without changes → back to read view (or the sheet closes for a new note).
- **Annotations** — Placeholder in an empty body: "Write your note…". Paste keeps only the allowed
  formatting. A link address without a scheme gets `https://`; a refused scheme shows the hint in
  error style and Save link does nothing.

### Notes page (`/notes/:noteId`, `md` and up)

```text
┌ Sidebar ┐ Notes (h1)                                                                     
│ Stocks  │ [🔍 Search notes            ] [All stocks ▾]   12 notes · 3 of 12 match        
│ …       │ ┌ Notes (nav) ─────────────┐ ┌─────────────────────────────────────────────────┐
│ Lists   │ │▌📌 Q3 earnings call       │ │ ADBE · Adobe Inc. ↗                              │
│▌Notes   │ │   ADBE · Adobe Inc.       │ │ Q3 earnings call                          (h2)  │
│ Import  │ │   Edited 8 Dec · Digital… │ │ Created 4 Dec 2026 · Edited 8 Dec 2026          │
│         │ ├───────────────────────────┤ │ [✎ Edit] [📌 Unpin] [⋯ Delete]                  │
│         │ │ 📌 Refinery margins       │ │ ─────────────────────────────────────────────── │
│         │ │   PTT · PTT PCL           │ │ (note body, scrolls inside the pane)            │
│         │ │   30 Nov · GRM recovered… │ │                                                 │
│         │ ├───────────────────────────┤ │                                                 │
│         │ │ Competitive map vs Canva  │ │                                                 │
│         │ │   ADBE · Adobe Inc.       │ │                                                 │
│         │ │   2 Dec · Canva wins SMB… │ │                                                 │
│         │ └───────────────────────────┘ └─────────────────────────────────────────────────┘
```

- **Layout notes** — Two panes from `md`: list `minmax(16rem,22rem)`, detail `1fr`; both fill the
  viewport height under the header (`h-[calc(100svh-var(--header))]`) and scroll on their own, so
  the list keeps its scroll position while reading. The open item has the primary left bar and
  `bg-accent`.
- **User flow** — Pick an item → address `/notes/<id>?…` (push), detail loads (skeleton in the
  pane only), focus moves to the detail h2. Search typing → after 250 ms the list re-reads; the open
  note stays open even when it no longer matches (the pane says "Not in the current results" in a
  muted line). Stock select → list re-reads at once. Edit → form replaces the read view in the pane.
- **Annotations** — The result line reads "12 notes" without filters, "3 of 12 notes match" with
  them, and is `aria-live="polite"`. The stock select lists "All stocks" then stocks that have
  notes, by ticker, each "ADBE · Adobe Inc. (3)".

### Notes page states

```text
No note chosen (/notes, md+)          No notes at all                     No results
┌ list ─────┐ ┌───────────────────┐   ┌─────────────────────────────────┐ ┌ list ──────────────────────┐
│ …items…   │ │ (NotebookText)    │   │ (NotebookText)                  │ │ No notes match "margin"    │
│           │ │ Pick a note to    │   │ No notes yet                    │ │ for PTT.                   │
│           │ │ read it.          │   │ Notes are added from a stock's  │ │ [Clear search and stock]   │
└───────────┘ └───────────────────┘   │ page, on its Overview tab.      │ └────────────────────────────┘
                                      │ [Go to stocks]                  │
Note not found (/notes/<bad id>)      └─────────────────────────────────┘ Loading: list skeleton (6 rows),
┌ list ─────┐ ┌──────────────────────────────┐                            detail skeleton (title + 6 lines).
│ …items…   │ │ ⚠ This note does not exist   │                            Error: Alert "Notes could not be
│           │ │   or was deleted.            │                            loaded." [Retry] in place of the list.
└───────────┘ └──────────────────────────────┘
```

### Notes page — phone (below `md`, shown at 360 px)

```text
/notes                              /notes/<id>
┌──────────────────────────────┐   ┌──────────────────────────────┐
│ ☰  Notes                     │   │ ☰  Notes › Q3 earnings call  │
│ Notes (h1)                   │   │ [← All notes]                │
│ [🔍 Search notes           ] │   │ ADBE · Adobe Inc. ↗          │
│ [All stocks ▾]               │   │ Q3 earnings call       (h1)  │
│ 3 of 12 notes match          │   │ Edited 8 Dec 2026            │
│ 📌 Q3 earnings call          │   │ [✎ Edit] [📌] [⋯]            │
│    ADBE · Edited 8 Dec       │   │ ──────────────────────────── │
│    Digital Media ARR up…     │   │ (body, page scrolls)         │
│ ───────────────────────────  │   │                              │
│ …                            │   │                              │
└──────────────────────────────┘   └──────────────────────────────┘
```

- Below `md` the page scrolls as a whole (no pane heights). "All notes" keeps `q` and `stock`. On
  the detail view the note title is the page h1 and the breadcrumb ends with it. The toolbar wraps
  inside the editor, so nothing scrolls sideways at 360 px ([NFR-006](requirements.md#nfr-006)).

### Dialogs

```text
Delete note                                  Discard changes
┌──────────────────────────────────────┐    ┌──────────────────────────────────────┐
│ Delete "Q3 earnings call"?           │    │ Discard your changes?                │
│ The note is deleted. You can undo    │    │ Your edits to this note are not      │
│ for a few seconds.                   │    │ saved.                               │
│               [Cancel] [Delete note] │    │       [Keep editing] [Discard]       │
└──────────────────────────────────────┘    └──────────────────────────────────────┘

Delete stock (existing dialog, new sentence):
"This also deletes its 3 notes."  (after the thesis and relations sentences)
```

## Hi-fi Component Specs

### Notes section

#### Layout

- **Wrapper** — `Card` with `aria-labelledby`; `CardTitle` is an `h2` "Notes" with
  `tabIndex={-1}` (focus target after a delete with no neighbour); the count is a `Badge`
  variant `secondary` with an sr-only "notes". `CardAction` holds Add note.
- **List** — `ul` with `divide-y`; each `li` holds a `button` (opens the sheet) styled as a row:
  `flex w-full gap-3 rounded-md px-2 py-2.5 text-start hover:bg-accent focus-visible:ring-[3px]
  focus-visible:ring-ring/50`.
- **Responsive** — Below `sm` the date moves under the title (`flex-col`); the excerpt stays two
  lines.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Add note | `Button` | outline / sm | `PlusIcon` | default, hover, focus |
| Row | `button` | — | as above; title `text-sm font-medium truncate`; excerpt `text-sm text-muted-foreground line-clamp-2` | default, hover, focus |
| Pin icon | `PinIcon` | — | `size-4 text-foreground` in a `w-4 shrink-0` slot; `aria-hidden`, sr-only "pinned" in the name | pinned, not pinned (empty slot) |
| Date | `time` | — | `text-xs text-muted-foreground tabular-nums whitespace-nowrap` | created, edited |
| View all in Notes | `Button` asChild `Link` | link / sm | `ms-auto` | default, hover, focus |
| Empty / Loading / Error | as the Thesis section | — | `notes` catalogue | empty, loading, failed |

#### Accessibility

- **Contrast** — `foreground` and `muted-foreground` on `card` and on `accent` (hover), already
  measured by the thesis and chains specs.
- **ARIA roles** — The list is a plain `ul`; each row button has the title as its name (plus
  "pinned") and the excerpt and date via `aria-describedby`. Load error is `role="alert"`; the
  skeleton is `aria-busy`.
- **Keyboard navigation** — Tab: Add note, each row, View all in Notes. Enter or Space opens the
  sheet. When the sheet closes, focus returns to the row of the open note (found again by
  `data-note-row=<id>` after a re-read), or after a delete to its neighbour, else the h2.

### Note sheet

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Sheet | `Sheet` `side="right"` (`bottom` below `sm`) | — | `w-full sm:max-w-2xl flex flex-col`; bottom: `h-[100svh]` | read, edit, new, loading, missing |
| Stock line | `Link` | — | `text-sm text-muted-foreground hover:underline` | default, focus |
| Title | `SheetTitle` (`h2`) | — | `text-xl font-semibold break-words` | — |
| Dates | `p` with two `time` | — | `text-xs text-muted-foreground` | created, edited |
| Edit | `Button` | outline / sm | `PencilIcon` | default, focus |
| Pin / Unpin | `Button` | outline / sm | `PinIcon` / `PinOffIcon`, `aria-pressed` | pinned, not pinned, saving (`aria-disabled`) |
| Open in Notes | `Button` asChild `Link` | ghost / sm | `ExternalLinkIcon` is not used (same tab); `ArrowRightIcon` | default, focus |
| More (Delete) | `DropdownMenu` + `Button` | ghost / icon-sm, name "More actions for Q3 earnings call" | item `variant="destructive"` | default, open |
| Body | `div` | — | `flex-1 overflow-y-auto px-4 pb-6`, content in `NoteView` | — |

### Note view (`NoteView`)

- **Typography** — `text-sm leading-relaxed text-foreground` with `space-y-3`; headings `h3`
  `text-base font-semibold` and `h4` `text-sm font-semibold`; lists `ps-6 list-disc`/`list-decimal`
  `space-y-1`; quote `border-s-2 border-muted-foreground ps-3 text-muted-foreground`; inline code
  `rounded bg-muted px-1 font-mono text-[0.85em]`; code block `rounded-md bg-muted p-3 font-mono
  text-xs overflow-x-auto` (the block scrolls, not the page); `hr` `border-border`; links
  `text-primary underline underline-offset-2` with sr-only "(opens in a new tab)".
- **Thai** — `:lang(th)` keeps `leading-relaxed`, so tone marks are not clipped; the note's own
  text gets no `lang` (it may be either).
- **Empty body** — muted italic "No text in this note."

### Notes page

#### Layout

- **Header** — `PageHeader` h1 "Notes" (tab title "Notes"); below `md` on the detail route the h1
  is the note title and the crumb is `Notes › <title>` (loader data).
- **Toolbar** — `flex flex-wrap items-center gap-2`: search `InputGroup` (`SearchIcon`, clear
  button, `w-full sm:w-72`, `type="search"`, name "Search notes"), stock `Select` (`w-full
  sm:w-60`, name "Stock"), result line `text-sm text-muted-foreground` with `aria-live="polite"`.
- **Panes** — from `md`: `grid grid-cols-[minmax(16rem,22rem)_1fr] gap-4`, each pane a `Card`
  with `overflow-y-auto` and `h-[calc(100svh-12rem)] min-h-[24rem]`; below `md` one column, the
  route decides which pane shows.

#### Components

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| List nav | `nav` "Notes" + `ul` | — | `divide-y` | — |
| List item | `Link` (`NavLink` is not used: the query must be kept) | — | `block border-s-2 border-transparent px-3 py-2.5 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50`; open: `border-primary bg-accent` + `aria-current="page"` | default, hover, focus, open |
| Item lines | title `text-sm font-medium truncate`, stock `text-xs text-muted-foreground`, date + excerpt `text-xs text-muted-foreground line-clamp-2` | — | — | pinned (icon), edited |
| Detail header | `div` | — | stock `Link`, `h2` title `tabIndex={-1}`, dates, actions as in the sheet | read, edit |
| Not in results | `p` | — | `text-xs text-muted-foreground` with `InfoIcon` | shown when the open note does not match |
| No note chosen | `Empty` card | — | `text-muted-foreground` | — |
| No results / No notes | `Empty` with `Button` (outline / sm) | — | — | — |
| Back (phone) | `Button` asChild `Link` | ghost / sm | `ArrowLeftIcon`, `md:hidden` | default, focus |

#### Accessibility

- **ARIA roles** — `nav` "Notes" holds the list; the detail pane is a `section` named by its h2;
  the no-results and not-found messages are `role="status"`; the detail skeleton is `aria-busy`.
- **Keyboard navigation** — Tab order: search, clear, stock select, the list items, then the
  detail (title is not a tab stop; Edit, Pin, More, then links inside the note). After a pick,
  focus goes to the detail h2 (`preventScroll`), so a screen reader reads the title; Shift+Tab
  reaches the list again. After a delete, focus goes to the neighbour item (which opens it), else
  the h1. The list scrolls the open item into view (`block: 'nearest'`).
- **Announcements** — The result line announces counts; pin, save, delete and Undo raise a sonner
  toast (polite) and the panel's `aria-live` line, as relations does.

### Note form and editor

| Element | shadcn/ui Component | Variant / Size | Tailwind Classes | States |
|---------|-------------------|---------------|-----------------|--------|
| Title | `Field` + `Input` | default | `maxLength={120}`, counter `text-xs text-muted-foreground tabular-nums` from 100 | default, focus, error (`aria-invalid`, `FieldError`) |
| Body label | `Label` "Note" (id for `aria-labelledby`) | — | — | — |
| Editor frame | `div` | — | `rounded-md border border-input focus-within:ring-[3px] focus-within:ring-ring/50`; error `border-destructive` | default, focus, error, loading (skeleton toolbar + box) |
| Toolbar | `div role="toolbar"` "Formatting", groups with `Separator` vertical | — | `flex flex-wrap gap-0.5 border-b p-1` | — |
| Format button | `Toggle` | default / sm, icon only, `aria-label` "Bold" etc. | `data-[state=on]:bg-accent` | on, off, hover, focus, disabled (undo/redo at history ends) |
| Tooltip | `Tooltip` | — | text "Bold (Ctrl+B)", "⌘B" on Mac | — |
| Link popover | `Popover` + `Input` + `Button`s | outline / sm, default / sm | `w-80` | default, error hint, editing existing link |
| Editable area | `EditorContent` | — | `.note-prose` (same rules as `NoteView`) + `min-h-64 max-h-[60svh] overflow-y-auto px-3 py-2 outline-none` | empty (placeholder `text-muted-foreground`), typing |
| Save | `Button` | default / sm | spinner `animate-spin motion-reduce:animate-none` | default, saving (`aria-disabled`) |
| Cancel | `Button` | outline / sm | — | default |
| Save error | `Alert` destructive | — | above the buttons | limit, network, server, not found |

#### Accessibility

- **Contrast** — Toggle on state `accent` with `accent-foreground` icon (≥ 3:1 for the icon
  against `card`, measured in `nt-a11y`); placeholder uses `muted-foreground` (4.5:1 measured on
  `card` and `background`).
- **ARIA roles** — `role="toolbar"` with `aria-label` "Formatting" and `aria-controls` the editor;
  toggles expose `aria-pressed`; the editable area is ProseMirror's `contenteditable` with
  `role="textbox" aria-multiline="true" aria-labelledby=<body label>` and `aria-describedby` the
  body problem when present.
- **Keyboard navigation** — Title → toolbar (one tab stop, arrows move between buttons, Home/End)
  → editor → Cancel → Save. In the editor: the usual shortcuts (Ctrl/Cmd+B, I, Shift+S, E,
  Alt+2/3 for headings, Ctrl/Cmd+Shift+7/8, Ctrl/Cmd+K for the link popover). Tab inside a list
  indents (ListKeymap), elsewhere Tab leaves the editor, so focus is never trapped
  (WCAG 2.1.2). Esc in the link popover closes it and returns focus to the editor.

### Sidebar

- `NotebookTextIcon` entry "Notes" (`common:nav.notes`, th "บันทึก") after Lists; active on
  `/notes` and every path below it, as the other entries.

## Design Review

### Heuristics (Nielsen)

| # | Heuristic | Issues Found | Score (1–4) | Resolution |
|---|-----------|--------------|-------------|------------|
| 1 | Visibility of status | A search could seem to do nothing during the 250 ms pause and the request | 2 | The result line and a small spinner in the search box while the list re-reads |
| 3 | User control | Losing a long unsaved note by closing the sheet or picking another note | 4 | Discard changes dialog on every way out (close, Esc, Cancel, another note, links, back) plus `beforeunload` |
| 3 | User control | Deleting a note by mistake | 3 | Confirmation and a 5 s Undo that restores the same note |
| 4 | Consistency | Two ways to read a note (sheet, Notes page) | 2 | Same `NoteView`, same actions and same order in both; "Open in Notes" links the two |
| 5 | Error prevention | Pasting from a web page brings unsupported content | 2 | The schema drops it and keeps the text; the API refuses anything else, so what is shown is what is saved |
| 6 | Recognition over recall | Icon-only toolbar | 2 | Tooltips with names and shortcuts; standard icons |
| 8 | Minimalist design | Excerpts make a long list noisy | 1 | Two lines, muted, clamped |
| 9 | Error recovery | Save fails after long typing | 3 | The text stays in the form; the alert says what went wrong; Save can be pressed again |

Every score-3 and score-4 issue is resolved in the design above.

### Accessibility Audit

- **WCAG AA** — Every pair reuses tokens already measured (thesis, chains list, filter toolbar).
  New states go into `NT_STATES` for the axe and 360 px walkers in light, dark, Thai light and
  Thai dark: section filled, empty, error; sheet read, edit, new, link popover, discard dialog;
  Notes page with a note open, no note chosen, no notes, no results, not found, phone list, phone
  detail; delete dialog.
- **Keyboard flow** — Confirmed on paper for the section, the sheet, the Notes page, the toolbar
  (roving focus, no trap), the link popover and both dialogs. Automated in `nt-keyboard.spec.ts`.
