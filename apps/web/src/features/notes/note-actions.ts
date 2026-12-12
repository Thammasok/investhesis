import type { Note } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { ruleOf } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'

export type NoteIntent = 'add-note' | 'edit-note' | 'pin-note' | 'delete-note' | 'restore-note'
export type NoteField = 'title' | 'body'
/** The problem keys of `notes:form.problems`, kept as keys so a shown problem follows a language switch. */
export type NoteProblem = 'titleRequired' | 'titleLength' | 'bodyTooLong' | 'bodyTooLarge' | 'bodyInvalid'

export type NoteActionResult =
  | { intent: Exclude<NoteIntent, 'pin-note'>; ok: true; note: Note }
  | { intent: 'pin-note'; ok: true; id: string; pinned: boolean }
  | {
      intent: NoteIntent
      ok: false
      /** For the form `Alert` when no field can carry it. */
      message: string
      /** Problems the server pointed at a field. */
      errors?: { field: NoteField; problem: NoteProblem }[]
      /** The stock (or the note) is gone: nothing more can be saved here. */
      gone?: boolean
    }

export const isNoteIntent = (value: string): value is NoteIntent =>
  value === 'add-note' || value === 'edit-note' || value === 'pin-note' || value === 'delete-note' || value === 'restore-note'

const text = (form: FormData, key: string) => String(form.get(key) ?? '')

const problemOf = (field: NoteField, message: string, code?: string): NoteProblem => {
  const rule = code === 'note_too_long' ? 'noteTooLong' : code === 'note_too_large' ? 'noteTooLarge' : ruleOf(message)?.rule
  if (field === 'title') return rule === 'required' ? 'titleRequired' : 'titleLength'
  return rule === 'noteTooLong' ? 'bodyTooLong' : rule === 'noteTooLarge' ? 'bodyTooLarge' : 'bodyInvalid'
}

/**
 * POSTs a new note, PATCHes the changed fields of one, pins, deletes or restores. The form sends its JSON body as
 * `payload`, so the action stays a thin pass-through: the server validates again and its field errors come back by field.
 */
export async function changeNote(api: ApiClient, stockId: string, intent: NoteIntent, form: FormData): Promise<NoteActionResult> {
  const failed = i18n.t(
    intent === 'delete-note' ? 'notes:results.deleteFailed' : intent === 'restore-note' ? 'notes:results.restoreFailed' : intent === 'pin-note' ? 'notes:results.pinFailed' : 'notes:results.saveFailed',
  )
  let body: unknown
  if (intent !== 'delete-note') {
    try {
      body = JSON.parse(text(form, 'payload'))
    } catch {
      return { intent, ok: false, message: failed }
    }
  }
  const notePath = `/notes/${encodeURIComponent(text(form, 'noteId'))}`
  try {
    if (intent === 'pin-note') {
      const done = await api.put<{ id: string; pinned: boolean }>(`${notePath}/pin`, { body })
      return { intent, ok: true, id: done.id, pinned: done.pinned }
    }
    const note =
      intent === 'add-note'
        ? await api.post<Note>(`/stocks/${encodeURIComponent(stockId)}/notes`, { body })
        : intent === 'edit-note'
          ? await api.patch<Note>(notePath, { body })
          : intent === 'delete-note'
            ? (await api.delete<{ snapshot: Note }>(notePath)).snapshot
            : await api.post<Note>('/notes/restore', { body })
    return { intent, ok: true, note }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    if (error.status === 0) return { intent, ok: false, message: i18n.t('problems:network_error') }
    if (error.status === 404) return { intent, ok: false, gone: true, message: i18n.t('notes:results.gone') }
    if (error.status === 409 && error.code === 'note_limit') {
      const b = error.body as { scope?: string; limit?: number }
      const count = typeof b.limit === 'number' ? b.limit : 0
      const key = b.scope === 'investor' ? 'notes:results.limitInvestor' : b.scope === 'stock' ? 'notes:results.limitStock' : 'problems:note_limit'
      return { intent, ok: false, message: i18n.t(key, { count }) }
    }
    if (error.status === 400 && (intent === 'add-note' || intent === 'edit-note')) {
      const errors = error.errors.flatMap((e) => {
        const field = e.path === 'title' ? 'title' : e.path === 'body' || e.path.startsWith('body.') ? 'body' : undefined
        return field ? [{ field, problem: problemOf(field, e.message, e.code) } as const] : []
      })
      if (errors.length > 0) return { intent, ok: false, errors, message: failed }
    }
    return { intent, ok: false, message: failed }
  }
}
