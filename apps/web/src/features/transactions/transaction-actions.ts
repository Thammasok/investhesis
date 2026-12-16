import type { Transaction } from '@investhesis/domain'
import { shortText } from '@/features/cash/cash-data'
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
      code?: 'negative_position' | 'currency_mismatch' | 'portfolio_currency_unset' | 'transaction_limit' | 'portfolio_gone' | 'insufficient_cash'
      /** For `negative_position`: the portfolio that would go below 0 and the day, so the dialog can name it. */
      portfolioId?: string
      date?: string
      /** For `currency_mismatch`: the currency of the stock's other trades, so the dialog can word the pick-time sentence. */
      logCurrency?: string
      /** For `insufficient_cash`: the currency that would go below zero, the first day and by how much. */
      short?: { currency: 'USD' | 'THB'; date: string; missing: string }
    }

export const isTransactionIntent = (value: string): value is TransactionIntent =>
  value === 'add-transaction' || value === 'edit-transaction' || value === 'delete-transaction' || value === 'restore-transaction'

const text = (form: FormData, key: string) => String(form.get(key) ?? '')
const extension = (body: unknown, key: string): string => {
  const value = body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : undefined
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/** POST, PATCH, DELETE or restore one trade. The dialog sends its JSON body as `payload`; the server validates again. */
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
        ? await api.post<{ transaction: Transaction }>(base, { body: body })
        : intent === 'edit-transaction'
          ? await api.patch<{ transaction: Transaction }>(entryPath, { body })
          : await api.post<{ transaction: Transaction }>(`${base}/restore`, { body })
    return { intent, ok: true, transaction: out.transaction }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    if (error.status === 404 && extension(error.body, 'field') === 'portfolioId') {
      const message = i18n.t('shares:errors.portfolioGone')
      return { intent, ok: false, code: 'portfolio_gone', message, errors: [{ field: 'portfolio', message }] }
    }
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
        const portfolioId = extension(error.body, 'portfolioId')
        return { intent, ok: false, code: 'negative_position', ...(portfolioId ? { portfolioId } : {}), date: extension(error.body, 'date'), message: i18n.t('shares:errors.negativeServer', { date }), errors: [{ field: 'shares', message: i18n.t('shares:errors.negativeServer', { date }) }] }
      }
      if (error.code === 'currency_mismatch') {
        const message = i18n.t('shares:errors.currencyMismatch', { currency: extension(error.body, 'currency') })
        return { intent, ok: false, code: 'currency_mismatch', logCurrency: extension(error.body, 'currency'), message, errors: [{ field: 'portfolio', message }] }
      }
      if (error.code === 'portfolio_currency_unset') {
        // The dialog words it with the portfolio's name, which it knows and the answer does not carry.
        const portfolioId = extension(error.body, 'portfolioId')
        const message = i18n.t('shares:dialog.portfolioUnset', { name: '' })
        return { intent, ok: false, code: 'portfolio_currency_unset', ...(portfolioId ? { portfolioId } : {}), message, errors: [{ field: 'portfolio', message }] }
      }
      if (error.code === 'insufficient_cash') {
        const currency = extension(error.body, 'currency') === 'THB' ? 'THB' : 'USD'
        const short = { currency, date: extension(error.body, 'date'), missing: extension(error.body, 'missing') } as const
        const portfolioId = extension(error.body, 'portfolioId')
        return { intent, ok: false, code: 'insufficient_cash', ...(portfolioId ? { portfolioId } : {}), short, message: shortText(short) }
      }
      if (error.code === 'transaction_limit') {
        return { intent, ok: false, code: 'transaction_limit', message: i18n.t('shares:section.limit', { limit: Number(extension(error.body, 'limit')) || 1000 }) }
      }
    }
    return { intent, ok: false, message: failed }
  }
}
