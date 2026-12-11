import { z } from 'zod'
import { parseDecimal } from './decimal.ts'
import { oneOf } from './fields.ts'
import { MESSAGES } from './messages.ts'
import { rejectUnknownKeys } from './stock-schema.ts'
import { charLength, normaliseTicker } from './vocabulary.ts'

/** Financial statements per stock (financials v1.0). Every figure is a decimal string, never a float. */

export const STATEMENTS = ['income', 'balance', 'cashflow'] as const
export type Statement = (typeof STATEMENTS)[number]

export const FREQUENCIES = ['annual', 'quarterly'] as const
export type Frequency = (typeof FREQUENCIES)[number]

export const LINE_ITEM_KINDS = ['money', 'shares', 'perShare', 'ratio'] as const
export type LineItemKind = (typeof LINE_ITEM_KINDS)[number]

export const VALUE_SOURCES = ['manual', 'provider'] as const
export type ValueSource = (typeof VALUE_SOURCES)[number]

export const FINANCIAL_CURRENCIES = ['USD', 'THB'] as const
export type FinancialCurrency = (typeof FINANCIAL_CURRENCIES)[number]

export const LIMITS = {
  annual: 40,
  quarterly: 80,
  items: 400,
  importValues: 5000,
  files: 3,
  fileBytes: 1024 * 1024,
} as const

export const LINE_ITEM_KEY_PATTERN = /^[a-z][A-Za-z0-9]{0,119}$/
export const LABEL_MAX = 200
export const FISCAL_LABEL_MAX = 20
export const SOURCE_NOTE_MAX = 500
export const EARLIEST_PERIOD_END = '1900-01-01'

/** Keys that hold a ratio but do not end in `Rate` (FR-003). */
export const RATIO_KEYS: readonly string[] = [
  'reportedEffectiveTaxRate',
  'taxRateCalculated',
  'freeCashFlowToCashFlowFromOperatingActivities',
]

/** The kind of a line item, decided by its key (FR-003). */
export function kindOfKey(key: string): LineItemKind {
  if (key.includes('EPS')) return 'perShare'
  if (/Shares(Outstanding|Number)$/.test(key)) return 'shares'
  if (RATIO_KEYS.includes(key) || /Rate$/.test(key)) return 'ratio'
  return 'money'
}

export interface StarterItem {
  key: string
  label: string
}

/**
 * The top-level rows Yahoo shows per statement, keyed as in Yahoo's statement files, for a stock
 * that has never had an import. The "Supplemental" section headers are left out: they hold no value.
 * The Thai names live in the web's `financials` catalogue under the same keys.
 */
