import { i18n } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import type { CeoYear } from './types'

export type CeoIntent = 'add-ceo-year' | 'edit-ceo-year' | 'delete-ceo-year' | 'restore-ceo-year'
export type CeoField = 'year' | 'ceoName' | 'style' | 'note'

export type CeoActionResult =
  | { intent: CeoIntent; ok: true; entry: CeoYear }
  | {
      intent: CeoIntent
      ok: false
      /** For the form `Alert` when no field can carry it. */
      message: string
      /** Problems the server pointed at a field. */
      errors?: { field: CeoField; message: string }[]
      /** 409 `ceo_year_exists`: the row that already holds the year (the dialog and the Undo toast name it). */
      existingId?: string
      /** The stock (or, when editing, the entry) is gone: nothing more can be saved here. */
      gone?: boolean
    }

export const isCeoIntent = (value: string): value is CeoIntent =>
  value === 'add-ceo-year' || value === 'edit-ceo-year' || value === 'delete-ceo-year' || value === 'restore-ceo-year'

const FIELDS: readonly CeoField[] = ['year', 'ceoName', 'style', 'note']

const text = (form: FormData, key: string) => String(form.get(key) ?? '')

/**
 * POSTs a new row or PATCHes the changed fields of one, DELETEs one, or restores a deleted one. The dialog sends
 * its JSON body as `payload`, so the action stays a thin pass-through: the server validates again.
 */
export async function changeCeoYear(api: ApiClient, stockId: string, intent: CeoIntent, form: FormData): Promise<CeoActionResult> {
  const base = `/stocks/${encodeURIComponent(stockId)}/ceo-years`
  const failed = i18n.t(
    intent === 'delete-ceo-year' ? 'ceo:results.deleteFailed' : intent === 'restore-ceo-year' ? 'ceo:results.restoreFailed' : 'ceo:results.saveFailed',
  )
  let body: unknown
  if (intent !== 'delete-ceo-year') {
    try {
      body = JSON.parse(text(form, 'payload'))
    } catch {
      return { intent, ok: false, message: failed }
    }
  }
  const entryPath = `${base}/${encodeURIComponent(text(form, 'ceoYearId'))}`
  try {
    const entry =
      intent === 'add-ceo-year'
        ? await api.post<CeoYear>(base, { body })
        : intent === 'edit-ceo-year'
          ? await api.patch<CeoYear>(entryPath, { body })
          : intent === 'delete-ceo-year'
            ? (await api.delete<{ snapshot: CeoYear }>(entryPath)).snapshot
            : await api.post<CeoYear>(`${base}/restore`, { body })
    return { intent, ok: true, entry }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    // Adding can only miss the stock; the other intents cannot tell the row from the stock (the API says not_found for both).
    if (error.status === 404) return { intent, ok: false, gone: true, message: i18n.t(intent === 'add-ceo-year' ? 'ceo:stockGone' : 'ceo:entryGone') }
    if (error.status === 409 && error.code === 'ceo_year_exists') {
      const existingId = typeof error.body === 'object' && error.body !== null ? (error.body as { existingId?: unknown }).existingId : undefined
      return { intent, ok: false, message: failed, ...(typeof existingId === 'string' ? { existingId } : {}) }
    }
    if (error.status === 400 && (intent === 'add-ceo-year' || intent === 'edit-ceo-year')) {
      const errors = error.errors.flatMap((e) => {
        const field = FIELDS.find((f) => f === e.path)
        return field
          ? [{ field, message: i18n.t('stocks:form.problem', { field: i18n.t(`ceo:fields.${field}`), message: serverMessageText(e.message, i18n.t) }) }]
          : []
      })
      if (errors.length > 0) return { intent, ok: false, errors, message: failed }
    }
    return { intent, ok: false, message: failed }
  }
}
