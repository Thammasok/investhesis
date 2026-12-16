import { CURRENCY_BY_MARKET, MESSAGES, resolveEconomicCycle, StockInput, type GicsSector, type Position, type StockChainRef } from '@investhesis/domain'
import { loose, type AnyT } from '@/i18n/loose-t'
import { serverMessageText } from '@/i18n/messages'
import type { Stock } from './types'
import { checkRaw as checkTrade, emptyValues as emptyTrade, createBody as tradeBody, localToday, type FormValues as TradeValues } from '@/features/transactions/transaction-form-model'

/** One row of the Value chains section: a saved chain (`chainId`) or one to create (`chainId` null, `name` typed). */
export type ChainRow = { key: string; chainId: string | null; name: string; position: Position | '' }

/** Errors by row index (from `chains.<i>.*`), and the form-level one for the whole list. */
export type ChainErrors = { rows: Record<number, string>; list?: string }

let rowCounter = 0
export const newRowKey = () => `row-${++rowCounter}`

/** Form state. Text and single-choice fields use `''` for "not set"; the rest are lists. */
export type FormValues = {
  market: '' | 'US' | 'TH'
  ticker: string
  exchange: string
  name: string
  indexMembership: string[]
  gicsSector: string
  setIndustryGroup: string
  /** `''` means "no manual choice": the sector default shows, if there is one. */
  economicCycle: string
  size: string
  style: string
  volatility: string
  lynchType: string
  lifeCycle: string
  moat: string
  chains: ChainRow[]
  customers: string[]
  revenueTypes: string[]
  themes: string[]
  listIds: string[]
  /** The "I already hold this stock" box (create only). */
  held: boolean
  /** `trade`: the first buy is typed below; `unknown`: held, amount not recorded. */
  heldMode: 'trade' | 'unknown'
  /** The first buy, typed as text and sent as strings, never parsed to numbers. */
  buyDate: string
  buyTime: string
  buyShares: string
  buyPrice: string
  buyFee: string
  buyNote: string
  /** The portfolio of the first buy; `''` when the investor has none yet (the API creates Main). */
  buyPortfolioId: string
}

export type FieldName = Exclude<keyof FormValues, 'listIds' | 'held' | 'heldMode' | 'buyPortfolioId'>

/** The first-buy fields and the trade field each stands for. */
export const BUY_FIELDS = { buyDate: 'date', buyTime: 'time', buyShares: 'shares', buyPrice: 'price', buyFee: 'fee', buyNote: 'note' } as const

/** DOM order of the form: the first invalid field in this order gets focus. */
export const FIELD_ORDER: readonly FieldName[] = [
  'market',
  'ticker',
  'exchange',
  'name',
  'indexMembership',
  'gicsSector',
  'setIndustryGroup',
  'economicCycle',
  'size',
  'style',
  'volatility',
  'lynchType',
  'lifeCycle',
  'moat',
  'chains',
  'customers',
  'revenueTypes',
  'themes',
  'buyDate',
  'buyTime',
  'buyShares',
  'buyPrice',
  'buyFee',
  'buyNote',
]

/** Per field, the domain's own rule message as raised (English); `describeProblem` words it for the screen. */
export type FieldErrors = Partial<Record<FieldName, string>>

export const emptyValues = (): FormValues => ({
  market: '',
  ticker: '',
  exchange: '',
  name: '',
  indexMembership: [],
  gicsSector: '',
  setIndustryGroup: '',
  economicCycle: '',
  size: '',
  style: '',
  volatility: '',
  lynchType: '',
  lifeCycle: '',
  moat: '',
  chains: [],
  customers: [],
  revenueTypes: [],
  themes: [],
  listIds: [],
  held: false,
  heldMode: 'trade',
  buyDate: '',
  buyTime: '',
  buyShares: '',
  buyPrice: '',
  buyFee: '',
  buyNote: '',
  buyPortfolioId: '',
})

/** True while the stored cycle is the sector's default rather than the user's choice. */
const cycleIsDefault = (stock: Stock) => stock.lensSources.economicCycle === 'default'

export function valuesFromStock(stock: Stock): FormValues {
  return {
    market: stock.market,
    ticker: stock.ticker,
    exchange: stock.exchange,
    name: stock.name,
    indexMembership: stock.indexMembership,
    gicsSector: stock.gicsSector ?? '',
    setIndustryGroup: stock.setIndustryGroup ?? '',
    economicCycle: cycleIsDefault(stock) ? '' : (stock.economicCycle ?? ''),
    size: stock.size ?? '',
    style: stock.style ?? '',
    volatility: stock.volatility ?? '',
    lynchType: stock.lynchType ?? '',
    lifeCycle: stock.lifeCycle ?? '',
    moat: stock.moat ?? '',
    chains: stock.chains.map((c) => ({ key: newRowKey(), chainId: c.chainId, name: c.name, position: c.position ?? '' })),
    customers: stock.customers,
    revenueTypes: stock.revenueTypes,
    themes: stock.themes,
    listIds: [],
    ...emptyValuesBuy(),
  }
}