export const STARTER_TREES: Record<Statement, readonly StarterItem[]> = {
  income: [
    { key: 'totalRevenue', label: 'Total Revenue' },
    { key: 'costOfRevenue', label: 'Cost of Revenue' },
    { key: 'grossProfit', label: 'Gross Profit' },
    { key: 'sellingGeneralAndAdministrativeExpenses', label: 'Selling, General and Administrative Expenses' },
    { key: 'researchAndDevelopmentExpenses', label: 'Research and Development Expenses' },
    { key: 'depreciationAmortizationAndDepletion', label: 'Depreciation, Amortization and Depletion' },
    { key: 'operatingIncomeExpenses', label: 'Operating Income/Expenses' },
    { key: 'totalOperatingProfitLoss', label: 'Total Operating Profit/Loss' },
    { key: 'totalNetFinanceIncomeExpense', label: 'Total Net Finance Income/Expense' },
    { key: 'netInvestmentIncome', label: 'Net Investment Income' },
    { key: 'irregularIncomeExpenses', label: 'Irregular Income/Expenses' },
    { key: 'otherIncomeExpenseNonOperating', label: 'Other Income/Expense, Non-Operating' },
    { key: 'nonOperatingIncomeExpensesTotal', label: 'Non-Operating Income/Expenses, Total' },
    { key: 'pretaxIncome', label: 'Pretax Income' },
    { key: 'provisionForIncomeTax', label: 'Provision for Income Tax' },
    { key: 'netIncomeFromContinuingOperations', label: 'Net Income from Continuing Operations' },
    {
      key: 'netIncomeAfterExtraordinaryItemsAndDiscontinuedOperations',
      label: 'Net Income after Extraordinary Items and Discontinued Operations',
    },
    {
      key: 'netIncomeAfterNonControllingMinorityInterests',
      label: 'Net Income after Non-Controlling/Minority Interests',
    },
    { key: 'netIncomeAvailableToCommonStockholders', label: 'Net Income Available to Common Stockholders' },
    {
      key: 'dilutedNetIncomeAvailableToCommonStockholders',
      label: 'Diluted Net Income Available to Common Stockholders',
    },
    { key: 'basicEPS', label: 'Basic EPS' },
    { key: 'dilutedEPS', label: 'Diluted EPS' },
    { key: 'basicWeightedAverageSharesOutstanding', label: 'Basic Weighted Average Shares Outstanding' },
    { key: 'dilutedWeightedAverageSharesOutstanding', label: 'Diluted Weighted Average Shares Outstanding' },
    { key: 'reportedNormalizedDilutedEPS', label: 'Reported Normalized Diluted EPS' },
    { key: 'ebit', label: 'EBIT' },
    { key: 'ebitda', label: 'EBITDA' },
    { key: 'normalizedEBITDA', label: 'Normalized EBITDA' },
    { key: 'normalizedIncome', label: 'Normalized Income' },
    { key: 'totalUnusualItems', label: 'Total Unusual Items' },
    { key: 'totalUnusualItemsExcludingGoodwill', label: 'Total Unusual Items Excluding Goodwill' },
    { key: 'taxEffectOfUnusualItems', label: 'Tax Effect of Unusual Items' },
    { key: 'taxRateCalculated', label: 'Tax Rate, Calculated' },
  ],
  balance: [
    { key: 'totalAssets', label: 'Total Assets' },
    { key: 'totalLiabilities', label: 'Total Liabilities' },
    { key: 'totalEquity', label: 'Total Equity' },
    { key: 'operatingLeaseObligationMaturityScheduleTotal', label: 'Operating Lease Obligation Maturity Schedule Total' },
    { key: 'totalDebt', label: 'Total Debt' },
    { key: 'netDebt', label: 'Net Debt' },
    { key: 'workingCapital', label: 'Working Capital' },
    { key: 'investedCapital', label: 'Invested Capital' },
    { key: 'tangibleBookValue', label: 'Tangible Book Value' },
    { key: 'commonEquityBookValue', label: 'Common Equity Book Value' },
  ],
  cashflow: [
    { key: 'cashFlowFromOperatingActivitiesIndirect', label: 'Cash Flow from Operating Activities, Indirect' },
    { key: 'cashFlowFromInvestingActivities', label: 'Cash Flow from Investing Activities' },
    { key: 'cashFlowFromFinancingActivities', label: 'Cash Flow from Financing Activities' },
    { key: 'cashAndCashEquivalentsEndOfPeriod', label: 'Cash and Cash Equivalents, End of Period' },
    { key: 'freeCashFlowToFirm', label: 'Free Cash Flow to Firm' },
    { key: 'capitalExpenditureCalculated', label: 'Capital Expenditure, Calculated' },
    { key: 'issuanceOfCapitalStock', label: 'Issuance of Capital Stock' },
    { key: 'repurchaseOfCapitalStock', label: 'Repurchase of Capital Stock' },
    {
      key: 'freeCashFlowToCashFlowFromOperatingActivities',
      label: 'Free Cash Flow to Cash Flow from Operating Activities',
    },
  ],
}

// ---------------------------------------------------------------------------------------------
// Exact signed decimals (numeric(28,4): 24 digits before the point, 4 after)

export const VALUE_SCALE = 4
const VALUE_PATTERN = /^-?\d{1,24}(\.\d{1,4})?$/
const SIGNED = /^(-?)(\d+(?:\.\d+)?)$/

