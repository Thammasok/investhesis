import type { FinancialPeriod } from '@investhesis/domain'
import { i18n } from '@/i18n/i18n'
import { serverMessageText } from '@/i18n/messages'
import { ApiError, type ApiClient } from '@/lib/api-client'

export type PeriodIntent = 'add-period' | 'edit-period' | 'delete-period' | 'restore-period'

export const isPeriodIntent = (value: string): value is PeriodIntent =>
  value === 'add-period' || value === 'edit-period' || value === 'delete-period' || value === 'restore-period'

/** A problem the server pointed at a place in the body: `periodEnd`, `fiscalLabel`, `currency` or `values.<key>`. */
export type PeriodProblem = { path: string; message: string }

export type PeriodActionResult =
  | { intent: PeriodIntent; ok: true; period: FinancialPeriod }
  | {
      intent: PeriodIntent
      ok: false
      /** For the form `Alert` when no field can carry it. */
      message: string
      errors?: PeriodProblem[]
      /** 409 `financial_period_exists`: the date or the TTM column is already there. */
      taken?: true
      /** The stock (or the period) is gone: nothing more can be saved here. */
      gone?: true
    }

const text = (form: FormData, key: string) => String(form.get(key) ?? '')

/**
 * POSTs a new period, PATCHes the changed fields of one, DELETEs one (answering its snapshot) or restores a snapshot.
 * The dialog sends the JSON body as `payload`; the server validates again and its field problems come back by path.
 */
export async function changePeriod(api: ApiClient, stockId: string, intent: PeriodIntent, form: FormData): Promise<PeriodActionResult> {
  const base = `/stocks/${encodeURIComponent(stockId)}/financials/periods`
  const failed = i18n.t(intent === 'delete-period' ? 'financials:results.deleteFailed' : intent === 'restore-period' ? 'financials:results.restoreFailed' : 'financials:results.saveFailed')
  let body: unknown
  if (intent !== 'delete-period') {
    try {
      body = JSON.parse(text(form, 'payload'))
    } catch {
      return { intent, ok: false, message: failed }
    }
  }
  const periodPath = `${base}/${encodeURIComponent(text(form, 'periodId'))}`
  try {
    const period =
      intent === 'add-period'
        ? await api.post<FinancialPeriod>(base, { body })
        : intent === 'edit-period'
          ? await api.patch<FinancialPeriod>(periodPath, { body })
          : intent === 'delete-period'
            ? (await api.delete<{ snapshot: FinancialPeriod }>(periodPath)).snapshot
            : await api.post<FinancialPeriod>(`${base}/restore`, { body })
    return { intent, ok: true, period }
  } catch (error) {
    if (!(error instanceof ApiError) || error.status === 401) throw error
    if (error.status === 404) return { intent, ok: false, gone: true, message: i18n.t(intent === 'add-period' ? 'financials:results.stockGone' : 'financials:results.periodGone') }
    if (error.status === 409 && error.code === 'financial_period_exists') {
      return { intent, ok: false, taken: true, message: i18n.t('problems:financial_period_exists') }
    }
    if (error.status === 409 && error.code === 'financial_period_limit') {
      return { intent, ok: false, message: i18n.t('problems:financial_period_limit') }
    }
    if (error.status === 400 && (intent === 'add-period' || intent === 'edit-period') && error.errors.length > 0) {
      const errors = error.errors.map((e) => ({ path: e.path, message: serverMessageText(e.message, i18n.t) }))
      return { intent, ok: false, errors, message: failed }
    }
    return { intent, ok: false, message: failed }
  }
}
