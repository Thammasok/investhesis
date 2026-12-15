import { z } from 'zod'
import type { FilterableStock } from './filters.ts'
import { BackupOutsideCompany, BackupRelation, BackupWatchPoint } from './relations.ts'
import { rejectUnknownKeys } from './stock-schema.ts'
import { formatChainCell } from './chains.ts'
import { CEO_STYLES } from './ceo.ts'
import { THESIS_TYPES } from './theses.ts'
import { CASH_KINDS } from './cash.ts'
import { NoteDoc } from './notes.ts'
import {
  FINANCIAL_CURRENCIES,
  FREQUENCIES,
  LINE_ITEM_KEY_PATTERN,
  LINE_ITEM_KINDS,
  STATEMENTS,
  VALUE_SOURCES,
  isFinancialValue,
} from './financials.ts'
import { TEMPLATE_COLUMNS } from './template.ts'

/** Columns written by the export that the import recognises and skips (FR-014). */
export const EXPORT_ONLY_HEADERS = ['lists', 'held', 'favorite', 'shares', 'average_cost', 'cost_currency', 'ceo_style'] as const

/** FR-012: the template columns in template order, then the export-only ones. */
export const EXPORT_COLUMNS: readonly string[] = [...TEMPLATE_COLUMNS.map((c) => c.header), ...EXPORT_ONLY_HEADERS]

/** The part of a stored stock that an export row reads. Structural, so API and web rows both fit. */
export interface ExportableStock extends FilterableStock {
  listIds: readonly string[]
}

const collator = new Intl.Collator('en')

/**
 * One CSV row in EXPORT_COLUMNS order. `sector` holds GICS for US and the SET industry group for
 * TH; multi-value cells join with `;`; decimals are written as stored; nothing is escaped.
 */
export function exportRow(stock: ExportableStock, listNamesById: ReadonlyMap<string, string>): string[] {
  const cells = TEMPLATE_COLUMNS.map((column) => {
    if (column.header === 'sector') return (stock.market === 'TH' ? stock.setIndustryGroup : stock.gicsSector) ?? ''
    if (column.header === 'gics_sector') return stock.market === 'TH' ? (stock.gicsSector ?? '') : ''
    if (column.header === 'value_chain') return stock.chains[0]?.name ?? ''
    if (column.header === 'value_chain_position') return stock.chains[0]?.position ?? ''
    if (column.header === 'value_chains') return formatChainCell(stock.chains)
    const value = stock[column.field as keyof ExportableStock]
    if (Array.isArray(value)) return value.join(';')
    return typeof value === 'string' ? value : ''
  })
  const names = stock.listIds
    .map((id) => listNamesById.get(id))
    .filter((n): n is string => n !== undefined)
    .sort(collator.compare)
  const h = stock.holding
  return [
    ...cells,
    names.join(';'),
    h ? 'yes' : 'no',
    stock.favorite ? 'yes' : 'no',
    h?.shares ?? '',
    h?.averageCost ?? '',
    h ? h.costCurrency : '',
    stock.ceoStyle ?? '',
  ]
}

const needsQuotes = (field: string, separator: string) =>
  field.includes(separator) || field.includes('"') || field.includes('\r') || field.includes('\n')

/** RFC 4180 quoting for the given separator, CRLF line ends, no BOM. */
export function toDelimited(rows: readonly (readonly string[])[], separator: ',' | '\t'): string {
  return rows
    .map(
      (row) =>
        row.map((f) => (needsQuotes(f, separator) ? `"${f.replaceAll('"', '""')}"` : f)).join(separator) +
        '\r\n',
    )
    .join('')
}

export const BACKUP_FORMAT = 'investhesis-backup'

const text = z.string().nullable()
const decimal = z.string().nullable()
const iso = z.iso.datetime()

const backupStockShape = {
  id: z.uuid(),
  market: z.enum(['US', 'TH']),
  ticker: z.string(),
  exchange: z.string(),
  currency: z.enum(['USD', 'THB']),
  name: z.string(),
  indexMembership: z.array(z.string()),
  gicsSector: text,
  setIndustryGroup: text,
  valueChain: text,
  valueChainPosition: text,
  size: text,
  style: text,
  economicCycle: text,
  lynchType: text,
  lifeCycle: text,
  customers: z.array(z.string()),
  revenueTypes: z.array(z.string()),
  moat: text,
  themes: z.array(z.string()),
  volatility: text,
  lensSources: z.record(z.string(), z.enum(['manual', 'default'])),
  holding: z.strictObject({ shares: decimal, averageCost: decimal, costCurrency: z.enum(['USD', 'THB']) }).nullable(),
  createdAt: iso,
  updatedAt: iso,
}
// Unknown keys fail with the key as the path, as StockInput does (so `stocks.0.listIds`).
const BackupStock = z.looseObject(backupStockShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupStockShape), ctx)
})

