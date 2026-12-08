import { numeric, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const app = pgSchema('app')

export const portfolios = app.table('portfolios', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  name: text('name').notNull(),
  nameKey: text('name_key').notNull(),
  description: text('description'),
  currency: text('currency').$type<'USD' | 'THB'>(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

// Held rows only (shares > 0). Written only by syncPositions (portfolios T-003).
export const portfolioHoldings = app.table('portfolio_holdings', {
  portfolioId: uuid('portfolio_id').notNull(),
  stockId: uuid('stock_id').notNull(),
  userId: uuid('user_id').notNull(),
  shares: numeric('shares', { precision: 18, scale: 4 }).notNull(),
  averageCost: numeric('average_cost', { precision: 18, scale: 4 }).notNull(),
  costCurrency: text('cost_currency').$type<'USD' | 'THB'>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