/** Signed decimal text to an integer scaled by 10^scale; null when malformed or too precise. */
export function parseSignedDecimal(text: string, scale: number): bigint | null {
  const m = SIGNED.exec(text)
  if (!m) return null
  const abs = parseDecimal(m[2] ?? '', scale)
  if (abs === null) return null
  return m[1] === '-' ? -abs : abs
}

/** A scaled integer as the shortest decimal text: no trailing zeros, no "-0". */
export function canonicalFromScaled(value: bigint, scale: number): string {
  const negative = value < 0n
  const abs = negative ? -value : value
  const unit = 10n ** BigInt(scale)
  const whole = (abs / unit).toString()
  const fraction = scale === 0 ? '' : (abs % unit).toString().padStart(scale, '0').replace(/0+$/, '')
  return `${negative && abs !== 0n ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}`
}

/** True when the text is a value the store accepts: signed, up to 24 + 4 digits. */
export function isFinancialValue(text: string): boolean {
  return VALUE_PATTERN.test(text)
}

/** A stored value's canonical text ("23769000000.0000" -> "23769000000"). */
export function canonicalValue(text: string): string {
  const scaled = parseSignedDecimal(text, VALUE_SCALE)
  return scaled === null ? text : canonicalFromScaled(scaled, VALUE_SCALE)
}

export interface Scales {
  /** Multiplier for `money` items (1, 1,000, 1,000,000 ...). */
  default: number
  /** Multiplier for `shares` items. */
  shares: number
}

/**
 * Scales a figure from its source text to full units. `perShare` and `ratio` are never scaled.
 * Null when the text is not a decimal of at most 4 places, or the result does not fit numeric(28,4).
 */
export function scaleValue(text: string, kind: LineItemKind, scales: Scales): string | null {
  const scaled = parseSignedDecimal(text.trim(), VALUE_SCALE)
  if (scaled === null) return null
  const factor = kind === 'money' ? scales.default : kind === 'shares' ? scales.shares : 1
  const result = canonicalFromScaled(scaled * BigInt(factor), VALUE_SCALE)
  return VALUE_PATTERN.test(result) ? result : null
}

// ---------------------------------------------------------------------------------------------
// Margins (FR-006)

export const MARGINS = [
  { id: 'gross', keys: ['grossProfit'] },
  { id: 'operating', keys: ['totalOperatingProfitLoss', 'operatingIncome'] },
  { id: 'net', keys: ['netIncomeAvailableToCommonStockholders', 'netIncomeCommonStockholders', 'netIncome'] },
] as const
export type MarginId = (typeof MARGINS)[number]['id']
export const REVENUE_KEY = 'totalRevenue'

/** part / total as a percentage, one decimal, half away from zero; total must be positive. */
const signedPercent = (part: bigint, total: bigint): string => {
  const negative = part < 0n
  const abs = negative ? -part : part
  const tenths = (abs * 2000n + total) / (2n * total)
  return canonicalPercent(negative ? -tenths : tenths)
}
const canonicalPercent = (tenths: bigint): string => {
  const negative = tenths < 0n
  const abs = negative ? -tenths : tenths
  return `${negative && abs !== 0n ? '-' : ''}${abs / 10n}.${abs % 10n}`
}