const backupLists = z.array(
  z.strictObject({
    id: z.uuid(),
    name: z.string(),
    createdAt: iso,
    updatedAt: iso,
    stockIds: z.array(z.uuid()),
  }),
)
const backupSettings = z.strictObject({
  concentrationThreshold: z.number().int().min(1).max(100),
  usdThbRate: decimal,
  usdThbRateUpdatedAt: iso.nullable(),
})

/** FR-016: the documented format of the JSON backup (format version 1). */
export const BackupV1 = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(1),
  exportedAt: iso,
  stocks: z.array(BackupStock),
  lists: backupLists,
  settings: backupSettings,
})
export type BackupV1 = z.output<typeof BackupV1>

const backupThesisShape = {
  id: z.uuid(),
  stockId: z.uuid(),
  type: z.enum(THESIS_TYPES),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string(),
  targetPrice: decimal,
  invalidation: text,
  createdAt: iso,
  updatedAt: iso,
}
// Unknown keys fail with the key as the path (`theses.0.userId`).
const BackupThesis = z.looseObject(backupThesisShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupThesisShape), ctx)
})

/** Thesis Log ADR-006: format version 2 is version 1 plus the thesis entries. */
export const BackupV2 = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(2),
  exportedAt: iso,
  stocks: z.array(BackupStock),
  lists: backupLists,
  settings: backupSettings,
  theses: z.array(BackupThesis),
})
export type BackupV2 = z.output<typeof BackupV2>

/** The current backup version. */
// Value Chains v2.0 (FR-216): chains are rows of their own and each stock lists its memberships.
const { valueChain: _chain, valueChainPosition: _position, ...backupStockShapeV3 } = backupStockShape
const BackupStockV3Shape = {
  ...backupStockShapeV3,
  chains: z.array(
    z.strictObject({
      chainId: z.uuid(),
      position: z.enum(['Upstream', 'Midstream', 'Downstream', 'Integrated']).nullable(),
      addedAt: iso,
    }),
  ),
}
const BackupStockV3 = z.looseObject(BackupStockV3Shape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(BackupStockV3Shape), ctx)
})

/** Format version 3: version 2 plus the managed chains; stocks carry `chains`, not the two old fields. */
export const BackupV3 = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  formatVersion: z.literal(3),
  exportedAt: iso,
  chains: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string(),
      description: text,
      order: z.number().int().min(0),
      createdAt: iso,
      updatedAt: iso,
    }),
  ),
  stocks: z.array(BackupStockV3),
  lists: backupLists,
  settings: backupSettings,
  theses: z.array(BackupThesis),
})
export type BackupV3 = z.output<typeof BackupV3>

// Stock Relations v1.0 (FR-315): format version 4 is version 3 plus outside companies, relations and watch points.
export const BackupV4 = z.strictObject({
  ...BackupV3.shape,
  formatVersion: z.literal(4),
  outsideCompanies: z.array(BackupOutsideCompany),
  relations: z.array(BackupRelation),
  watchPoints: z.array(BackupWatchPoint),
})
export type BackupV4 = z.output<typeof BackupV4>

// Favorite Stocks v1.0 (ADR-006): format version 5 is version 4 plus `favorite` on every stock.
const BackupStockV5Shape = { ...BackupStockV3Shape, favorite: z.boolean() }
const BackupStockV5 = z.looseObject(BackupStockV5Shape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(BackupStockV5Shape), ctx)
})
export const BackupV5 = z.strictObject({
  ...BackupV4.shape,
  formatVersion: z.literal(5),
  stocks: z.array(BackupStockV5),
})
export type BackupV5 = z.output<typeof BackupV5>

// Stock Shares v1.0 (FR-013): format version 6 is version 5 plus the share transactions. The design
// called this version 5; Favorite Stocks took 5 first.
const backupTransactionShape = {
  id: z.uuid(),
  stockId: z.uuid(),
  type: z.enum(['buy', 'sell']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  shares: z.string(),
  price: z.string(),
  fee: z.string().nullable(),
  currency: z.enum(['USD', 'THB']),
  note: z.string().nullable(),
  openingBalance: z.boolean(),
  createdAt: iso,
  updatedAt: iso,
}
// Unknown keys fail with the key as the path (`transactions.0.bogus`).
const BackupTransaction = z.looseObject(backupTransactionShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupTransactionShape), ctx)
})
export const BackupV6 = z.strictObject({
  ...BackupV5.shape,
  formatVersion: z.literal(6),
  transactions: z.array(BackupTransaction),
})
export type BackupV6 = z.output<typeof BackupV6>

// Portfolios v1.0 (FR-017): format version 7 is version 6 plus the portfolios and a portfolioId on
// every transaction. Portfolios carry no user id.
const backupPortfolioShape = {
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
}
const BackupPortfolio = z.looseObject(backupPortfolioShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupPortfolioShape), ctx)
})
const backupTransactionShapeV7 = { ...backupTransactionShape, portfolioId: z.uuid() }
const BackupTransactionV7 = z.looseObject(backupTransactionShapeV7).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupTransactionShapeV7), ctx)
})
export const BackupV7 = z.strictObject({
  ...BackupV6.shape,
  formatVersion: z.literal(7),
  portfolios: z.array(BackupPortfolio),
  transactions: z.array(BackupTransactionV7),
})
export type BackupV7 = z.output<typeof BackupV7>

