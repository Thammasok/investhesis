---
version: 1.0
status: approved
date: 2026-12-11
source: owner request 2026-12-11 (notes on the stock page, Tiptap editor, Notes menu)
---

# Requirements: Stock Notes

The investor writes free-form rich-text notes about a stock (research, earnings call notes, meeting
notes, ideas) on the stock's page, and reads every note of every stock in one place: a **Notes**
page in the sidebar with the list of notes on the left and the open note on the right. Notes are
written in a Tiptap editor. They sit beside the [Thesis log](../../thesis-log/v1.0/requirements.md),
which stays as it is: thesis entries are dated, typed decisions (buy, sell, update, review); notes
are untyped working notes with formatting.

It builds on [Stock Detail Tabs v1.0](../../stock-detail-tabs/v1.0/dev-plan.md) (the Overview tab
of the stock page) and adds notes to the JSON backup after
[Financials v1.0](../../financials/v1.0/requirements.md) (`BackupV10`).

## Decisions taken for this slice

- **Notes are a section of the Overview tab** (owner, 2026-12-11), not a tab of their own.
- **A note can be created, read, edited, deleted (with Undo) and pinned** (owner, 2026-12-11).
  Pinned notes come first in both lists.
- **The Notes page reads, searches, edits, pins and deletes** every note (owner, 2026-12-11). A new
  note is created only from a stock's page: every note belongs to exactly one stock. Notes not tied
  to a stock are out of scope.
- **The editor has core text formatting only** (owner, 2026-12-11): headings, bold, italic,
  strike, bullet and numbered lists, quote, inline code, code block, links, horizontal rule, undo
  and redo. No images, tables or task lists (so no file storage).
- **Thesis entries stay plain text and are not migrated** (owner, 2026-12-11).

## Actors

