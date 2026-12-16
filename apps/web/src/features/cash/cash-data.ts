import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router'
import { i18n, isLanguage } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'
import { formatDay } from '@/lib/format-date'
import { amountText } from './cash-model'
import type { CashField } from './cash-form-model'
import type { CashRead, CashSnapshot } from './cash-types'
import type { CashReader } from './use-portfolio-cash'

/** What the `/portfolios/:id` cash route holds: the read is not awaited, so a failure is the Cash tab's own error, never the route's. */
export type CashPageData = { cash: Promise<CashRead> }

export const createCashLoader =
  (api: ApiClient) =>
  ({ params }: LoaderFunctionArgs): CashPageData => {
    const cash = api.get<CashRead>(`/portfolios/${encodeURIComponent(params.id ?? '')}/cash`)
    // The tab reads it later; until then a rejection must not count as unhandled.
    cash.catch(() => undefined)
    return { cash }
  }

/** One portfolio's cash log, read on demand by the trade dialog and the first-buy card. */
export const cashReader =
  (api: ApiClient): CashReader =>
  (portfolioId) =>
    api.get<CashRead>(`/portfolios/${encodeURIComponent(portfolioId)}/cash`)

export type CashIntent = 'add-cash' | 'edit-cash' | 'delete-cash' | 'restore-cash'
export const isCashIntent = (value: unknown): value is CashIntent => value === 'add-cash' || value === 'edit-cash' || value === 'delete-cash' || value === 'restore-cash'

/** A JSON body for `fetcher.submit`. */
export const asJson = (body: unknown): never => body as never

/** What the dialogs get back. Problems the investor can act on are data; anything else reaches the error page. */
export type CashActionResult =
  | { intent: 'add-cash' | 'edit-cash' | 'restore-cash'; ok: true; entry: CashSnapshot }
  | { intent: 'delete-cash'; ok: true; snapshot: CashSnapshot }
  | {
      intent: CashIntent
      ok: false
      message: string
      errors?: { field: CashField; message: string }[]
      /** The entry or portfolio is gone: nothing more can be saved here. */
      gone?: true
      /** `409 insufficient_cash`: the currency that would go below zero, the first day and by how much. */
      short?: { currency: 'USD' | 'THB'; date: string; missing: string }
      code?: 'insufficient_cash' | 'portfolio_currency_unset' | 'dividend_stock_not_in_portfolio' | 'cash_entry_limit' | 'cash_entry_exists'
    }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const bodyOf = (error: ApiError): Record<string, unknown> => (isRecord(error.body) ? error.body : {})

const FIELD_OF: Record<string, CashField> = { date: 'date', time: 'time', currency: 'currency', from: 'currency', amount: 'amount', rate: 'rate', stockId: 'stock', note: 'note' }

/** The sentence of a refused write: currency, first day and the amount missing. */
export function shortText(short: { currency: string; date: string; missing: string }): string {
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  return i18n.t('cash:problem.short', { currency: short.currency, date: formatDay(short.date, lng), amount: amountText(short.missing) })
}

function failure(intent: CashIntent, error: ApiError): CashActionResult {
  const b = bodyOf(error)
  const saveFailed = i18n.t(intent === 'delete-cash' ? 'cash:delete.failed' : intent === 'restore-cash' ? 'cash:results.restoreFailed' : 'cash:dialog.saveFailed')
  if (error.status === 404) return { intent, ok: false, gone: true, message: i18n.t('cash:dialog.gone') }
  if (error.status === 400) {
    const errors = error.errors.flatMap((e) => {
      const field = FIELD_OF[e.path.replace(/^entry\./, '')]
      return field ? [{ field, message: serverMessageText(e.message, i18n.t) }] : []
    })
    return errors.length > 0 ? { intent, ok: false, errors, message: saveFailed } : { intent, ok: false, message: saveFailed }
  }
  if (error.status === 409) {
    if (error.code === 'insufficient_cash') {
      const currency = b.currency === 'USD' || b.currency === 'THB' ? b.currency : 'USD'
      const short = { currency, date: str(b.date), missing: str(b.missing) } as const
      return { intent, ok: false, code: 'insufficient_cash', short, message: shortText(short) }
    }
    if (error.code === 'portfolio_currency_unset') return { intent, ok: false, code: 'portfolio_currency_unset', message: i18n.t('cash:dialog.noCurrency', { name: '' }) }
    if (error.code === 'dividend_stock_not_in_portfolio') return { intent, ok: false, code: 'dividend_stock_not_in_portfolio', message: i18n.t('cash:dialog.notTraded'), errors: [{ field: 'stock', message: i18n.t('cash:dialog.notTraded') }] }
    if (error.code === 'cash_entry_limit') return { intent, ok: false, code: 'cash_entry_limit', message: i18n.t('cash:dialog.limit', { limit: Number(b.limit) || 5000 }) }
    if (error.code === 'cash_entry_exists') return { intent, ok: false, code: 'cash_entry_exists', message: i18n.t('cash:results.restoreExists') }
  }
  return { intent, ok: false, message: saveFailed }
}

/**
 * Action of the cash intents on `/portfolios/:id`. The body is JSON: `{ intent, portfolioId, entryId?, body?, snapshot? }`;
 * the API validates it again. Toasts are raised by the Cash tab, which knows the Undo and the focus.
 */
export const createCashAction =
  (api: ApiClient) =>
  async ({ request }: ActionFunctionArgs): Promise<CashActionResult> => {
    const input: unknown = await request.json().catch(() => null)
    const body = isRecord(input) ? input : {}
    const intent: CashIntent = isCashIntent(body.intent) ? body.intent : 'add-cash'
    const base = `/portfolios/${encodeURIComponent(str(body.portfolioId))}/cash`
    const entryPath = `${base}/${encodeURIComponent(str(body.entryId))}`
    try {
      if (intent === 'delete-cash') return { intent, ok: true, snapshot: (await api.delete<{ snapshot: CashSnapshot }>(entryPath)).snapshot }
      if (intent === 'restore-cash') return { intent, ok: true, entry: (await api.post<{ entry: CashSnapshot }>(`${base}/restore`, { body: { entry: body.snapshot } })).entry }
      const out =
        intent === 'add-cash' ? await api.post<{ entry: CashSnapshot }>(base, { body: body.body }) : await api.patch<{ entry: CashSnapshot }>(entryPath, { body: body.body })
      return { intent, ok: true, entry: out.entry }
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401) throw error
      return failure(intent, error)
    }
  }
