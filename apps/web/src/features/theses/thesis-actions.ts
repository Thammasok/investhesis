import { i18n } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import type { Thesis } from './types'

export type ThesisIntent = 'add-thesis' | 'edit-thesis' | 'delete-thesis' | 'restore-thesis'
export type ThesisField = 'type' | 'date' | 'note' | 'targetPrice' | 'invalidation'

export type ThesisActionResult =
  | { intent: ThesisIntent; ok: true; thesis: Thesis }
  | {
      intent: ThesisIntent
      ok: false
      /** For the form `Alert` when no field can carry it. */
      message: string
      /** Problems the server pointed at a field. */
      errors?: { field: ThesisField; message: string }[]
      /** The stock (or, when editing, the entry) is gone: nothing more can be saved here. */
      gone?: boolean
    }

export const isThesisIntent = (value: string): value is ThesisIntent =>
  value === 'add-thesis' || value === 'edit-thesis' || value === 'delete-thesis' || value === 'restore-thesis'

const FIELDS: readonly ThesisField[] = ['type', 'date', 'note', 'targetPrice', 'invalidation']

const fieldLabel = (field: ThesisField) => i18n.t(field === 'date' ? 'theses:fields.dateServer' : `theses:fields.${field}`)

const text = (form: FormData, key: string) => String(form.get(key) ?? '')

/**
 * POSTs a new entry or PATCHes the changed fields of one. The dialog sends the JSON body as `payload`, so the
 * action stays a thin pass-through: the server validates again and its field errors come back by field.
 */
export async function changeThesis(api: ApiClient, stockId: string, intent: ThesisIntent, form: FormData): Promise<ThesisActionResult> {
  const base = `/stocks/${encodeURIComponent(stockId)}/theses`
  const failed = i18n.t(
    intent === 'delete-thesis' ? 'theses:results.deleteFailed' : intent === 'restore-thesis' ? 'theses:results.restoreFailed' : 'theses:results.saveFailed',
  )
  let body: unknown
  if (intent !== 'delete-thesis') {
    try {
      body = JSON.parse(text(form, 'payload'))
    } catch {
      return { intent, ok: false, message: failed }
    }
  }
  const entryPath = `${base}/${encodeURIComponent(text(form, 'thesisId'))}`
  try {
    const thesis =
      intent === 'add-thesis'
        ? await api.post<Thesis>(base, { body })
        : intent === 'edit-thesis'
          ? await api.patch<Thesis>(entryPath, { body })
          : intent === 'delete-thesis'
            ? await api.delete<Thesis>(entryPath)
            : await api.post<Thesis>(`${base}/restore`, { body })
    return { intent, ok: true, thesis }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    // Adding can only miss the stock; the other intents cannot tell the entry from the stock (the API says not_found for both).
    if (error.status === 404) return { intent, ok: false, gone: true, message: i18n.t(intent === 'add-thesis' ? 'theses:stockGone' : 'theses:entryGone') }
    if (error.status === 400 && (intent === 'add-thesis' || intent === 'edit-thesis')) {
      const errors = error.errors.flatMap((e) => {
        const field = FIELDS.find((f) => f === e.path)
        return field ? [{ field, message: i18n.t('stocks:form.problem', { field: fieldLabel(field), message: serverMessageText(e.message, i18n.t) }) }] : []
      })
      if (errors.length > 0) return { intent, ok: false, errors, message: failed }
    }
    return { intent, ok: false, message: failed }
  }
}
