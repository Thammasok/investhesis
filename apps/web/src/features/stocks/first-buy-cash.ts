import { parseDecimal, type CashCurrency, type TransactionInput } from '@investhesis/domain'
import { typedDecimal } from '@/features/cash/cash-model'
import type { CashRead } from '@/features/cash/cash-types'
import { tradeCashView } from '@/features/cash/trade-cash'

const EMPTY: CashRead = { balances: { THB: '0.0000', USD: '0.0000' }, entries: [] }
const AMOUNT = /^\d{1,14}(\.\d{1,4})?$/

/** What the first buy needs: whether the Deposit field shows and the amount the portfolio lacks (`0.0000` when it has enough). */
export type DepositNeed = { shown: boolean; missing: string }

/**
 * A new portfolio (Main) has no cash, so its card always asks for a Deposit; an existing one asks only when its cash, read from
 * the log, does not cover the buy (`read` is `null` while it is read or when the read failed: nothing is asked then).
 */
export function depositNeed(input: TransactionInput | null, currency: CashCurrency | null, isNew: boolean, read: CashRead | null): DepositNeed {
  const log = isNew ? EMPTY : read
  if (!currency || !log) return { shown: false, missing: '0.0000' }
  if (!input) return { shown: isNew, missing: '0.0000' }
  const missing = tradeCashView(log, currency, { candidate: { type: 'buy', date: input.date, time: input.time ?? null, shares: input.shares, price: input.price, fee: input.fee ?? null }, date: input.date }).problem?.missing ?? '0.0000'
  return { shown: isNew || (parseDecimal(missing, 4) ?? 0n) > 0n, missing }
}

/** The Deposit's text: the investor's own once edited, else the missing amount. */
export const depositText = (need: DepositNeed, typed: { text: string; edited: boolean }): string =>
  typed.edited ? typed.text : (parseDecimal(need.missing, 4) ?? 0n) > 0n ? typedDecimal(need.missing) : ''

export type DepositCheck = { ok: true; amount: string } | { ok: false; problem: 'required' | 'format' | 'short'; short?: string }

/** The Deposit against the buy: a number the API accepts that covers what is missing. */
export function checkDeposit(text: string, need: DepositNeed): DepositCheck {
  const value = text.trim()
  if (value === '') return { ok: false, problem: 'required' }
  if (!AMOUNT.test(value) || !/[1-9]/.test(value)) return { ok: false, problem: 'format' }
  const [given, wanted] = [parseDecimal(value, 4) ?? 0n, parseDecimal(need.missing, 4) ?? 0n]
  if (given < wanted) return { ok: false, problem: 'short', short: (wanted - given).toString().padStart(5, '0').replace(/(\d{4})$/, '.$1') }
  return { ok: true, amount: typedDecimal(value) }
}
