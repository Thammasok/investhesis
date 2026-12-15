import { z } from 'zod'
import { oneOf } from './fields.ts'
import { foldText } from './fold-text.ts'
import { MESSAGES } from './messages.ts'
import { rejectUnknownKeys } from './reject-unknown.ts'
import { charLength } from './vocabulary.ts'

export const MAX_PORTFOLIOS = 50
export const DEFAULT_PORTFOLIO_NAME = 'Main'
export const PORTFOLIO_NAME_MAX = 60
export const PORTFOLIO_DESCRIPTION_MAX = 500

/** The name key: case folded, outer spaces trimmed (inner spaces and Unicode forms stay distinct). */
export const portfolioKey = (name: string): string => foldText(name.trim())

const hasNul = (s: string) => s.includes('\u0000')

const PortfolioName = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.trim())
  .check((ctx) => {
    const n = charLength(ctx.value)
    if (n < 1 || n > PORTFOLIO_NAME_MAX || hasNul(ctx.value)) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.portfolioNameLength, input: ctx.value })
    }
  })

/** CRLF to LF, trimmed, at most 500 code points, empty becomes null. */
const PortfolioDescription = z
  .string({ error: () => MESSAGES.required })
  .transform((s) => s.replaceAll('\r\n', '\n').trim())
  .check((ctx) => {
    if (charLength(ctx.value) > PORTFOLIO_DESCRIPTION_MAX || hasNul(ctx.value)) {
      ctx.issues.push({ code: 'custom', message: MESSAGES.portfolioDescriptionLength, input: ctx.value })
    }
  })
  .transform((s) => (s === '' ? null : s))

export const PORTFOLIO_CURRENCIES = ['USD', 'THB'] as const
export type PortfolioCurrency = (typeof PORTFOLIO_CURRENCIES)[number]
const PortfolioCurrencyField = oneOf(PORTFOLIO_CURRENCIES)

/** A strict object: unknown keys fail with the key as the issue path. */
const strict = <T extends z.ZodRawShape>(shape: T) =>
  z.looseObject(shape).superRefine((v, ctx) => {
    rejectUnknownKeys(v, Object.keys(shape), ctx)
  })

export const PortfolioInput = strict({ name: PortfolioName, currency: PortfolioCurrencyField, description: PortfolioDescription.nullish() })
export type PortfolioInput = z.output<typeof PortfolioInput>

export const PortfolioPatch = strict({
  name: PortfolioName.optional(),
  description: PortfolioDescription.nullable().optional(),
  currency: PortfolioCurrencyField.optional(),
}).superRefine((v, ctx) => {
  if (v.name === undefined && v.description === undefined && v.currency === undefined) {
    ctx.addIssue({ code: 'custom', path: ['name'], message: MESSAGES.required })
  }
})
export type PortfolioPatch = z.output<typeof PortfolioPatch>

export const PortfolioMove = strict({ to: z.uuid({ error: () => MESSAGES.required }) })
export type PortfolioMove = z.output<typeof PortfolioMove>

const Instant = z.string({ error: () => MESSAGES.required }).refine((v) => !Number.isNaN(Date.parse(v)), { message: MESSAGES.required })

/** The snapshot a delete answered, sent back to undo it (paths are prefixed `entry.` by the API). */
export const PortfolioRestore = strict({
  entry: strict({
    id: z.uuid({ error: () => MESSAGES.required }),
    name: PortfolioName,
    description: PortfolioDescription.nullable(),
    currency: PortfolioCurrencyField.nullable(),
    createdAt: Instant,
    updatedAt: Instant,
  }),
})
export type PortfolioRestore = z.output<typeof PortfolioRestore>

export interface Portfolio {
  id: string
  name: string
  description: string | null
  /** Fixed by the first trade or chosen at creation; null while unset. */
  currency: PortfolioCurrency | null
  createdAt: string
  updatedAt: string
}

export interface PortfolioSummary extends Portfolio {
  heldStocks: number
  transactions: number
  /** Sums of held positions' shares x average cost, 2 places, per currency. */
  costBasis: { USD: string | null; THB: string | null }
  /** Portfolio Cash: the balance in each currency, 4 places (cash entries plus the cash effect of the trades). */
  cash: { THB: string; USD: string }
}

/** One held row of a stock in a portfolio (the shape `GET /stocks` carries). */
export interface StockPortfolioPosition {
  portfolioId: string
  shares: string
  averageCost: string
  costCurrency: 'USD' | 'THB'
}
