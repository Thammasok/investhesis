export type { Note, NoteDocType, NoteSummary } from '@investhesis/domain'

/** What the note sheet reads on its own, bound to the API client (the loader's `noteReads`). */
export type NoteReads = { get: (id: string) => Promise<import('@investhesis/domain').Note> }
