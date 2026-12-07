import type { Transaction } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import { formatDay } from '@/lib/format-date'
import { isLanguage } from '@/i18n/i18n'
import { FIELD_ORDER, type TransactionField } from './transaction-form-model'

export type TransactionIntent = 'add-transaction' | 'edit-transaction' | 'delete-transaction' | 'restore-transaction'

export type TransactionActionResult =
  | { intent: TransactionIntent; ok: true; transaction: Transaction }
  | {
      intent: TransactionIntent
      ok: false
      /** For the form or dialog alert when no field carries it. */
      message: string
      errors?: { field: TransactionField; message: string }[]
      /** The stock or the trade is gone: nothing more can be saved here. */
      gone?: boolean
      /** The server's refusal, so the dialog can tell a delete that a later sell blocks. */
      code?: 'negative_position' | 'currency_mismatch' | 'transaction_limit'
    }

export const isTransactionIntent = (value: string): value is TransactionIntent =>
  value === 'add-transaction' || value === 'edit-transaction' || value === 'delete-transaction' || value === 'restore-transaction'

const text = (form: FormData, key: string) => String(form.get(key) ?? '')
const extension = (body: unknown, key: string): string => {
  const value = body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : undefined
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/** POST, PATCH, DELETE or restore one trade. The dialog sends its JSON body as `payload`; the server validates again. */
/**
 * Interim until the portfolio picker (portfolios T-008): a new trade goes to the investor's first portfolio
 * by name once they have one; with none the API creates Main itself.
 */
async function withPortfolio(api: ApiClient, body: unknown): Promise<unknown> {
  if (typeof body !== 'object' || body === null || 'portfolioId' in body) return body
  const { items } = await api.get<{ items: { id: string }[] }>('/portfolios')
  const first = items[0]
  return first ? { ...body, portfolioId: first.id } : body
}

export async function changeTransaction(api: ApiClient, stockId: string, intent: TransactionIntent, form: FormData): Promise<TransactionActionResult> {
  const base = `/stocks/${encodeURIComponent(stockId)}/transactions`
  const failed = i18n.t(
    intent === 'delete-transaction' ? 'shares:delete.failed' : intent === 'restore-transaction' ? 'shares:results.restoreFailed' : 'shares:errors.saveFailed',
  )
  let body: unknown
  if (intent !== 'delete-transaction') {
    try {
      body = JSON.parse(text(form, 'payload'))
    } catch {
      return { intent, ok: false, message: failed }
    }
  }
  const entryPath = `${base}/${encodeURIComponent(text(form, 'transactionId'))}`
  try {
    if (intent === 'delete-transaction') {
      const out = await api.delete<{ snapshot: Transaction }>(entryPath)
      return { intent, ok: true, transaction: out.snapshot }
    }
    const out =
      intent === 'add-transaction'
        ? await api.post<{ transaction: Transaction }>(base, { body: await withPortfolio(api, body) })
        : intent === 'edit-transaction'
          ? await api.patch<{ transaction: Transaction }>(entryPath, { body })
          : await api.post<{ transaction: Transaction }>(`${base}/restore`, { body })
    return { intent, ok: true, transaction: out.transaction }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    if (error.status === 404) {
      return { intent, ok: false, gone: true, message: i18n.t(intent === 'add-transaction' ? 'shares:errors.stockGone' : 'shares:errors.gone') }
    }
    if (error.status === 400 && (intent === 'add-transaction' || intent === 'edit-transaction')) {
      const errors = error.errors.flatMap((e) => {
        const field = FIELD_ORDER.find((f) => f === e.path)
        return field ? [{ field, message: i18n.t('stocks:form.problem', { field: i18n.t(`shares:fields.${field}`), message: serverMessageText(e.message, i18n.t) }) }] : []
      })
      if (errors.length > 0) return { intent, ok: false, errors, message: failed }
    }
    if (error.status === 409) {
      const lng = isLanguage(i18n.language) ? i18n.language : 'en'
      if (error.code === 'negative_position') {
        const date = formatDay(extension(error.body, 'date'), lng)
        if (intent === 'delete-transaction') return { intent, ok: false, code: 'negative_position', message: i18n.t('shares:delete.blocked', { date }) }
        return { intent, ok: false, code: 'negative_position', message: i18n.t('shares:errors.negativeServer', { date }), errors: [{ field: 'shares', message: i18n.t('shares:errors.negativeServer', { date }) }] }
      }
      if (error.code === 'currency_mismatch') {
        const message = i18n.t('shares:errors.currencyMismatch', { currency: extension(error.body, 'currency') })
        return { intent, ok: false, code: 'currency_mismatch', message, errors: [{ field: 'currency', message }] }
      }
      if (error.code === 'transaction_limit') {
        return { intent, ok: false, code: 'transaction_limit', message: i18n.t('shares:section.limit', { limit: Number(extension(error.body, 'limit')) || 1000 }) }
      }
    }
    return { intent, ok: false, message: failed }
  }
}
