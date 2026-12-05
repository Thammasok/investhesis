import { i18n } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import type { CompanyParty, Party, Relation, RelationSnapshot } from './types'

export type RelationIntent = 'add-relation' | 'edit-relation' | 'delete-relation' | 'restore-relation' | 'edit-company' | 'link-company'
export type RelationField = 'name' | 'tickerText' | 'role' | 'criticality' | 'segment' | 'note' | 'from' | 'to'

export type RelationActionResult =
  | { intent: 'add-relation'; ok: true; relation: Relation; parties: Record<string, Party> }
  | { intent: 'edit-relation'; ok: true; relation: Relation }
  | { intent: 'delete-relation'; ok: true; snapshot: RelationSnapshot }
  | { intent: 'restore-relation'; ok: true }
  | { intent: 'edit-company'; ok: true; company: CompanyParty }
  | { intent: 'link-company'; ok: true; moved: number; merged: number; dropped: number }
  | {
      intent: RelationIntent
      ok: false
      message: string
      errors?: { field: RelationField; message: string }[]
      /** The stock, company or relation is gone: nothing more can be saved here. */
      gone?: boolean
      /** The pair is already recorded; the dialog offers to edit that relation. */
      exists?: { relationId: string }
      nameTaken?: boolean
    }

const INTENTS: readonly string[] = ['add-relation', 'edit-relation', 'delete-relation', 'restore-relation', 'edit-company', 'link-company']
export const isRelationIntent = (value: string): value is RelationIntent => INTENTS.includes(value)

const FIELDS: readonly RelationField[] = ['name', 'tickerText', 'role', 'criticality', 'segment', 'note', 'from', 'to']
const text = (form: FormData, key: string) => String(form.get(key) ?? '')

const failureText = (intent: RelationIntent) =>
  i18n.t(
    intent === 'delete-relation'
      ? 'relations:results.deleteFailed'
      : intent === 'restore-relation'
        ? 'relations:results.restoreFailed'
        : intent === 'edit-company'
          ? 'relations:company.failed'
          : intent === 'link-company'
            ? 'relations:link.failed'
            : 'relations:dialog.failed',
  )

/** Maps the form's `intent` to one API call. The dialogs send their JSON body as `payload`. */
export async function changeRelation(api: ApiClient, intent: RelationIntent, form: FormData): Promise<RelationActionResult> {
  const failed = failureText(intent)
  let body: unknown
  if (intent !== 'delete-relation' && intent !== 'link-company') {
    try {
      body = JSON.parse(text(form, 'payload'))
    } catch {
      return { intent, ok: false, message: failed }
    }
  }
  const relationId = encodeURIComponent(text(form, 'relationId'))
  const companyId = encodeURIComponent(text(form, 'companyId'))
  try {
    switch (intent) {
      case 'add-relation': {
        const r = await api.post<{ relation: Relation; parties: Record<string, Party> }>('/relations', { body })
        return { intent, ok: true, ...r }
      }
      case 'edit-relation':
        return { intent, ok: true, relation: (await api.patch<{ relation: Relation }>(`/relations/${relationId}`, { body })).relation }
      case 'delete-relation':
        return { intent, ok: true, snapshot: (await api.delete<{ snapshot: RelationSnapshot }>(`/relations/${relationId}`)).snapshot }
      case 'restore-relation':
        await api.post('/relations/restore', { body })
        return { intent, ok: true }
      case 'edit-company':
        return { intent, ok: true, company: (await api.patch<{ company: CompanyParty }>(`/outside-companies/${companyId}`, { body })).company }
      case 'link-company': {
        const r = await api.post<{ moved: number; merged: number; dropped: number }>(`/outside-companies/${companyId}/link`, { body: { stockId: text(form, 'stockId') } })
        return { intent, ok: true, ...r }
      }
    }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    if (error.status === 404) return { intent, ok: false, gone: true, message: i18n.t(intent === 'edit-company' ? 'relations:company.gone' : 'relations:dialog.gone') }
    if (error.status === 409) {
      const b = error.body as { existingRelationId?: unknown } | null
      if (error.code === 'relation_exists' && typeof b?.existingRelationId === 'string') {
        return { intent, ok: false, message: i18n.t('relations:dialog.exists'), exists: { relationId: b.existingRelationId } }
      }
      if (error.code === 'company_name_taken') return { intent, ok: false, nameTaken: true, message: i18n.t('relations:company.nameTaken') }
      if (error.code === 'restore_conflict') return { intent, ok: false, message: i18n.t('relations:results.restoreFailed') }
      return { intent, ok: false, message: i18n.t('relations:dialog.limit') }
    }
    if (error.status === 400) {
      const errors = error.errors.flatMap((e) => {
        const field = FIELDS.find((f) => e.path === f || e.path.endsWith(`.${f}`))
        return field ? [{ field, message: serverMessageText(e.message, i18n.t) }] : []
      })
      if (errors.length > 0) return { intent, ok: false, errors, message: failed }
    }
    return { intent, ok: false, message: failed }
  }
}