- **Investor (owner)** — the signed-in user. Notes are private to their account, like every other
  row ([NFR-003](#nfr-003)).

## Use Cases

### UC-001

**Write a note on a stock** — On a stock's page (Overview tab) the investor adds a note: gives it
a title, writes the body with formatting, and saves it.

### UC-002

**Read a stock's notes** — On a stock's page the investor sees that stock's notes (pinned first,
then most recently edited) and opens one to read it in full.

### UC-003

**Browse every note** — From the sidebar's Notes entry the investor sees every note of every
stock in a list on the left, picks one, and reads it on the right; they search the list by text
or narrow it to one stock.

### UC-004

**Keep a note current** — From the stock page or the Notes page the investor edits a note, pins
or unpins it, or deletes it with a short chance to undo.

### UC-005

**Keep a copy** — The investor downloads the JSON backup and finds their notes in it.

## Functional Requirements

### FR-001

The system SHALL let the investor add a note to a saved stock with these fields:

| Field | Rule |
|---|---|
| Title | Required plain text, 1 to 120 characters after trimming; no line breaks. |
| Body | Rich text written in a Tiptap editor with the formatting of [FR-002](#fr-002). May be empty. At most 50,000 characters of text, and at most 200 KB stored. |

Lengths count characters (Unicode code points), as the rest of the app does. A stock holds at most
500 notes and an investor at most 5,000 ([OQ-1](#oq-1)).

### FR-002

The system SHALL offer exactly this formatting in the editor, each from a toolbar button with a
visible tooltip and the usual keyboard shortcut: heading levels 2 and 3, bold, italic, strike,
bullet list, numbered list, quote, inline code, code block, link (add, edit, remove), horizontal
rule, undo and redo. Pasted content SHALL keep only this formatting; anything else (images,
tables, colours, fonts, scripts) is dropped and its text kept.

### FR-003

The system SHALL accept a link only with an `http`, `https` or `mailto` address, and SHALL open a
link in a note in a new tab without passing the app's address or window to the linked page.

### FR-004

The system SHALL show a **Notes** section on the Overview tab of the stock page that lists the
stock's notes, pinned first, then by last edit, newest first. Each item shows its title, a pin
mark when pinned, the date it was last edited, and the first line or so of its text. The section
shows how many notes the stock has and an Add note action.

### FR-005

The system SHALL let the investor open a note from the stock page and read it in full, with its
formatting, without leaving the stock page, and SHALL link from there to the same note on the
Notes page.

### FR-006

The system SHALL show an empty state in the Notes section when the stock has no notes, with the
action to add the first one.

### FR-007

The system SHALL add a **Notes** entry to the sidebar that opens the Notes page (`/notes`). The
page SHALL show every note of the investor in a list on the left, pinned first, then by last edit,
newest first; each item shows its title, the stock's ticker and name, a pin mark when pinned, the
date it was last edited and the first line or so of its text. Selecting an item SHALL show the
whole note on the right, with a link to its stock's page.

### FR-008

The system SHALL keep the open note in the page address, so a link or a reload opens the same
note, and SHALL show a note that says so (with the list still shown) when the address names a
note that does not exist or is not the investor's.

### FR-009

The system SHALL let the investor search the Notes page list by text that appears in a note's
title, body, or its stock's ticker or name (case-insensitive), and narrow the list to one stock.
Search and stock are kept in the address, and changing them SHALL not lose the open note when it
still matches.

### FR-010

The system SHALL show an empty state on the Notes page when the investor has no notes (saying
notes are added from a stock's page, with a link to the stocks), and a no-results state with a
Clear action when the search or stock filter matches nothing.

### FR-011

The system SHALL, below 768 px, show the Notes page as the list alone; selecting a note shows the
note alone with a Back action to the list, and the address still names the note.

### FR-012

The system SHALL let the investor edit a note's title and body under the rules of
[FR-001](#fr-001), from the stock page and from the Notes page. A note shows "Edited" with its
last-edit date when it was changed after it was created; saving an edit that changes nothing
SHALL not mark the note as edited or move it in the lists.

### FR-013

The system SHALL warn before the investor leaves a note with unsaved changes (closing the editor,
picking another note, following a link or using browser navigation inside the app), with the
choices to keep editing or discard the changes.

### FR-014

The system SHALL let the investor pin and unpin a note from both pages. Pinning SHALL not count as
an edit (no "Edited" mark, the last-edit date does not move).

### FR-015

The system SHALL let the investor delete a note from both pages after a confirmation, and SHALL
offer an Undo for 5 seconds after the delete that restores the same note (same title, body, pin,
dates and edited mark), as thesis entries do.

### FR-016

The system SHALL delete a stock's notes when the stock is deleted, and the delete confirmation
SHALL say how many notes will be deleted with it when there are any.

### FR-017

The system SHALL keep the stock page usable while notes load or fail to load: the stock's other
sections still show, and the Notes section shows its own loading state and an error with a Retry
action. The Notes page shows its own loading and error states the same way.

### FR-018

The system SHALL show a title problem next to the title field, keep what the investor typed when a
save fails (validation, limit, network or server error) and say what went wrong. A note or stock
that no longer exists answers as not found, and the page says so.

### FR-019

The system SHALL include every note in the JSON backup (`GET /exports/backup.json`) as a new
backup format version (`BackupV11`): each note with its id, stock id, title, body in its stored
form, its plain text, pin state, created and updated times, and no user id. The CSV backup and the
stock CSV export are unchanged, and the CSV import reads no notes.

### FR-020

The system SHALL show every text of both pages, the toolbar and its tooltips in English and Thai
(the app's two languages). A note's own text is shown as typed in either language.

## Non-Functional Requirements

### NFR-001

**Performance** — With 5,000 notes, the Notes page list SHALL show within 1 s (p95) after the page
is opened; the list SHALL update within 500 ms (p95) after the investor stops typing a search, and
within 300 ms (p95) after the stock filter changes; `GET /notes?q=` SHALL answer within 150 ms
(p95) at the API; opening a note from the list SHALL show it within 300 ms (p95). Saving a note
SHALL answer within 500 ms (p95) at the API. (Revised 2026-12-11 with the design: search runs on
the server, [ADR-004](design.md#key-decisions).)

### NFR-002

**Bundle size** — The Tiptap editor SHALL load in its own chunk only when a note is opened or
edited, not in the entry chunk; the entry chunk SHALL grow by at most 2 KB gzip.

### NFR-003

**Privacy** — Every note carries the investor's user id, and an investor reads and writes only
their own notes; another investor's note or stock answers as not found. A note's title and text
never reach a log line, a third party or the page address (search text is in the address only on
the Notes page, as on the other filter pages).

### NFR-004

**Security** — A note's body is stored as structured editor data (not HTML) and checked by the API
against the allowed formatting of [FR-002](#fr-002); anything else is refused. A note is never
rendered through raw HTML, so no typed or pasted text can run script or load a resource.

### NFR-005

**Accessibility** — Both pages meet WCAG 2.2 AA in light and dark themes and in Thai: the list is
keyboard navigable, the editor has a labelled toolbar whose buttons say whether they are on, focus
moves to the opened note and back to its list item, and changes are announced.

### NFR-006

**Responsiveness** — Both pages work without sideways page scrolling from 360 px wide.

## Constraints

- Stack as in `CLAUDE.md`: React SPA (`apps/web`), Fastify API (`apps/api`), schema by Supabase
  CLI migration in the `app` schema, Drizzle for queries, shared rules in `@investhesis/domain`.
- The editor is Tiptap (owner, 2026-12-11), pinned to an exact version as the app's other large
  libraries are.
- Depends on Stock Detail Tabs v1.0 (the Overview tab) and on Financials v1.0 for the backup
  version number.

## Out of Scope

- Notes not tied to a stock, notes on more than one stock, and creating a note from the Notes page.
- Images, attachments, tables, task lists, mentions, colours and fonts in notes.
- Revision history, autosave and drafts, shared or collaborative editing.
- Notes in the stock CSV export, the CSV import or the stocks table; tags or folders for notes.
- Migrating or merging thesis entries into notes.

## Open Questions

### OQ-1

Resolved (owner, 2026-12-11): title 120 characters, body 50,000 characters / 200 KB, 500 notes
per stock and 5,000 per investor.

### OQ-2

Resolved (owner, 2026-12-11): the Notes section is in the Overview tab's main column under
Relations; the Thesis stays in the side column. Below `lg` it comes after Relations, before Thesis.
