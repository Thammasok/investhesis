import { emptyNoteDoc, NOTE_LIMITS, NoteInput, type Note, type NoteDocType } from '@investhesis/domain'
import { ruleOf } from '@/i18n/messages'
import type { NoteField, NoteProblem } from './note-actions'

export type NoteValues = { title: string; body: NoteDocType }
export type NoteProblems = Partial<Record<NoteField, NoteProblem>>

/** One line, at most 120 code points: what a title field keeps of typed or pasted text. */
export const cutTitle = (value: string): string => [...value.replace(/[\r\n]+/g, ' ')].slice(0, NOTE_LIMITS.title).join('')

/** A document with the keys in a fixed order, so the server's stored copy and the editor's compare equal. */
const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value !== null && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value as Record<string, unknown>)
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
            .map(([k, v]) => [k, canonical(v)]),
        )
      : value

export const sameDoc = (a: NoteDocType, b: NoteDocType): boolean => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

/** Checks the whole form with the domain schema; a problem is a catalogue key. */
export function checkValues(values: NoteValues): { ok: true; value: NoteInput } | { ok: false; problems: NoteProblems } {
  const parsed = NoteInput.safeParse({ title: values.title, body: values.body })
  if (parsed.success) return { ok: true, value: parsed.data }
  const problems: NoteProblems = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (field === 'title') problems.title ??= values.title.trim() === '' ? 'titleRequired' : 'titleLength'
    else if (field === 'body') {
      const rule = ruleOf(issue.message)?.rule
      problems.body ??= rule === 'noteTooLong' ? 'bodyTooLong' : rule === 'noteTooLarge' ? 'bodyTooLarge' : 'bodyInvalid'
    }
  }
  return { ok: false, problems }
}

export const createBody = (value: NoteInput): { title: string; body: NoteDocType } => ({ title: value.title, body: value.body })

/** Only the fields that differ from the stored note; `{}` means nothing to send. */
export function patchBody(original: Note, values: NoteValues): { title?: string; body?: NoteDocType } {
  const out: { title?: string; body?: NoteDocType } = {}
  if (values.title.trim() !== original.title) out.title = values.title.trim()
  if (!sameDoc(values.body, original.body)) out.body = values.body
  return out
}

export const isEmptyDoc = (doc: NoteDocType): boolean => sameDoc(doc, emptyNoteDoc)

/** Whether the form holds anything the stored note (or an empty new note) does not. */
export const isDirty = (original: Note | null, values: NoteValues): boolean =>
  original ? Object.keys(patchBody(original, values)).length > 0 : values.title.trim() !== '' || !isEmptyDoc(values.body)