/** Gross, operating and net margin of one column; null when a figure is absent or revenue is not positive. */
export function marginsOf(values: Readonly<Record<string, string | null | undefined>>): Record<MarginId, string | null> {
  const read = (key: string) => {
    const text = values[key]
    return text == null ? null : parseSignedDecimal(text, VALUE_SCALE)
  }
  const revenue = read(REVENUE_KEY)
  const out = {} as Record<MarginId, string | null>
  for (const margin of MARGINS) {
    let part: bigint | null = null
    for (const key of margin.keys) {
      part = read(key)
      if (part !== null) break
    }
    out[margin.id] = revenue === null || revenue <= 0n || part === null ? null : signedPercent(part, revenue)
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Manual wins (ADR-004)

export interface SourcedValue {
  value: string
  source: ValueSource
}

/** Writes `incoming` over `stored`: `manual` always writes; `provider` only over an absent or `provider` value. */
export function mergeValues(
  stored: Readonly<Record<string, SourcedValue>>,
  incoming: Readonly<Record<string, string>>,
  source: ValueSource,
): Record<string, SourcedValue> {
  const out: Record<string, SourcedValue> = { ...stored }
  for (const [key, value] of Object.entries(incoming)) {
    const current = stored[key]
    if (source === 'provider' && current?.source === 'manual') continue
    out[key] = { value, source }
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// Tree merge

export interface TreeItem {
  key: string
  label: string
  /** The parent's key; null at the top level. */
  parent: string | null
}

export interface StoredTreeItem extends TreeItem {
  id?: string
  kind?: LineItemKind
}

export interface MergedTreeItem extends TreeItem {
  /** The stored id; absent for a new item. */
  id?: string
  kind: LineItemKind
  /** Order among siblings, from 0. */
  position: number
  isNew: boolean
}

export type TreeMergeError = { code: 'tree_cycle' | 'unknown_parent'; key: string }

export type TreeMergeResult = { ok: true; items: MergedTreeItem[]; added: string[] } | { ok: false; error: TreeMergeError }

/**
 * Merges a file's trees (each a depth-first list, the annual tree first) into the stored tree.
 * An item in the file takes its label and parent from the first tree that has it; a new key goes
 * after its previous sibling in that tree, or first under its parent; stored items the file does
 * not name keep their order after the file's items under the same parent. A parent that makes a
 * cycle, or that no tree knows, is an error. The result is in depth-first order.
 */
export function mergeTree(stored: readonly StoredTreeItem[], incoming: readonly (readonly TreeItem[])[]): TreeMergeResult {
  const storedByKey = new Map(stored.map((s) => [s.key, s]))
  const placed = new Map<string, TreeItem>()
  const fileOrder: string[] = []
  const children = new Map<string | null, string[]>()
  const childrenOf = (parent: string | null) => {
    let list = children.get(parent)
    if (!list) children.set(parent, (list = []))
    return list
  }

  for (const tree of incoming) {
    const previousInTree = new Map<string | null, string>()
    for (const item of tree) {
      const before = previousInTree.get(item.parent)
      const earlier = placed.get(item.key)
      if (earlier) {
        // An earlier tree placed it; it is this one's previous sibling only if it sits here too.
        if (earlier.parent === item.parent) previousInTree.set(item.parent, item.key)
        continue
      }
      previousInTree.set(item.parent, item.key)
      placed.set(item.key, { key: item.key, label: item.label, parent: item.parent })
      fileOrder.push(item.key)
      const siblings = childrenOf(item.parent)
      const at = before === undefined ? -1 : siblings.indexOf(before)
      siblings.splice(at + 1, 0, item.key)
    }
  }
  for (const s of stored) {
    if (placed.has(s.key)) continue
    placed.set(s.key, { key: s.key, label: s.label, parent: s.parent })
    childrenOf(s.parent).push(s.key)
  }

  for (const key of fileOrder) {
    const parent = placed.get(key)?.parent ?? null
    if (parent !== null && !placed.has(parent)) return { ok: false, error: { code: 'unknown_parent', key } }
  }
  for (const key of [...fileOrder, ...stored.map((s) => s.key)]) {
    const seen = new Set<string>([key])
    let at = placed.get(key)?.parent ?? null
    while (at !== null) {
      if (seen.has(at)) return { ok: false, error: { code: 'tree_cycle', key } }
      seen.add(at)
      at = placed.get(at)?.parent ?? null
    }
  }

  const items: MergedTreeItem[] = []
  const added: string[] = []
  const walk = (parent: string | null) => {
    ;(children.get(parent) ?? []).forEach((key, position) => {
      const item = placed.get(key)
      if (!item) return
      const old = storedByKey.get(key)
      const isNew = old === undefined
      if (isNew) added.push(key)
      items.push({
        ...(old?.id === undefined ? {} : { id: old.id }),
        key,
        label: item.label,
        parent: item.parent,
        kind: old?.kind ?? kindOfKey(key),
        position,
        isNew,
      })
      walk(key)
    })
  }
  walk(null)
  return { ok: true, items, added }
}

// ---------------------------------------------------------------------------------------------
// Tickers

/** A file's ticker in the stock's spelling: upper case, a trailing `.BK` dropped, `-` read as `.`. */
export function normaliseFileTicker(raw: string): string {
  return normaliseTicker(raw)
    .replace(/\.BK$/, '')
    .replaceAll('-', '.')
}

/** True when a file's ticker names the stock. */
export function fileTickerMatches(fileTicker: string, stockTicker: string): boolean {
  return normaliseFileTicker(fileTicker) === normaliseFileTicker(stockTicker)
}

// ---------------------------------------------------------------------------------------------
// Period schemas

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
export const isRealDate = (s: string): boolean => {
  const m = DATE_PATTERN.exec(s)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
}

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/
export const isIsoInstant = (s: string): boolean =>
  ISO_INSTANT.test(s) && isRealDate(s.slice(0, 10)) && !Number.isNaN(Date.parse(s))

const valueText = z.string({ error: () => MESSAGES.decimalString }).refine(isFinancialValue, {
  error: MESSAGES.financialValueFormat,
})

const lengthText = (max: number, message: string) =>
  z
    .string({ error: () => MESSAGES.required })
    .transform((s) => s.trim())
    .check((ctx) => {
      const n = charLength(ctx.value)
      if (n < 1 || n > max) ctx.issues.push({ code: 'custom', message, input: ctx.value })
    })

const nullable = <T extends z.ZodType>(schema: T) =>
  schema.nullish().transform((v) => (v === undefined ? undefined : (v ?? null)))

const fiscalLabel = nullable(lengthText(FISCAL_LABEL_MAX, MESSAGES.financialFiscalLabelLength))
const sourceNote = nullable(lengthText(SOURCE_NOTE_MAX, MESSAGES.financialSourceNoteLength))
const retrievedAt = nullable(
  z.string({ error: () => MESSAGES.required }).refine(isIsoInstant, { error: MESSAGES.financialRetrievedAtFormat }),
)

const periodEndField = (today: string) =>
  z
    .string({ error: () => MESSAGES.thesisDateFormat })
    .refine(isRealDate, { error: MESSAGES.thesisDateFormat })
    .refine((s) => !isRealDate(s) || s >= EARLIEST_PERIOD_END, { error: MESSAGES.financialPeriodEndMin })
    .refine((s) => !isRealDate(s) || s <= today, { error: MESSAGES.thesisDateFuture })

const checkKeys = (values: Record<string, unknown>, ctx: z.RefinementCtx) => {
  for (const key of Object.keys(values)) {
    if (!LINE_ITEM_KEY_PATTERN.test(key)) {
      ctx.addIssue({ code: 'custom', path: [key], message: MESSAGES.financialKeyFormat })
    }
  }
}

const valuesInput = z
  .record(z.string(), valueText)
  .superRefine(checkKeys)
  .transform((v) => Object.fromEntries(Object.entries(v).map(([k, t]) => [k, canonicalValue(t)])))
const valuesPatch = z
  .record(z.string(), valueText.nullable())
  .superRefine(checkKeys)
  .transform((v) =>
    Object.fromEntries(Object.entries(v).map(([k, t]) => [k, t === null ? null : canonicalValue(t)])),
  )

/** Ttm periods have no end date; dated periods need one. */
const checkTtm = (v: { ttm?: boolean; periodEnd?: unknown }, ctx: z.RefinementCtx) => {
  if (v.ttm === true && v.periodEnd != null) {
    ctx.addIssue({ code: 'custom', path: ['periodEnd'], message: MESSAGES.financialTtmNoEnd })
  }
  if (v.ttm === false && v.periodEnd == null) {
    ctx.addIssue({ code: 'custom', path: ['periodEnd'], message: MESSAGES.required })
  }
}

export interface FinancialSchemaArgs {
  /** The latest end date a period may carry, YYYY-MM-DD. The domain never reads the clock. */
  today: string
}

const INPUT_KEYS = [
  'statement',
  'frequency',
  'ttm',
  'periodEnd',
  'currency',
  'fiscalLabel',
  'sourceNote',
  'retrievedAt',
  'values',
]

/** One new period (dated or TTM). Unknown keys fail with the key as the path. */
export function financialPeriodInput({ today }: FinancialSchemaArgs) {
  return z
    .looseObject({
      statement: oneOf(STATEMENTS),
      frequency: oneOf(FREQUENCIES),
      ttm: z.boolean({ error: () => MESSAGES.required }),
      periodEnd: periodEndField(today).nullish(),
      currency: oneOf(FINANCIAL_CURRENCIES).optional(),
      fiscalLabel,
      sourceNote,
      retrievedAt,
      values: valuesInput,
    })
    .superRefine((v, ctx) => {
      rejectUnknownKeys(v, INPUT_KEYS, ctx)
      checkTtm(v, ctx)
    })
    .transform((v) => ({
      statement: v.statement,
      frequency: v.frequency,
      ttm: v.ttm,
      periodEnd: v.ttm ? null : (v.periodEnd ?? null),
      ...(v.currency === undefined ? {} : { currency: v.currency }),
      fiscalLabel: v.fiscalLabel ?? null,
      sourceNote: v.sourceNote ?? null,
      retrievedAt: v.retrievedAt ?? null,
      values: v.values,
    }))
}
export type FinancialPeriodInput = z.output<ReturnType<typeof financialPeriodInput>>

const PATCH_KEYS = ['periodEnd', 'currency', 'fiscalLabel', 'values']

/**
 * A change to one period. `fiscalLabel: null` clears it; within `values` a string sets (and marks
 * the value manual), `null` removes, an absent key keeps. Whether `periodEnd` applies (dated
 * periods only) is the service's check, against the stored period.
 */
export function financialPeriodPatch({ today }: FinancialSchemaArgs) {
  return z
    .looseObject({
      periodEnd: periodEndField(today).optional(),
      currency: oneOf(FINANCIAL_CURRENCIES).optional(),
      fiscalLabel,
      values: valuesPatch.optional(),
    })
    .superRefine((v, ctx) => rejectUnknownKeys(v, PATCH_KEYS, ctx))
}
export type FinancialPeriodPatch = z.output<ReturnType<typeof financialPeriodPatch>>

// ---------------------------------------------------------------------------------------------
// Shapes shared by the API and the web

export interface FinancialLineItem {
  key: string
  label: string
  parent: string | null
  kind: LineItemKind
}

export interface FinancialPeriodHead {
  id: string
  ttm: boolean
  periodEnd: string | null
  currency: FinancialCurrency
  fiscalLabel: string | null
  sourceNote: string | null
  retrievedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface FrequencyBlock {
  /** TTM first, then newest end date first. */
  periods: FinancialPeriodHead[]
  /** Item key -> one canonical decimal per period (null = absent). */
  values: Record<string, (string | null)[]>
  /** Item key -> indexes of the periods whose value came from a provider. */
  provider: Record<string, number[]>
}

export interface StatementRead {
  /** Depth-first tree order. */
  items: FinancialLineItem[]
  annual: FrequencyBlock
  quarterly: FrequencyBlock
}

export interface FinancialsRead {
  statements: Record<Statement, StatementRead>
}

/** One period with its values, as a write answers it, DELETE snapshots it and the backup holds it. */
export interface FinancialPeriod extends FinancialPeriodHead {
  stockId: string
  statement: Statement
  frequency: Frequency
  values: Record<string, SourcedValue>
}
