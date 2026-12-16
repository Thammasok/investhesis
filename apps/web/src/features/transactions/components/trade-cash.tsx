import { useTranslation } from 'react-i18next'
import type { CashCurrency } from '@investhesis/domain'
import { isLanguage } from '@/i18n/i18n'
import { formatDay } from '@/lib/format-date'
import { amountText } from '@/features/cash/cash-model'
import { signedMoney, tradeCashView, type PendingTrade, type TradeCashView } from '@/features/cash/trade-cash'
import type { CashRead } from '@/features/cash/cash-types'
import { usePortfolioCash, type CashReader } from '@/features/cash/use-portfolio-cash'

type Target = { id: string; name: string; currency: CashCurrency; removing: string | null; candidate: PendingTrade | null }

export type TradeCashProblem = { portfolioId: string; name: string; currency: CashCurrency; date: string; missing: string }

export type TradeCash = {
  /** `loading` until every named portfolio's log is read; `none` when there is nothing to say (no cash read, no portfolio, a failed read, no valid date). */
  status: 'none' | 'loading' | 'ready'
  items: { id: string; name: string; view: TradeCashView }[]
  problem: TradeCashProblem | null
  reload: (portfolioId: string) => void
  /** The log read for a portfolio, for the nested Add cash dialog's own preview. */
  readOf: (portfolioId: string) => CashRead | null
}

type Input = {
  cashRead: CashReader | undefined
  portfolios: readonly { id: string; name: string; currency: CashCurrency | null }[]
  /** The picked portfolio and, for an edit, the one the trade is in now (it can differ) with the trade's id. */
  portfolioId: string
  original: { id: string; portfolioId: string; currency: CashCurrency } | null
  /** The trade's date when it is a real date, else `null`. */
  date: string | null
  pending: PendingTrade | null
}

/** The cash of the portfolio a trade lands in (and, for an edit that moves it, the one it leaves), read once each for the dialog. */
export function useTradeCash({ cashRead, portfolios, portfolioId, original, date, pending }: Input): TradeCash {
  const targets: Target[] = []
  const add = (id: string, removing: string | null, candidate: PendingTrade | null) => {
    const p = portfolios.find((x) => x.id === id)
    const currency = p?.currency ?? (original && original.portfolioId === id ? original.currency : null)
    if (p && currency) targets.push({ id, name: p.name, currency, removing, candidate })
  }
  if (portfolioId) add(portfolioId, original && original.portfolioId === portfolioId ? original.id : null, pending)
  if (original && original.portfolioId !== portfolioId) add(original.portfolioId, original.id, null)
  const cache = usePortfolioCash(cashRead, cashRead ? targets.map((x) => x.id) : [])
  if (!cashRead || !date || targets.length === 0) return { status: 'none', items: [], problem: null, reload: cache.reload, readOf: (id) => cache.of(id).read }
  const items: TradeCash['items'] = []
  let loading = false
  for (const target of targets) {
    const entry = cache.of(target.id)
    if (entry.status === 'error') return { status: 'none', items: [], problem: null, reload: cache.reload, readOf: (id) => cache.of(id).read }
    if (!entry.read) {
      loading = true
      continue
    }
    items.push({ id: target.id, name: target.name, view: tradeCashView(entry.read, target.currency, { candidate: target.candidate, removing: target.removing, date }) })
  }
  if (loading) return { status: 'loading', items: [], problem: null, reload: cache.reload, readOf: (id) => cache.of(id).read }
  const bad = items.find((i) => i.view.problem)
  const problem = bad?.view.problem ? { portfolioId: bad.id, name: bad.name, currency: bad.view.currency, date: bad.view.problem.date, missing: bad.view.problem.missing } : null
  return { status: 'ready', items, problem, reload: cache.reload, readOf: (id) => cache.of(id).read }
}

/** The polite line under the trade's amounts: cash from the trade's date and what is left after it, one per portfolio involved. */
export function TradeCashLine({ cash, date }: { cash: TradeCash; date: string | null }) {
  const { t, i18n } = useTranslation('cash')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  const text =
    cash.status === 'loading'
      ? t('trade.loading')
      : cash.status === 'ready' && date
        ? cash.items
            .map((i) => `${cash.items.length > 1 ? `${i.name} · ` : ''}${t('trade.line', { date: formatDay(date, lng), cash: signedMoney(i.view.available, i.view.currency), after: signedMoney(i.view.after, i.view.currency) })}`)
            .join(' | ')
        : ''
  return (
    <p aria-live="polite" className={text ? 'text-sm tabular-nums' : 'sr-only'}>
      {text}
    </p>
  )
}

/** The sentence of a shortfall: without a date when it is the trade's own day (the investor can see it), with one when it is a later day. */
export function useShortText() {
  const { t, i18n } = useTranslation('cash')
  const lng = isLanguage(i18n.language) ? i18n.language : 'en'
  return (problem: TradeCashProblem, tradeDate: string | null, named: boolean) => {
    const amount = amountText(problem.missing)
    const base =
      problem.date === tradeDate
        ? t('trade.short', { currency: problem.currency, amount })
        : t('problem.short', { currency: problem.currency, date: formatDay(problem.date, lng), amount })
    return named ? `${problem.name} · ${base}` : base
  }
}