// Portfolio currency v1.1: format version 8 is version 7 plus the currency of each portfolio
// (`null` while unset).
const backupPortfolioShapeV8 = { ...backupPortfolioShape, currency: z.enum(['USD', 'THB']).nullable() }
const BackupPortfolioV8 = z.looseObject(backupPortfolioShapeV8).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupPortfolioShapeV8), ctx)
})
export const BackupV8 = z.strictObject({
  ...BackupV7.shape,
  formatVersion: z.literal(8),
  portfolios: z.array(BackupPortfolioV8),
})
export type BackupV8 = z.output<typeof BackupV8>

// CEO Style v1.0 (ADR-007): format version 9 is version 8 plus the CEO years.
const backupCeoYearShape = {
  id: z.uuid(),
  stockId: z.uuid(),
  year: z.number().int(),
  ceoName: z.string(),
  style: z.enum(CEO_STYLES),
  note: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
}
const BackupCeoYear = z.looseObject(backupCeoYearShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupCeoYearShape), ctx)
})
export const BackupV9 = z.strictObject({
  ...BackupV8.shape,
  formatVersion: z.literal(9),
  ceoYears: z.array(BackupCeoYear),
})
export type BackupV9 = z.output<typeof BackupV9>

// Financials v1.0: format version 10 is version 9 plus the statement trees and periods. Values are
// keyed by line item key; `source` says whether a figure was typed or came from a provider.
const backupLineItemShape = {
  stockId: z.uuid(),
  statement: z.enum(STATEMENTS),
  key: z.string().regex(LINE_ITEM_KEY_PATTERN),
  label: z.string(),
  parentKey: z.string().nullable(),
  position: z.number().int(),
  kind: z.enum(LINE_ITEM_KINDS),
}
const BackupLineItem = z.looseObject(backupLineItemShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupLineItemShape), ctx)
})
const backupFinancialValueShape = { value: z.string().refine(isFinancialValue), source: z.enum(VALUE_SOURCES) }
const BackupFinancialValue = z.looseObject(backupFinancialValueShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupFinancialValueShape), ctx)
})
const backupFinancialPeriodShape = {
  id: z.uuid(),
  stockId: z.uuid(),
  statement: z.enum(STATEMENTS),
  frequency: z.enum(FREQUENCIES),
  ttm: z.boolean(),
  periodEnd: z.string().nullable(),
  currency: z.enum(FINANCIAL_CURRENCIES),
  fiscalLabel: z.string().nullable(),
  sourceNote: z.string().nullable(),
  retrievedAt: iso.nullable(),
  createdAt: iso,
  updatedAt: iso,
  values: z.record(z.string(), BackupFinancialValue),
}
const BackupFinancialPeriod = z.looseObject(backupFinancialPeriodShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupFinancialPeriodShape), ctx)
})
const BackupFinancials = z.strictObject({
  lineItems: z.array(BackupLineItem),
  periods: z.array(BackupFinancialPeriod),
})
export const BackupV10 = z.strictObject({
  ...BackupV9.shape,
  formatVersion: z.literal(10),
  financials: BackupFinancials,
})
export type BackupV10 = z.output<typeof BackupV10>

// Stock Notes v1.0: format version 11 is version 10 plus the notes (no user id).
const backupNoteShape = {
  id: z.uuid(),
  stockId: z.uuid(),
  title: z.string(),
  body: NoteDoc,
  text: z.string(),
  pinned: z.boolean(),
  createdAt: iso,
  updatedAt: iso,
}
const BackupNote = z.looseObject(backupNoteShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupNoteShape), ctx)
})
export const BackupV11 = z.strictObject({
  ...BackupV10.shape,
  formatVersion: z.literal(11),
  notes: z.array(BackupNote),
})
export type BackupV11 = z.output<typeof BackupV11>

// Portfolio Cash v1.0: format version 12 is version 11 plus the cash entries (no user id, no `seq`: the order is the
// export order). Trade cash is derived from the transactions and is not written.
const backupCashShape = {
  id: z.uuid(),
  portfolioId: z.uuid(),
  kind: z.enum(CASH_KINDS),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  currency: z.enum(['USD', 'THB']),
  amount: z.string(),
  rate: z.string().nullable(),
  amountReceived: z.string().nullable(),
  stockId: z.uuid().nullable(),
  note: z.string().nullable(),
  createdAt: iso,
  updatedAt: iso,
}
const BackupCashEntry = z.looseObject(backupCashShape).superRefine((v, ctx) => {
  rejectUnknownKeys(v, Object.keys(backupCashShape), ctx)
})
export const BackupV12 = z.strictObject({
  ...BackupV11.shape,
  formatVersion: z.literal(12),
  cash: z.array(BackupCashEntry),
})
export type BackupV12 = z.output<typeof BackupV12>

/** The current backup version. */
export const Backup = BackupV12
export type Backup = BackupV12