/**
 * The currency of the first buy: the picked portfolio's (`null` while it has none), or the market's trading currency while
 * the investor has no portfolio yet (Main is created with it; USD before a market is chosen).
 */
export function costCurrencyOf(values: Pick<FormValues, 'buyPortfolioId' | 'market'>, portfolios: readonly { id: string; currency?: 'USD' | 'THB' | null }[]): 'USD' | 'THB' | null {
  if (portfolios.length === 0) return values.market ? CURRENCY_BY_MARKET[values.market] : 'USD'
  return portfolios.find((p) => p.id === values.buyPortfolioId)?.currency ?? null
}

function emptyValuesBuy() {
  const { held, heldMode, buyDate, buyTime, buyShares, buyPrice, buyFee, buyNote, buyPortfolioId } = emptyValues()
  return { held, heldMode, buyDate, buyTime, buyShares, buyPrice, buyFee, buyNote, buyPortfolioId }
}

/** The first buy as the transaction form's values: the date defaults to today, the currency to the market's. */
function tradeValues(v: FormValues, today: string): TradeValues {
  return { ...emptyTrade(today), date: v.buyDate || today, time: v.buyTime, shares: v.buyShares, price: v.buyPrice, fee: v.buyFee, note: v.buyNote }
}

/** The first buy as the domain reads it, when the box is ticked with "I know the trade" and the trade is valid. */
export function firstBuyInput(v: FormValues, today: string = localToday()) {
  if (!v.held || v.heldMode !== 'trade') return null
  const trade = checkTrade(tradeValues(v, today), today)
  return trade.ok ? trade.input : null
}

/** What a ticked box sends: a first buy, or a held mark with no amount. */
export type HeldChoice = { kind: 'trade'; body: Record<string, string> } | { kind: 'unknown' } | null

/** The cycle the select shows when nothing is chosen: the sector default, or none. */
export function defaultCycle(gicsSector: string): string {
  if (!gicsSector) return ''
  return resolveEconomicCycle({ gicsSector: gicsSector as GicsSector }).economicCycle ?? ''
}

const blankToUndefined = (s: string) => (s.trim() === '' ? undefined : s)
const orNull = (s: string) => (s === '' ? null : s)

/** The refs the rows stand for, in row order; a row with no chain chosen is left out (it is a row error). */
export function chainRefs(rows: readonly ChainRow[]): StockChainRef[] {
  return rows.flatMap((r): StockChainRef[] => {
    const position = r.position === '' ? null : r.position
    if (r.chainId) return [{ chainId: r.chainId, position }]
    const name = r.name.trim()
    return name ? [{ name, position }] : []
  })
}

/** The row error for a row with no chain chosen; worded at render. */
export const CHOOSE_CHAIN = 'choose-chain'

const rowChosen = (r: ChainRow) => Boolean(r.chainId) || r.name.trim() !== ''

/** What `StockInput` is asked to check: blank required fields are `undefined` so they read "is required". */
function candidate(v: FormValues) {
  return {
    chains: chainRefs(v.chains),
    market: blankToUndefined(v.market),
    ticker: blankToUndefined(v.ticker),
    exchange: blankToUndefined(v.exchange),
    name: blankToUndefined(v.name),
    indexMembership: v.indexMembership,
    gicsSector: orNull(v.gicsSector),
    setIndustryGroup: orNull(v.setIndustryGroup),
    economicCycle: orNull(v.economicCycle),
    size: orNull(v.size),
    style: orNull(v.style),
    volatility: orNull(v.volatility),
    lynchType: orNull(v.lynchType),
    lifeCycle: orNull(v.lifeCycle),
    moat: orNull(v.moat),
    customers: v.customers,
    revenueTypes: v.revenueTypes,
    themes: v.themes,
  }
}

/** API and schema names of the first buy's parts, to the form's field names. */
const BUY_FIELD: Record<string, FieldName | undefined> = { date: 'buyDate', time: 'buyTime', shares: 'buyShares', price: 'buyPrice', fee: 'buyFee', note: 'buyNote' }

const isField = (key: unknown): key is FieldName => typeof key === 'string' && (FIELD_ORDER as readonly string[]).includes(key)

/** `Ticker must be 1-12 characters ...` / `ชื่อย่อหุ้น ต้องมี 1-12 ...`: the field's name and the rule, in the language of `t`. */
export const describeProblem = (field: FieldName, message: string, t: AnyT) =>
  loose(t)('stocks:form.problem', { field: loose(t)(`stocks:fields.${field}`), message: serverMessageText(message, t) })

/** `held` is `null` while the box is unticked. */
export type Checked = { ok: true; input: StockInput; held: HeldChoice } | { ok: false; errors: FieldErrors; chains: ChainErrors }

/** Validates the whole form with the domain schema. In edit mode this is the stored stock merged with the edits (market and ticker come from the stock). */
export function checkValues(values: FormValues, today: string = localToday()): Checked {
  const result = StockInput.safeParse(candidate(values))
  const trade = values.held && values.heldMode === 'trade' ? checkTrade(tradeValues(values, today), today) : null
  const allChosen = values.chains.every(rowChosen)
  if (result.success && allChosen && (!trade || trade.ok)) {
    const held: HeldChoice = !values.held ? null : trade?.ok ? { kind: 'trade', body: tradeBody(trade.input, values.buyPortfolioId) } : { kind: 'unknown' }
    return { ok: true, input: result.data, held }
  }
  const errors: FieldErrors = {}
  const chains: ChainErrors = { rows: {} }
  values.chains.forEach((row, i) => {
    if (!rowChosen(row)) chains.rows[i] = CHOOSE_CHAIN
  })
  // Rows with no chain are not refs, so the domain's indexes count only the chosen ones.
  const chosen = values.chains.flatMap((row, i) => (rowChosen(row) ? [i] : []))
  for (const issue of result.error?.issues ?? []) {
    const key = issue.path[0]
    if (key === 'chains') {
      const at = issue.path[1]
      if (typeof at === 'number') {
        const row = chosen[at]
        if (row !== undefined && !(row in chains.rows)) chains.rows[row] = issue.message
      } else chains.list ??= issue.message
    } else if (isField(key) && !errors[key]) errors[key] = issue.message
  }
  if (Object.keys(chains.rows).length > 0 || chains.list) errors.chains = chains.list ?? Object.values(chains.rows)[0]
  if (trade && !trade.ok) {
    for (const [field, message] of Object.entries(trade.errors)) {
      const key = BUY_FIELD[field]
      if (key && !errors[key]) errors[key] = message
    }
  }
  // A blank choice reads "is required", not the enum's "must be one of".
  for (const key of ['market', 'exchange'] as const) {
    if (errors[key] && !values[key]) errors[key] = MESSAGES.required
  }
  return { ok: false, errors, chains }
}

export const firstInvalid = (errors: FieldErrors): FieldName | undefined => FIELD_ORDER.find((f) => errors[f])

/** The POST body: the validated input without `currency`, unset values left out, plus the ticked lists. */
export function createBody(input: StockInput, values: FormValues, economicCycleChosen: boolean, held: HeldChoice = null): Record<string, unknown> {
  const { currency: _currency, ...rest } = input
  const body: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(rest)) if (value !== null) body[key] = value
  // A default shown in the select is never sent: the API derives it from the sector.
  if (!economicCycleChosen) delete body.economicCycle
  body.listIds = values.listIds
  const refs = chainRefs(values.chains)
  if (refs.length > 0) body.chains = refs
  if (held?.kind === 'trade') body.firstBuy = held.body
  else if (held?.kind === 'unknown') body.holding = {}
  return body
}

const PATCHABLE = [
  'name',
  'exchange',
  'indexMembership',
  'gicsSector',
  'setIndustryGroup',
  'size',
  'style',
  'lynchType',
  'lifeCycle',
  'customers',
  'revenueTypes',
  'moat',
  'themes',
  'volatility',
] as const

/** The PATCH body: only what differs from the stored stock, `null` for a cleared field. `{}` means nothing changed. */
export function patchBody(input: StockInput, values: FormValues, stock: Stock): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  for (const key of PATCHABLE) {
    const next = input[key]
    const before = stock[key]
    if (JSON.stringify(next) !== JSON.stringify(before ?? null)) patch[key] = next
  }
  const nextChains = chainRefs(values.chains)
  const before = stock.chains.map((c) => ({ chainId: c.chainId, position: c.position }))
  if (JSON.stringify(nextChains) !== JSON.stringify(before)) patch.chains = nextChains
  const manualBefore = !cycleIsDefault(stock) && stock.economicCycle !== null
  if (values.economicCycle) {
    if (!(manualBefore && stock.economicCycle === values.economicCycle)) patch.economicCycle = values.economicCycle
  } else if (manualBefore) {
    patch.economicCycle = null
  }
  // Shares are trades now: an edit never sends `holding`.
  return patch
}

/** Splits a server problem's `errors[]` into field messages and the rest (shown in the form alert). */
export function splitServerErrors(problems: { path: string; message: string }[]): {
  fields: FieldErrors
  chains: ChainErrors
  rest: { path: string; message: string }[]
} {
  const fields: FieldErrors = {}
  const chains: ChainErrors = { rows: {} }
  const rest: { path: string; message: string }[] = []
  for (const { path, message } of problems) {
    const [head, part] = path.split('.')
    if (head === 'chains') {
      const at = Number(part)
      if (part !== undefined && Number.isInteger(at)) chains.rows[at] ??= message
      else chains.list ??= message
      fields.chains ??= message
      continue
    }
    const key = head === 'firstBuy' ? BUY_FIELD[part ?? ''] : head
    if (isField(key)) {
      if (!fields[key]) fields[key] = message
    } else rest.push({ path, message })
  }
  return { fields, chains, rest }
}


export { localToday }
